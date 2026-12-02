import type { Pool, PoolClient } from 'pg';
import { createHash, randomUUID } from 'node:crypto';
import type { AuctionCheckoutContext, AuctionCheckoutInput } from './auction-checkout-types.js';
import type { CheckoutAddress } from './checkout-types.js';
import { AppError } from '../../shared/errors.js';
export class AuctionCheckoutRepository {
  constructor(private pool: Pool) {}
  async transaction<T>(work: (db: PoolClient) => Promise<T>) {
    const db = await this.pool.connect();
    try { await db.query('BEGIN'); await db.query("SET LOCAL TIME ZONE 'UTC'"); await db.query("SET LOCAL lock_timeout='5s'"); const result = await work(db); await db.query('COMMIT'); return result;
    } catch (e) { await db.query('ROLLBACK').catch(() => undefined); throw e; } finally { db.release(); }
  }
  async context(userId: string, auctionId: string, db: Pool | PoolClient = this.pool, lock = false) {
    const { rows } = await db.query<AuctionCheckoutContext>(`SELECT a.uuid::text AS "auctionId",a.auction_code AS "auctionCode",p.product_name AS "productName",ps.sku_code AS "skuCode",
      s.final_price::text AS "finalPrice",s.payment_deadline_at AT TIME ZONE 'UTC' AS deadline,clock_timestamp() AS now,
      s.status AS "settlementStatus",a.status AS "auctionStatus",s.order_id::text AS "existingOrderId",a.auction_id::text AS "internalAuctionId",
      a.seller_id::text AS "sellerId",a.product_id::text AS "internalProductId",a.sku_id::text AS "internalSkuId",ps.attributes,
      COALESCE(NULLIF(ps.weight_grams, 0), NULLIF(p.weight_grams, 0), 500) AS "weightGrams"
      FROM auction_settlements s JOIN auctions a ON a.auction_id=s.auction_id JOIN products p ON p.product_id=a.product_id JOIN product_skus ps ON ps.sku_id=a.sku_id
      WHERE a.uuid=$2::uuid AND s.winner_user_id=$1::bigint AND a.winner_user_id=$1::bigint AND p.deleted_at IS NULL ${lock ? 'FOR UPDATE OF a,s' : ''}`, [userId, auctionId]);
    return rows[0] ?? null;
  }
  async prior(db: PoolClient, userId: string, key: string) {
    await db.query('SELECT pg_advisory_xact_lock(hashtextextended($1,0))', [`auction-checkout:${userId}:${key}`]);
    return (await db.query<{ hash: string; id: string }>(`SELECT request_hash AS hash,resource_id AS id FROM idempotency_records WHERE operation=$1 AND idempotency_key=$2 AND status='COMPLETED' LIMIT 1`, [`AUCTION.ORDER:${userId}`, key])).rows[0] ?? null;
  }
  async insert(db: PoolClient, userId: string, ctx: AuctionCheckoutContext, input: AuctionCheckoutInput, address: CheckoutAddress, shippingFee: number) {
    const code = `NXA-${createHash('sha256').update(ctx.auctionId).digest('hex').slice(0, 20).toUpperCase()}`;
    const { rows } = await db.query<{ id: string }>(`INSERT INTO orders(order_code,buyer_id,seller_id,shipping_method,source_type,auction_id,status,currency,subtotal,shipping_fee,total_amount,
      shipping_recipient,shipping_phone,shipping_address_snapshot,idempotency_key)
      VALUES($1,$2::bigint,$3::bigint,$4,'AUCTION',$5::bigint,'PENDING_PAYMENT','VND',$6::numeric,$7,$6::numeric+$7::numeric,$8,$9,$10,$11) RETURNING order_id::text AS id`,
      [code, userId, ctx.sellerId, input.shippingMethod, ctx.internalAuctionId, ctx.finalPrice, shippingFee, address.recipientName, address.phone, JSON.stringify({ ...address, shippingMethod: input.shippingMethod }), `auction-order:${ctx.auctionId}`]);
    const orderId = rows[0]!.id;
    await db.query(
      `INSERT INTO payments
         (order_id, user_id, provider, payment_method, amount, currency, status, idempotency_key)
       VALUES ($1::bigint, $2::bigint, $3, $3, $4::numeric + $5::numeric, 'VND', 'PENDING', $6)`,
      [orderId, userId, input.paymentMethod, ctx.finalPrice, shippingFee, `auction-payment:${ctx.auctionId}`],
    );
    const item = await db.query<{ id: string }>(`INSERT INTO order_items(order_id,product_id,sku_id,product_name_snapshot,sku_code_snapshot,attributes_snapshot,unit_price,quantity,line_subtotal)
      VALUES($1::bigint,$2::bigint,$3::bigint,$4,$5,$6,$7::numeric,1,$7::numeric) RETURNING order_item_id::text AS id`, [orderId, ctx.internalProductId, ctx.internalSkuId, ctx.productName, ctx.skuCode, ctx.attributes ?? '{}', ctx.finalPrice]);
    await db.query(`INSERT INTO order_status_history(order_id,new_status,changed_by,note) VALUES($1::bigint,'PENDING_PAYMENT',$2::bigint,'Order created from a valid auction settlement')`, [orderId, userId]);
    const publicId = (await db.query<{ id: string }>('SELECT uuid::text AS id FROM orders WHERE order_id=$1::bigint', [orderId])).rows[0]!.id;
    const eventId = randomUUID(), payload = JSON.stringify({ orderId: publicId, auctionId: ctx.auctionId, status: 'PENDING_PAYMENT' });
    await db.query(`INSERT INTO event_logs(event_id,event_type,aggregate_type,aggregate_id,message,payload,occurred_at) VALUES($1,'OrderCreated','ORDER',$2,'Auction winner order created',$3,CURRENT_TIMESTAMP)`, [eventId, publicId, payload]);
    await db.query(`INSERT INTO integration_outbox(event_id,event_type,aggregate_type,aggregate_id,payload) VALUES($1::uuid,'OrderCreated','ORDER',$2,$3)`, [eventId, publicId, payload]);
    await db.query(`INSERT INTO audit_logs(actor_user_id,action,entity_type,entity_id,new_values) VALUES($1::bigint,'ORDER.CREATE','ORDER',$2,$3)`, [userId, publicId, payload]);
    return { orderId, orderItemId: item.rows[0]!.id };
  }
  async ensurePayment(db: PoolClient, userId: string, ctx: AuctionCheckoutContext, paymentMethod: AuctionCheckoutInput['paymentMethod']) {
    const existing = await db.query(
      'SELECT payment_id FROM payments WHERE order_id=$1::bigint FOR UPDATE',
      [ctx.existingOrderId],
    );
    if (existing.rowCount) return;
    if (ctx.settlementStatus !== 'PENDING' || ctx.deadline <= ctx.now) {
      throw new AppError(409, 'AUCTION_PAYMENT_CLOSED', 'Phiên đấu giá đã hết hạn thanh toán.');
    }
    const order = await db.query<{ total_amount: string; status: string }>(
      `SELECT total_amount::text, status FROM orders
       WHERE order_id=$1::bigint AND buyer_id=$2::bigint AND source_type='AUCTION'
       FOR UPDATE`,
      [ctx.existingOrderId, userId],
    );
    const row = order.rows[0];
    if (!row) throw new AppError(404, 'ORDER_NOT_FOUND', 'Không tìm thấy đơn hàng đấu giá.');
    if (row.status !== 'PENDING_PAYMENT') {
      throw new AppError(409, 'AUCTION_PAYMENT_CLOSED', 'Đơn hàng không còn chờ thanh toán.');
    }
    await db.query(
      `INSERT INTO payments
         (order_id, user_id, provider, payment_method, amount, currency, status, idempotency_key)
       VALUES ($1::bigint, $2::bigint, $3, $3, $4::numeric, 'VND', 'PENDING', $5)`,
      [ctx.existingOrderId, userId, paymentMethod, row.total_amount, `auction-payment:${ctx.auctionId}`],
    );
  }
  async save(db: PoolClient, userId: string, key: string, hash: string, orderId: string) {
    await db.query(`INSERT INTO idempotency_records(idempotency_key,operation,request_hash,resource_type,resource_id,response_code,response_body,status,completed_at)
      VALUES($1,$2,$3,'ORDER',$4,201,$5,'COMPLETED',CURRENT_TIMESTAMP)`, [key, `AUCTION.ORDER:${userId}`, hash, orderId, JSON.stringify({ orderId })]);
  }
}
