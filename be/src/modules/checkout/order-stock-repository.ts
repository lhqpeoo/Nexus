import type { Pool, PoolClient } from 'pg';
import { randomUUID } from 'node:crypto';
import type { FulfillmentOrder, FulfillmentOrderPage } from './order-stock-types.js';
export interface StockOrderRow { id: string; orderId: string; status: string; buyerId: string; sellerId: string; method: string; version: string; legacyReady?: boolean }
// Old labels moved orders to DELIVERING before dispatch. Expose only unhanded labels
// with valid payment and confirmed holds; Seller must still explicitly dispatch them.
const legacyReady = `o.status='DELIVERING'
  AND EXISTS(SELECT 1 FROM shipments s WHERE s.order_id=o.order_id AND s.status IN ('READY_FOR_PICKUP','CANCELLED'))
  AND NOT EXISTS(SELECT 1 FROM shipments s WHERE s.order_id=o.order_id AND s.status NOT IN ('READY_FOR_PICKUP','CANCELLED'))
  AND EXISTS(SELECT 1 FROM payments p WHERE p.order_id=o.order_id AND (p.status='SUCCEEDED' OR (p.payment_method='COD' AND p.status='PENDING')))`;
export class OrderStockRepository {
  constructor(private pool: Pool) {}
  async transaction<T>(work: (db: PoolClient) => Promise<T>) {
    const db = await this.pool.connect();
    try { await db.query('BEGIN'); await db.query("SET LOCAL TIME ZONE 'UTC'"); await db.query("SET LOCAL lock_timeout='5s'");
      await db.query("SET LOCAL statement_timeout='15000ms'"); const result = await work(db); await db.query('COMMIT'); return result;
    } catch (e) { await db.query('ROLLBACK').catch(() => undefined); throw e; } finally { db.release(); }
  }
  async prior(db: PoolClient, operation: string, key: string) {
    await db.query('SELECT pg_advisory_xact_lock(hashtextextended($1,0))', [`${operation}:${key}`]);
    return (await db.query<{ hash: string; body: string }>(`SELECT request_hash AS hash,response_body AS body FROM idempotency_records WHERE operation=$1 AND idempotency_key=$2 AND status='COMPLETED' LIMIT 1`, [operation,key])).rows[0] ?? null;
  }
  async save(db: PoolClient, operation: string, key: string, hash: string, result: { orderId: string; status: string }) {
    await db.query(`INSERT INTO idempotency_records(idempotency_key,operation,request_hash,resource_type,resource_id,response_code,response_body,status,completed_at)
      VALUES($1,$2,$3,'ORDER',$4,200,$5,'COMPLETED',CURRENT_TIMESTAMP)`, [key,operation,hash,result.orderId,JSON.stringify(result)]);
  }
  async closePendingPayments(db: PoolClient, orderId: string, status: 'CANCELLED'|'EXPIRED') {
    await db.query(`UPDATE payments SET status=$2,updated_at=CURRENT_TIMESTAMP WHERE order_id=$1::bigint AND status='PENDING'`, [orderId,status]);
  }
  async queue(sellerId: string, page: number): Promise<FulfillmentOrderPage> {
    const where = `o.seller_id=$1::bigint AND (o.status='PAID' OR (o.status='PROCESSING' AND EXISTS(SELECT 1 FROM payments p WHERE p.order_id=o.order_id AND p.payment_method='COD')) OR (${legacyReady}))
      AND EXISTS(SELECT 1 FROM inventory_reservations r WHERE r.reference_type='ORDER' AND r.reference_id=o.order_id AND r.status='CONFIRMED')`;
    const totalItems = (await this.pool.query<{ count: number }>(`SELECT count(*)::int AS count FROM orders o WHERE ${where}`, [sellerId])).rows[0]!.count;
    const totalPages = Math.max(1, Math.ceil(totalItems / 10)); page = Math.min(page, totalPages);
    const { rows } = await this.pool.query<FulfillmentOrder>(`SELECT o.uuid::text AS "orderId",o.order_code AS "orderCode",o.status,
      (SELECT payment_method FROM payments WHERE order_id=o.order_id ORDER BY payment_id DESC LIMIT 1) AS "paymentMethod",
      to_char(o.created_at,'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') AS "createdAt",md5(o.status||':'||o.updated_at::text) AS version,
      (SELECT jsonb_agg(jsonb_build_object('productName',oi.product_name_snapshot,'skuCode',oi.sku_code_snapshot,'quantity',oi.quantity) ORDER BY oi.order_item_id) FROM order_items oi WHERE oi.order_id=o.order_id) AS items
      FROM orders o WHERE ${where} ORDER BY o.created_at,o.order_id LIMIT 10 OFFSET $2`, [sellerId, (page - 1) * 10]);
    return { items: rows, totalItems, totalPages, page };
  }
  async order(db: PoolClient, id: string, actorId: string, kind: 'SELLER' | 'BUYER'): Promise<StockOrderRow | null> {
    const owner = kind === 'SELLER' ? 'seller_id' : 'buyer_id';
    const { rows } = await db.query<StockOrderRow>(`SELECT o.order_id::text AS id,o.uuid::text AS "orderId",o.status,o.buyer_id::text AS "buyerId",o.seller_id::text AS "sellerId",
      (SELECT payment_method FROM payments WHERE order_id=o.order_id ORDER BY payment_id DESC LIMIT 1) AS method,
      md5(o.status||':'||o.updated_at::text) AS version,(${legacyReady}) AS "legacyReady" FROM orders o WHERE o.${owner}=$1::bigint AND (o.uuid::text=$2 OR o.order_id::text=$2) FOR UPDATE OF o`, [actorId, id]);
    return rows[0] ?? null;
  }
  async transition(db: PoolClient, order: StockOrderRow, next: string, note: string, actor?: string) {
    await db.query(`UPDATE orders SET status=$2,updated_at=CURRENT_TIMESTAMP WHERE order_id=$1::bigint`, [order.id, next]);
    await db.query(`INSERT INTO order_status_history(order_id,old_status,new_status,note,changed_by) VALUES($1::bigint,$2,$3,$4,$5::bigint)`, [order.id, order.status, next, note.slice(0, 500), actor ?? null]);
    const eventType = next === 'CANCELLED' ? 'OrderCancelled' : 'OrderStatusChanged', eventId = randomUUID();
    const payload = JSON.stringify({ orderId: order.orderId, status: next });
    await db.query(`INSERT INTO event_logs(event_id,event_type,aggregate_type,aggregate_id,message,payload,occurred_at) VALUES($1,$2,'ORDER',$3,$4,$5,CURRENT_TIMESTAMP)`, [eventId, eventType, order.orderId, note, payload]);
    await db.query(`INSERT INTO integration_outbox(event_id,event_type,aggregate_type,aggregate_id,payload) VALUES($1::uuid,$2,'ORDER',$3,$4)`, [eventId, eventType, order.orderId, payload]);
    await db.query(`INSERT INTO audit_logs(actor_user_id,action,entity_type,entity_id,new_values) VALUES($1::bigint,$2,'ORDER',$3,$4)`, [actor ?? null, next === 'CANCELLED' ? 'ORDER.CANCEL' : 'INVENTORY.DISPATCH', order.orderId, payload]);
  }
  async completeHold(db: PoolClient, orderId: string) {
    const { rows } = await db.query<{ valid: boolean }>(`WITH expected AS (SELECT sku_id,sum(quantity) AS quantity FROM order_items WHERE order_id=$1::bigint GROUP BY sku_id),
      held AS (SELECT sku_id,sum(quantity) AS quantity FROM inventory_reservations WHERE reference_type='ORDER' AND reference_id=$1::bigint AND status='CONFIRMED' GROUP BY sku_id)
      SELECT EXISTS(SELECT 1 FROM expected) AND NOT EXISTS(SELECT 1 FROM expected e FULL JOIN held h ON h.sku_id=e.sku_id WHERE e.quantity IS DISTINCT FROM h.quantity) AS valid`, [orderId]);
    return rows[0]!.valid;
  }
  async expireCandidates(db: PoolClient, limit: number) {
    return (await db.query<StockOrderRow>(`SELECT o.order_id::text AS id,o.uuid::text AS "orderId",o.status,o.buyer_id::text AS "buyerId",o.seller_id::text AS "sellerId",'' AS method,'' AS version FROM orders o
      WHERE o.status='PENDING_PAYMENT' AND (EXISTS(SELECT 1 FROM inventory_reservations r WHERE r.reference_type='ORDER' AND r.reference_id=o.order_id AND r.status='RESERVED' AND r.expires_at<=clock_timestamp() AT TIME ZONE 'UTC')
        OR EXISTS(SELECT 1 FROM auction_settlements s WHERE s.order_id=o.order_id AND s.status='PAYMENT_TIMEOUT'))
      ORDER BY o.order_id LIMIT $1 FOR UPDATE OF o SKIP LOCKED`, [limit])).rows;
  }
}
