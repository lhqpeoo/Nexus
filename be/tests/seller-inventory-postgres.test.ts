import 'dotenv/config';
import type pg from 'pg';
import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createPool } from '../src/db/pool.js';
import { readEnv } from '../src/config/env.js';
import { PgSellerInventoryStore } from '../src/modules/fulfillment/seller-inventory-repository.js';
import { SellerInventoryService } from '../src/modules/fulfillment/seller-inventory-service.js';
import type { InventoryItem } from '../src/modules/fulfillment/seller-inventory-types.js';

describe.skipIf(process.env.NEXUS_INVENTORY_SQL_TEST !== '1')('Seller inventory PostgreSQL rollback integration', { timeout: 30000 }, () => {
  let pool: pg.Pool, client: pg.PoolClient, adapter: pg.Pool, service: SellerInventoryService, store: PgSellerInventoryStore;
  let sellerId: string, inventoryId: string, current: InventoryItem;
  const meta = { ip: '127.0.0.1', userAgent: 'inventory-test', traceId: 'inventory-test' };
  const base = { action: 'INBOUND' as const, quantity: 3, reason: 'Additional stock for rollback fixture' };
  beforeAll(async () => {
    const env = readEnv(process.env); if (env.NODE_ENV !== 'development') throw new Error('DEV only');
    pool = createPool(env); client = await pool.connect();
    const guard = await client.query<{ value: string }>("SELECT config_value AS value FROM system_configs WHERE config_key='SYSTEM_ENV'");
    if (JSON.parse(guard.rows[0]?.value ?? 'null') !== 'DEV') throw new Error('DEV database required');
    await client.query('BEGIN'); await client.query("SET LOCAL TIME ZONE 'UTC'");
    adapter = { query: (text: string, values?: unknown[]) => client.query(text, values), connect: async () => ({ query: async (text: string, values?: unknown[]) => {
      if (text === 'BEGIN') return client.query('SAVEPOINT inventory_test');
      if (text === 'COMMIT') return client.query('RELEASE SAVEPOINT inventory_test');
      if (text === 'ROLLBACK') { await client.query('ROLLBACK TO SAVEPOINT inventory_test'); return client.query('RELEASE SAVEPOINT inventory_test'); }
      return client.query(text, values);
    }, release: () => {} }) } as unknown as pg.Pool;
    const tag = randomUUID().replaceAll('-', '').slice(0, 20);
    sellerId = (await client.query<{ id: string }>(`INSERT INTO users(username,email,phone,identity_number,full_name,password_hash,status)
      VALUES($1,$2,$1,$1,'Inventory rollback test','unused','ACTIVE') RETURNING user_id::text AS id`, [tag, `${tag}@example.invalid`])).rows[0]!.id;
    const productId = (await client.query<{ id: string }>(`INSERT INTO products(seller_id,category_id,product_name,slug,status)
      SELECT $1::bigint,category_id,'Inventory fixture',$2,'DRAFT' FROM categories WHERE deleted_at IS NULL LIMIT 1 RETURNING product_id::text AS id`, [sellerId, tag])).rows[0]!.id;
    const skuId = (await client.query<{ id: string }>(`INSERT INTO product_skus(product_id,sku_code,price,status) VALUES($1::bigint,$2,1000,'ACTIVE') RETURNING sku_id::text AS id`, [productId, tag])).rows[0]!.id;
    const warehouseId = (await client.query<{ id: string }>(`SELECT warehouse_id::text AS id FROM warehouses WHERE status='ACTIVE' LIMIT 1`)).rows[0]!.id;
    inventoryId = (await client.query<{ id: string }>(`INSERT INTO inventory(sku_id,warehouse_id,total_quantity,reserved_quantity,unavailable_quantity)
      VALUES($1::bigint,$2::bigint,10,2,1) RETURNING uuid::text AS id`, [skuId, warehouseId])).rows[0]!.id;
    await client.query(`INSERT INTO inventory_movements(sku_id,warehouse_id,movement_type,quantity_delta,idempotency_key,note,created_by)
      VALUES($1::bigint,$2::bigint,'INBOUND',10,$3,'Initial fixture stock',$4::bigint)`, [skuId, warehouseId, randomUUID(), sellerId]);
    store = new PgSellerInventoryStore(adapter); service = new SellerInventoryService(store); current = await service.detail(sellerId, inventoryId);
  }, 30000);
  afterAll(async () => { if (client) { await client.query('ROLLBACK').catch(() => undefined); client.release(); } await pool?.end(); });
  it('returns only owned UUID inventory, true computed quantities, scoped options and immutable ledger', async () => {
    const listed = await service.list(sellerId, { page: 1, pageSize: 10, q: '', status: 'ALL' });
    expect(listed.items).toHaveLength(1); expect(listed.summary).toEqual({ totalQuantity: '10', availableQuantity: '7', reservedQuantity: '2', unavailableQuantity: '1' });
    expect(current).toMatchObject({ inventoryId, totalQuantity: 10, availableQuantity: 7, reservedQuantity: 2, unavailableQuantity: 1 });
    expect(current.skuId).toMatch(/^[a-f\d-]{36}$/); expect(current.warehouseId).toMatch(/^[a-f\d-]{36}$/);
    expect(current).not.toHaveProperty('internalInventoryId');
    expect(await service.overview(sellerId)).toEqual({ skuCount: 1, availableSkuCount: 1, emptySkuCount: 0,
      totalQuantity: '10', availableQuantity: '7', reservedQuantity: '2', unavailableQuantity: '1' });
    expect((await service.overview('9223372036854775807')).skuCount).toBe(0);
    await expect(service.detail('1', inventoryId)).rejects.toMatchObject({ status: 404 });
    await expect(service.movements('1', inventoryId, 1, 10)).rejects.toMatchObject({ status: 404 });
    expect((await service.options(sellerId, true)).warehouses).toHaveLength(1);
    expect((await service.movements(sellerId, inventoryId, 1, 10)).items[0]).toMatchObject({ movementType: 'INBOUND', quantityDelta: 10 });
  });
  it('prevents overselling, replays retry keys and rejects stale versions without writing twice', async () => {
    await expect(service.adjust(sellerId, inventoryId, { ...base, action: 'OUTBOUND', quantity: 8, expectedVersion: current.version }, randomUUID(), meta)).rejects.toMatchObject({ code: 'INSUFFICIENT_AVAILABLE' });
    const key = randomUUID(), payload = { ...base, expectedVersion: current.version };
    const saved = await service.adjust(sellerId, inventoryId, payload, key, meta);
    expect(saved).toMatchObject({ totalQuantity: 13, reservedQuantity: 2, unavailableQuantity: 1, availableQuantity: 10 });
    expect(saved.version).not.toBe(current.version);
    expect(await service.adjust(sellerId, inventoryId, payload, key, meta)).toEqual(saved);
    await expect(service.adjust(sellerId, inventoryId, { ...payload, quantity: 4 }, key, meta)).rejects.toMatchObject({ code: 'IDEMPOTENCY_CONFLICT' });
    await expect(service.adjust(sellerId, inventoryId, payload, randomUUID(), meta)).rejects.toMatchObject({ code: 'INVENTORY_CHANGED' });
    expect((await service.movements(sellerId, inventoryId, 1, 10)).totalItems).toBe(2);
    const events = await client.query<{ count: number }>(`SELECT count(*)::int AS count FROM integration_outbox WHERE event_type='InventoryAdjusted' AND aggregate_id=$1`, [saved.skuId]);
    expect(events.rows[0]!.count).toBe(1);
    const eventPayload = await client.query<{ payload: string }>(`SELECT payload FROM integration_outbox WHERE event_type='InventoryAdjusted' AND aggregate_id=$1`, [saved.skuId]);
    expect(JSON.parse(eventPayload.rows[0]!.payload).reason).toBe(base.reason);
    current = saved;
  });
  it('tracks unavailable and restored items without changing total or reserved stock', async () => {
    current = await service.adjust(sellerId, inventoryId, { ...base, action: 'MARK_UNAVAILABLE', quantity: 2, expectedVersion: current.version }, randomUUID(), meta);
    expect(current).toMatchObject({ totalQuantity: 13, reservedQuantity: 2, unavailableQuantity: 3, availableQuantity: 8 });
    current = await service.adjust(sellerId, inventoryId, { ...base, action: 'RESTORE', quantity: 1, expectedVersion: current.version }, randomUUID(), meta);
    expect(current).toMatchObject({ totalQuantity: 13, reservedQuantity: 2, unavailableQuantity: 2, availableQuantity: 9 });
    const ledger = await service.movements(sellerId, inventoryId, 1, 10);
    expect(ledger.items.filter(m => m.movementType === 'ADJUSTMENT').map(m => m.quantityDelta)).toEqual([0, 0]);
  });
  it('allows output only from available stock and paginates/filter real records', async () => {
    current = await service.adjust(sellerId, inventoryId, { ...base, action: 'OUTBOUND', quantity: 9, expectedVersion: current.version }, randomUUID(), meta);
    expect(current).toMatchObject({ totalQuantity: 4, reservedQuantity: 2, unavailableQuantity: 2, availableQuantity: 0 });
    await expect(service.adjust(sellerId, inventoryId, { ...base, quantity: 2147483647, expectedVersion: current.version }, randomUUID(), meta)).rejects.toMatchObject({ code: 'INVALID_STOCK' });
    const filtered = await service.list(sellerId, { page: 1, pageSize: 10, q: 'fixture', status: 'OUT_OF_STOCK', warehouseId: current.warehouseId });
    expect(filtered.items).toHaveLength(1); expect(filtered.summary.availableQuantity).toBe('0');
    expect((await service.list(sellerId, { page: 1, pageSize: 10, q: '%', status: 'ALL' })).items).toHaveLength(0);
    const ledger = await service.movements(sellerId, inventoryId, 2, 2);
    expect(ledger).toMatchObject({ page: 2, totalItems: 5, totalPages: 3 }); expect(ledger.items).toHaveLength(2);
  });
  it('rolls back quantities and newly appended ledger if audit fails', async () => {
    const failing = { ...adapter, connect: async () => {
      const connection = await adapter.connect(); return { query: (text: string, values?: unknown[]) => {
        if (text.includes('INSERT INTO audit_logs')) throw new Error('Simulated audit failure');
        return connection.query(text, values);
      }, release: () => connection.release() };
    } } as unknown as pg.Pool;
    const broken = new SellerInventoryService(new PgSellerInventoryStore(failing));
    await expect(broken.adjust(sellerId, inventoryId, { ...base, expectedVersion: current.version }, randomUUID(), meta)).rejects.toThrow('Simulated audit failure');
    expect(await service.detail(sellerId, inventoryId)).toEqual(current);
    expect((await service.movements(sellerId, inventoryId, 1, 10)).totalItems).toBe(5);
  });
});
