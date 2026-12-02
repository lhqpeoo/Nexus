import 'dotenv/config';
import type pg from 'pg';
import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createPool } from '../src/db/pool.js';
import { readEnv } from '../src/config/env.js';
import { CheckoutRepository } from '../src/modules/checkout/checkout-repository.js';
import { OrderStockRepository } from '../src/modules/checkout/order-stock-repository.js';
import { OrderStockService } from '../src/modules/checkout/order-stock-service.js';
import { SellerInventoryService } from '../src/modules/fulfillment/seller-inventory-service.js';
import { PgSellerInventoryStore } from '../src/modules/fulfillment/seller-inventory-repository.js';
import type { PricedCheckoutItem } from '../src/modules/checkout/checkout-types.js';

// Real separate connections need committed fixture rows. They are archived below;
// immutable audit/event/movement history is deliberately retained, never deleted.
describe.skipIf(process.env.NEXUS_STOCK_RACE_TEST !== '1')('DEV stock concurrency with archived isolated fixtures', { timeout: 30000 }, () => {
  let pool: pg.Pool, checkout: CheckoutRepository, stockOrders: OrderStockService, seller: string, buyers: string[], product: string, sku: string, inventory: string, line: PricedCheckoutItem;
  const address = { addressId: '0', recipientName: 'Concurrency fixture', phone: '0900000000', addressLine: 'Synthetic fixture only', ward: '', district: '', province: 'Test', postalCode: '', country: 'Vietnam' };
  beforeAll(async () => {
    const env = readEnv(process.env); if (env.NODE_ENV !== 'development') throw new Error('DEV only');
    pool = createPool(env);
    const guard = await pool.query<{ value: string }>("SELECT config_value AS value FROM system_configs WHERE config_key='SYSTEM_ENV'");
    if (JSON.parse(guard.rows[0]?.value ?? 'null') !== 'DEV') throw new Error('DEV database required');
    const db = await pool.connect();
    try {
      await db.query('BEGIN');
      const ids: string[] = [];
      for (let index = 0; index < 3; index++) {
        const tag = randomUUID().replaceAll('-', '').slice(0, 20);
        ids.push((await db.query<{ id: string }>(`INSERT INTO users(username,email,phone,identity_number,full_name,password_hash,status) VALUES($1,$2,$1,$1,'ARCHIVABLE STOCK RACE FIXTURE','unused','ACTIVE') RETURNING user_id::text AS id`, [tag, `${tag}@example.invalid`])).rows[0]!.id);
      }
      seller = ids[0]!; buyers = ids.slice(1);
      product = (await db.query<{ id: string }>(`INSERT INTO products(seller_id,category_id,product_name,slug,status,listing_type,base_price) SELECT $1::bigint,category_id,'ARCHIVABLE STOCK RACE FIXTURE',$2,'ACTIVE','FIXED_PRICE',1000 FROM categories WHERE deleted_at IS NULL LIMIT 1 RETURNING product_id::text AS id`, [seller, randomUUID()])).rows[0]!.id;
      sku = (await db.query<{ id: string }>(`INSERT INTO product_skus(product_id,sku_code,price,status) VALUES($1::bigint,$2,1000,'ACTIVE') RETURNING sku_id::text AS id`, [product, randomUUID()])).rows[0]!.id;
      inventory = (await db.query<{ id: string }>(`INSERT INTO inventory(sku_id,warehouse_id,total_quantity) SELECT $1::bigint,w.warehouse_id,1 FROM warehouses w JOIN system_configs c ON c.config_key='DEFAULT_WAREHOUSE_ID' AND trim(both '"' from c.config_value)=w.warehouse_code WHERE w.status='ACTIVE' RETURNING uuid::text AS id`, [sku])).rows[0]!.id;
      await db.query('COMMIT');
    } catch (e) { await db.query('ROLLBACK'); throw e; } finally { db.release(); }
    checkout = new CheckoutRepository(pool); stockOrders = new OrderStockService(new OrderStockRepository(pool));
    line = (await checkout.getPricedItems([{ skuId: sku, quantity: 1 }]))[0]!;
  }, 30000);
  afterAll(async () => {
    try {
      if (seller) {
        for (const buyer of buyers) for (const order of await checkout.listOrders(buyer)) await stockOrders.cancel(buyer, order.orderId, 'Archive concurrency test fixture');
        const inventoryService = new SellerInventoryService(new PgSellerInventoryStore(pool));
        const row = await inventoryService.detail(seller, inventory);
        if (row.availableQuantity) await inventoryService.adjust(seller, inventory, { action: 'OUTBOUND', quantity: row.availableQuantity, reason: 'Archive isolated concurrency fixture stock', expectedVersion: row.version }, randomUUID(), { ip: '127.0.0.1', userAgent: 'stock-race-test', traceId: 'stock-race-test' });
        await pool.query(`UPDATE products SET status='INACTIVE',deleted_at=CURRENT_TIMESTAMP WHERE product_id=$1::bigint`, [product]);
        await pool.query(`UPDATE users SET status='INACTIVE',deleted_at=CURRENT_TIMESTAMP WHERE user_id=ANY($1::bigint[])`, [[seller, ...buyers]]);
      }
    } finally { await pool?.end(); }
  }, 30000);
  it('allows only one of two buyers to reserve the final unit on separate transactions', async () => {
    const results = await Promise.allSettled(buyers.map(buyer => checkout.createOrders(buyer, randomUUID(), 'COD', 'GHTK', address, [line])));
    expect(results.filter(r => r.status === 'fulfilled')).toHaveLength(1);
    const rejected = results.find(r => r.status === 'rejected') as PromiseRejectedResult;
    expect(rejected.reason).toMatchObject({ code: 'INSUFFICIENT_STOCK' });
    const row = (await pool.query(`SELECT total_quantity,reserved_quantity,available_quantity FROM inventory WHERE sku_id=$1::bigint`, [sku])).rows[0];
    expect(row).toEqual({ total_quantity: 1, reserved_quantity: 1, available_quantity: 0 });
    for (const buyer of buyers) for (const order of await checkout.listOrders(buyer)) await stockOrders.cancel(buyer, order.orderId, 'Release race fixture for next case');
  });
  it('concurrent retries with the same key create one order and one hold', async () => {
    const key = randomUUID();
    const results = await Promise.all([1,2].map(() => checkout.createOrders(buyers[0]!, key, 'COD', 'GHTK', address, [line])));
    expect(results[0]!.orders[0]!.orderId).toBe(results[1]!.orders[0]!.orderId);
    expect((await pool.query(`SELECT reserved_quantity FROM inventory WHERE sku_id=$1::bigint`, [sku])).rows[0].reserved_quantity).toBe(1);
  });
});
