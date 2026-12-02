import 'dotenv/config';
import type pg from 'pg';
import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createPool } from '../src/db/pool.js';
import { readEnv } from '../src/config/env.js';
import { CheckoutRepository } from '../src/modules/checkout/checkout-repository.js';
import { OrderStockRepository } from '../src/modules/checkout/order-stock-repository.js';
import { OrderStockService } from '../src/modules/checkout/order-stock-service.js';
import { AuctionCheckoutRepository } from '../src/modules/checkout/auction-checkout-repository.js';
import { AuctionCheckoutService } from '../src/modules/checkout/auction-checkout-service.js';
import { StockReservationRepository } from '../src/modules/fulfillment/stock-reservation-repository.js';
import { StockReservationService } from '../src/modules/fulfillment/stock-reservation-service.js';
import type { CheckoutOrder, PricedCheckoutItem } from '../src/modules/checkout/checkout-types.js';
import { PgSellerAuctionRepository } from '../src/modules/auction/seller-auction-repository.js';
import { PgBuyerAuctionRepository } from '../src/modules/auction/buyer-auction-repository.js';

describe.skipIf(process.env.NEXUS_STOCK_SQL_TEST !== '1')('Inventory lifecycle PostgreSQL (all fixtures rolled back)', { timeout: 30000 }, () => {
  let pool: pg.Pool, db: pg.PoolClient, adapter: pg.Pool, checkout: CheckoutRepository, orders: OrderStockService;
  let seller: string, buyer: string, product: string, sku: string, addressId: string;
  const address = { addressId: '', recipientName: 'Rollback Buyer', phone: '0900000000', addressLine: 'Fixture street', ward: '', district: '', province: 'HCMC', postalCode: '', country: 'Vietnam' };
  let line: PricedCheckoutItem;
  beforeAll(async () => {
    const env = readEnv(process.env); if (env.NODE_ENV !== 'development') throw new Error('DEV only');
    pool = createPool(env); db = await pool.connect();
    const guard = await db.query<{ value: string }>("SELECT config_value AS value FROM system_configs WHERE config_key='SYSTEM_ENV'");
    if (JSON.parse(guard.rows[0]?.value ?? 'null') !== 'DEV') throw new Error('DEV database required');
    await db.query('BEGIN'); await db.query("SET LOCAL TIME ZONE 'UTC'");
    adapter = { query: (sql: string, values?: unknown[]) => db.query(sql, values), connect: async () => ({ query: async (sql: string, values?: unknown[]) => {
      if (sql === 'BEGIN') return db.query('SAVEPOINT stock_test');
      if (sql === 'COMMIT') return db.query('RELEASE SAVEPOINT stock_test');
      if (sql === 'ROLLBACK') { await db.query('ROLLBACK TO SAVEPOINT stock_test'); return db.query('RELEASE SAVEPOINT stock_test'); }
      return db.query(sql, values);
    }, release: () => {} }) } as unknown as pg.Pool;
    const user = async () => {
      const tag = randomUUID().replaceAll('-', '').slice(0, 20);
      return (await db.query<{ id: string }>(`INSERT INTO users(username,email,phone,identity_number,full_name,password_hash,status) VALUES($1,$2,$1,$1,'Stock rollback fixture','unused','ACTIVE') RETURNING user_id::text AS id`, [tag, `${tag}@example.invalid`])).rows[0]!.id;
    };
    seller = await user(); buyer = await user();
    product = (await db.query<{ id: string }>(`INSERT INTO products(seller_id,category_id,product_name,slug,status,listing_type,base_price) SELECT $1::bigint,category_id,'Stock fixture',$2,'ACTIVE','FIXED_PRICE',1000 FROM categories WHERE deleted_at IS NULL LIMIT 1 RETURNING product_id::text AS id`, [seller, randomUUID()])).rows[0]!.id;
    sku = (await db.query<{ id: string }>(`INSERT INTO product_skus(product_id,sku_code,price,status) VALUES($1::bigint,$2,1000,'ACTIVE') RETURNING sku_id::text AS id`, [product, randomUUID()])).rows[0]!.id;
    await db.query(`INSERT INTO inventory(sku_id,warehouse_id,total_quantity) SELECT $1::bigint,w.warehouse_id,10 FROM warehouses w JOIN system_configs c ON c.config_key='DEFAULT_WAREHOUSE_ID' AND trim(both '"' from c.config_value)=w.warehouse_code WHERE w.status='ACTIVE'`, [sku]);
    checkout = new CheckoutRepository(adapter); orders = new OrderStockService(new OrderStockRepository(adapter));
    addressId = (await checkout.createAddress(buyer, { ...address, isDefault: true })).addressId; address.addressId = addressId;
    line = (await checkout.getPricedItems([{ skuId: sku, quantity: 2 }]))[0]!;
  }, 30000);
  afterAll(async () => { if (db) { await db.query('ROLLBACK').catch(() => undefined); db.release(); } await pool?.end(); });
  const counts = async () => (await db.query<{ total: number; reserved: number; available: number }>(`SELECT total_quantity AS total,reserved_quantity AS reserved,available_quantity AS available FROM inventory WHERE sku_id=$1::bigint`, [sku])).rows[0]!;
  const create = async (method = 'STRIPE', key = randomUUID()) => (await checkout.createOrders(buyer, key, method, 'GHTK', address, [line])).orders[0]!;
  const callback = (order: CheckoutOrder, status: 'SUCCEEDED' | 'FAILED', eventId = randomUUID()) => checkout.applyPaymentCallback({ orderId: order.orderId, paymentId: order.paymentId, provider: order.paymentMethod, status, eventId });
  it('reserves on checkout, replays key, parses TEXT snapshots and releases cancelled holds once', async () => {
    const key = randomUUID(), order = await create('STRIPE', key);
    expect(await counts()).toEqual({ total: 10, reserved: 2, available: 8 });
    expect((await create('STRIPE', key)).orderId).toBe(order.orderId);
    expect(await counts()).toEqual({ total: 10, reserved: 2, available: 8 });
    const read = await checkout.getOrder(buyer, order.orderId);
    expect(read).toMatchObject({ shippingMethod: 'GHTK', shippingAddress: { addressLine: 'Fixture street' } });
    expect(Math.abs(Date.now() - new Date(read!.createdAt).getTime())).toBeLessThan(60000);
    await expect(orders.cancel(seller, order.orderId, 'Wrong owner')).rejects.toMatchObject({ status: 404 });
    await orders.cancel(buyer, order.orderId, 'Rollback cancellation'); await orders.cancel(buyer, order.orderId, 'Retry cancellation');
    expect(await counts()).toEqual({ total: 10, reserved: 0, available: 10 });
    expect((await db.query(`SELECT movement_id FROM inventory_movements WHERE reference_type='ORDER' AND reference_id=$1::bigint`, [order.orderId])).rowCount).toBe(2);
  });
  it('confirms paid hold without deducting total; dispatch commits once with owner/version protection', async () => {
    const order = await create(), event = randomUUID();
    const cartId = (await db.query<{ id: string }>(
      `INSERT INTO public.carts(user_id,status,currency,expires_at)
       VALUES($1::bigint,'ACTIVE','VND',NOW() + INTERVAL '1 day')
       RETURNING cart_id::text AS id`,
      [buyer],
    )).rows[0]!.id;
    await db.query(
      `INSERT INTO public.cart_items(cart_id,sku_id,quantity,unit_price_snapshot)
       VALUES($1::bigint,$2::bigint,2,1000)`,
      [cartId, sku],
    );
    await callback(order, 'SUCCEEDED', event); await callback(order, 'SUCCEEDED', event);
    expect(await counts()).toEqual({ total: 10, reserved: 2, available: 8 });
    expect((await db.query(
      'SELECT cart_item_id FROM public.cart_items WHERE cart_id=$1::bigint',
      [cartId],
    )).rowCount).toBe(0);
    const queued = (await orders.queue(seller, 1)).items.find(o => o.orderCode === order.orderCode)!;
    expect(queued).toBeTruthy(); expect((await orders.queue(buyer, 1)).items).toEqual([]);
    const input = { version: queued.version, note: 'Seller confirmed actual fixture dispatch' }, key = randomUUID();
    await expect(orders.dispatch(buyer, queued.orderId, input, key)).rejects.toMatchObject({ status: 404 });
    await expect(orders.dispatch(seller, queued.orderId, { ...input, version: '0'.repeat(32) }, randomUUID())).rejects.toMatchObject({ code: 'ORDER_CHANGED' });
    expect(await orders.dispatch(seller, queued.orderId, input, key)).toMatchObject({ status: 'SHIPPING' });
    await orders.dispatch(seller, queued.orderId, input, key);
    expect(await counts()).toEqual({ total: 8, reserved: 0, available: 8 });
    expect((await db.query(`SELECT movement_id FROM inventory_movements WHERE reference_type='ORDER' AND reference_id=$1::bigint AND movement_type='COMMIT'`, [order.orderId])).rowCount).toBe(1);
  });
  it('COD reserves confirmed stock, can cancel before dispatch and never pretends payment succeeded', async () => {
    const order = await create('COD');
    expect(order).toMatchObject({ status: 'PROCESSING', paymentStatus: 'PENDING' });
    expect((await orders.queue(seller, 1)).items.some(o => o.orderCode === order.orderCode)).toBe(true);
    await orders.cancel(buyer, order.orderId, 'Cancel unpaid COD fixture');
    expect(await counts()).toEqual({ total: 8, reserved: 0, available: 8 });
  });
  it('payment failure releases, expiry cancels, late captured money requires review without reacquiring stock', async () => {
    const failed = await create(); await callback(failed, 'FAILED');
    expect(await counts()).toEqual({ total: 8, reserved: 0, available: 8 });
    const expired = await create();
    await db.query(`UPDATE inventory_reservations SET expires_at=clock_timestamp() AT TIME ZONE 'UTC'-interval '1 minute' WHERE reference_type='ORDER' AND reference_id=$1::bigint`, [expired.orderId]);
    await orders.expire(); await orders.expire();
    expect((await checkout.getOrder(buyer, expired.orderId))?.status).toBe('CANCELLED');
    await callback(expired, 'SUCCEEDED');
    expect((await checkout.getOrder(buyer, expired.orderId))?.status).toBe('PAYMENT_REVIEW');
    expect(await counts()).toEqual({ total: 8, reserved: 0, available: 8 });
  });
  it('rejects insufficient stock atomically without orphan orders or movements', async () => {
    const key = randomUUID();
    await expect(checkout.createOrders(buyer, key, 'STRIPE', 'GHTK', address, [{ ...line, quantity: 9 }])).rejects.toMatchObject({ code: 'INSUFFICIENT_STOCK' });
    expect(await checkout.findOrdersByIdempotencyKey(buyer, key)).toBeNull();
    expect(await counts()).toEqual({ total: 8, reserved: 0, available: 8 });
  });
  it('auction holds one item, transfers to winner order without double reserve, then paid dispatch commits', async () => {
    const auction = (await db.query<{ id: string; uuid: string }>(`INSERT INTO auctions(auction_code,product_id,sku_id,seller_id,starting_price,current_price,bid_increment,start_at,end_at,original_end_at,status,winner_user_id,final_price)
      VALUES($1,$2::bigint,$3::bigint,$4::bigint,1000,1500,100,CURRENT_TIMESTAMP-interval '2 hours',CURRENT_TIMESTAMP-interval '1 hour',CURRENT_TIMESTAMP-interval '1 hour','SETTLED',$5::bigint,1500) RETURNING auction_id::text AS id,uuid::text`, [randomUUID(), product, sku, seller, buyer])).rows[0]!;
    const deadline = new Date(Date.now() + 3600000), stock = new StockReservationService(new StockReservationRepository(db));
    await stock.reserve({ type: 'AUCTION', id: auction.id }, [{ skuId: sku, quantity: 1 }], { expires: deadline });
    await db.query(`INSERT INTO auction_settlements(auction_id,winner_user_id,final_price,status,payment_deadline_at,idempotency_key) VALUES($1::bigint,$2::bigint,1500,'PENDING',$3::timestamptz AT TIME ZONE 'UTC',$4)`, [auction.id, buyer, deadline.toISOString(), randomUUID()]);
    const service = new AuctionCheckoutService(new AuctionCheckoutRepository(adapter), checkout);
    await expect(service.options(seller, auction.uuid)).rejects.toMatchObject({ status: 404 });
    expect(await service.options(buyer, auction.uuid)).toMatchObject({ finalPrice: '1500.00' });
    const key = randomUUID(), input = { addressId, shippingMethod: 'GHTK' as const, paymentMethod: 'STRIPE' as const };
    const order = (await service.create(buyer, auction.uuid, input, key)).orders[0]!;
    expect(order).toMatchObject({ subtotal: 1500, totalAmount: 1500, shippingMethod: 'GHTK' });
    expect((await db.query(
      `SELECT payment_method, amount::text
       FROM payments WHERE order_id=$1::bigint`,
      [order.orderId],
    )).rows).toEqual([{ payment_method: 'STRIPE', amount: '21500.00' }]);
    expect((await service.create(buyer, auction.uuid, input, key)).orders[0]!.orderId).toBe(order.orderId);
    expect(await counts()).toEqual({ total: 8, reserved: 1, available: 7 });
    await callback(order, 'SUCCEEDED');
    expect((await db.query(`SELECT status FROM auction_settlements WHERE auction_id=$1::bigint`, [auction.id])).rows[0].status).toBe('PAID');
    const queue = (await orders.queue(seller, 1)).items.find(o => o.orderCode === order.orderCode)!;
    await orders.dispatch(seller, queue.orderId, { version: queue.version, note: 'Dispatch auction fixture item' }, randomUUID());
    expect(await counts()).toEqual({ total: 7, reserved: 0, available: 7 });
  });
  it('Seller scheduling reserves one unit and draft/cancellation releases without deducting total', async () => {
    const repo = new PgSellerAuctionRepository(adapter), meta = { ip: '127.0.0.1', userAgent: 'stock-test', traceId: 'stock-test' };
    const input = { product_id: product, sku_id: sku, starting_price: '1000', bid_increment: '100', start_at: new Date(Date.now()+3600000).toISOString(), end_at: new Date(Date.now()+10800000).toISOString(), status: 'SCHEDULED' as const };
    const auction = await repo.createBySeller(seller, input, meta, () => {});
    expect(await counts()).toEqual({ total: 7, reserved: 1, available: 6 });
    await repo.updateBySeller(seller, auction.auction_id, { ...input, status: 'DRAFT' }, meta);
    expect(await counts()).toEqual({ total: 7, reserved: 0, available: 7 });
    await repo.updateBySeller(seller, auction.auction_id, input, meta);
    expect(await counts()).toEqual({ total: 7, reserved: 1, available: 6 });
    await repo.cancelBySeller(seller, auction.auction_id, 'Cancel rollback auction fixture', meta);
    expect(await counts()).toEqual({ total: 7, reserved: 0, available: 7 });
  });
  it('auction payment timeout releases transferred stock and closes the pending order; paid orders stay paid', async () => {
    const auction = (await db.query<{ id: string; uuid: string }>(`INSERT INTO auctions(auction_code,product_id,sku_id,seller_id,starting_price,current_price,bid_increment,start_at,end_at,original_end_at,status,winner_user_id,final_price)
      VALUES($1,$2::bigint,$3::bigint,$4::bigint,1000,1500,100,CURRENT_TIMESTAMP-interval '2 hours',CURRENT_TIMESTAMP-interval '1 hour',CURRENT_TIMESTAMP-interval '1 hour','SETTLED',$5::bigint,1500) RETURNING auction_id::text AS id,uuid::text`, [randomUUID(), product, sku, seller, buyer])).rows[0]!;
    const deadline = new Date(Date.now()+3600000);
    await new StockReservationService(new StockReservationRepository(db)).reserve({ type: 'AUCTION', id: auction.id }, [{ skuId: sku, quantity: 1 }], { expires: deadline });
    await db.query(`INSERT INTO auction_settlements(auction_id,winner_user_id,final_price,status,payment_deadline_at,idempotency_key) VALUES($1::bigint,$2::bigint,1500,'PENDING',$3::timestamptz AT TIME ZONE 'UTC',$4)`, [auction.id,buyer,deadline.toISOString(),randomUUID()]);
    const service = new AuctionCheckoutService(new AuctionCheckoutRepository(adapter), checkout);
    const order = (await service.create(buyer, auction.uuid, { addressId, shippingMethod: 'GHTK', paymentMethod: 'STRIPE' }, randomUUID())).orders[0]!;
    await db.query(`UPDATE auction_settlements SET payment_deadline_at=CURRENT_TIMESTAMP-interval '1 minute' WHERE auction_id=$1::bigint`, [auction.id]);
    // Restrict the existing worker's scans to this fixture seller. No real seller rows are touched.
    const scoped = { connect: async () => {
      const connection = await adapter.connect(); return { release: () => connection.release(), query: (sql: string, values?: unknown[]) => {
        if (sql.includes("WHERE status = 'SCHEDULED' AND start_at")) return connection.query(sql.replace("WHERE status = 'SCHEDULED'", "WHERE seller_id=$1::bigint AND status = 'SCHEDULED'"), [seller]);
        if (sql.includes("WHERE a.status IN ('ACTIVE', 'SCHEDULED', 'ENDED')")) return connection.query(sql.replace('WHERE a.status IN', 'WHERE a.seller_id=$2::bigint AND a.status IN'), [...values ?? [],seller]);
        if (sql.includes("WHERE s.status = 'PENDING' AND s.winner_user_id")) return connection.query(sql.replace("WHERE s.status = 'PENDING'", "WHERE a.seller_id=$2::bigint AND s.status = 'PENDING'"), [...values ?? [],seller]);
        return connection.query(sql, values);
      } };
    } } as unknown as pg.Pool;
    await new PgBuyerAuctionRepository(scoped).settleExpired(30);
    await orders.expire();
    expect((await checkout.getOrder(buyer, order.orderId))?.status).toBe('CANCELLED');
    expect(await counts()).toEqual({ total: 7, reserved: 0, available: 7 });
    const settlements = (await db.query(`SELECT s.status FROM auction_settlements s JOIN auctions a ON a.auction_id=s.auction_id WHERE a.seller_id=$1::bigint ORDER BY s.settlement_id`, [seller])).rows;
    expect(settlements.map(s => s.status)).toEqual(['PAID','PAYMENT_TIMEOUT']);
  });
});
