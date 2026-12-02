import 'dotenv/config';
import type pg from 'pg';
import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createPool } from '../src/db/pool.js';
import { readEnv } from '../src/config/env.js';
import { PgSellerNotificationStore } from '../src/modules/notification/seller-notification-repository.js';
import { SellerNotificationEventRepository } from '../src/modules/notification/seller-notification-event-repository.js';
import { SellerNotificationWorker } from '../src/modules/notification/seller-notification-worker.js';
import { SellerNotificationService } from '../src/modules/notification/seller-notification-service.js';
import { notificationGroups } from '../src/modules/notification/seller-notification-types.js';

describe.skipIf(process.env.NEXUS_NOTIFICATION_SQL_TEST !== '1')('Seller notification PostgreSQL rollback integration', () => {
  let pool: pg.Pool, client: pg.PoolClient, store: PgSellerNotificationStore, worker: SellerNotificationWorker;
  let sellerId: string, productId: string, eventId: string;
  beforeAll(async () => {
    const env = readEnv(process.env); if (env.NODE_ENV !== 'development') throw new Error('DEV only');
    pool = createPool(env); client = await pool.connect();
    const guard = await client.query<{ value: string }>("SELECT config_value AS value FROM system_configs WHERE config_key='SYSTEM_ENV'");
    if (JSON.parse(guard.rows[0]?.value ?? 'null') !== 'DEV') throw new Error('DEV database required');
    await client.query('BEGIN');
    const adapter = { query: (text: string, values?: unknown[]) => client.query(text, values), connect: async () => ({
      query: async (text: string, values?: unknown[]) => {
        if (text === 'BEGIN') return client.query('SAVEPOINT notification_test');
        if (text === 'COMMIT') return client.query('RELEASE SAVEPOINT notification_test');
        if (text === 'ROLLBACK') { await client.query('ROLLBACK TO SAVEPOINT notification_test'); return client.query('RELEASE SAVEPOINT notification_test'); }
        return client.query(text, values);
      }, release: () => {},
    }) } as unknown as pg.Pool;
    // Isolate the fixture from historical events without changing or deleting event records.
    await client.query(`INSERT INTO integration_inbox(event_id,event_type,consumer,processing_status,processed_at)
      SELECT event_id,event_type,'seller-notifications-v1','PROCESSED',CURRENT_TIMESTAMP FROM integration_outbox`);
    await client.query(`INSERT INTO integration_inbox(event_id,event_type,consumer,processing_status,processed_at)
      SELECT event_id::uuid,event_type,'seller-notifications-v1','PROCESSED',CURRENT_TIMESTAMP FROM event_logs
      WHERE event_id ~* '^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$'`);
    await client.query(`INSERT INTO integration_inbox(event_id,event_type,consumer,processing_status,processed_at)
      SELECT md5('seller-order-history:'||history_id::text)::uuid,'OrderCreated','seller-notifications-v1','PROCESSED',CURRENT_TIMESTAMP FROM order_status_history`);
    const tag = randomUUID().replaceAll('-', '').slice(0, 20);
    sellerId = (await client.query<{ id: string }>(`INSERT INTO users(username,email,phone,identity_number,full_name,password_hash,status)
      VALUES($1,$2,$1,$1,'Notification rollback test','unused','ACTIVE') RETURNING user_id::text AS id`, [tag, `${tag}@example.invalid`])).rows[0]!.id;
    await client.query(`INSERT INTO user_roles(user_id,role_id) SELECT $1::bigint,role_id FROM roles WHERE role_code='SELLER' AND deleted_at IS NULL`, [sellerId]);
    const product = await client.query<{ uuid: string }>(`INSERT INTO products(seller_id,category_id,product_name,slug,status)
      SELECT $1::bigint,category_id,'Notification fixture',$2,'DRAFT' FROM categories WHERE deleted_at IS NULL LIMIT 1 RETURNING uuid::text`, [sellerId, tag]);
    productId = product.rows[0]!.uuid; eventId = randomUUID();
    const payload = JSON.stringify({ productId, sellerId: '1' }); // Deliberately forged destination in payload must be ignored.
    await client.query(`INSERT INTO integration_outbox(event_id,event_type,aggregate_type,aggregate_id,payload) VALUES($1::uuid,'ProductCreated','PRODUCT',$2,$3)`, [eventId, productId, payload]);
    await client.query(`INSERT INTO event_logs(event_id,event_type,aggregate_type,aggregate_id,message,payload) VALUES($1,'ProductCreated','PRODUCT',$2,'Fixture',$3)`, [eventId, productId, payload]);
    store = new PgSellerNotificationStore(adapter);
    worker = new SellerNotificationWorker(new SellerNotificationEventRepository(adapter));
  }, 30_000);
  afterAll(async () => { if (client) { await client.query('ROLLBACK').catch(() => undefined); client.release(); } await pool?.end(); });
  it('creates exactly one owned notification from duplicate event sources, uses UUID links and records delivery', async () => {
    await worker.tick(); await worker.tick();
    const listed = await store.list(sellerId, { page: 1, pageSize: 10, q: '', group: 'ALL', read: 'ALL' });
    expect(listed.totalItems).toBe(1); expect(listed.unreadCount).toBe(1);
    expect(listed.items[0]).toMatchObject({ relatedUrl: `#/seller/products/${productId}`, status: 'SENT', group: 'PRODUCT', channel: 'PUSH' });
    expect(listed.items[0]!.notificationId).toMatch(/^[a-f\d-]{36}$/);
    const original = await client.query<{ createdAt: string }>(`SELECT to_char(created_at,'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') AS "createdAt" FROM integration_outbox WHERE event_id=$1::uuid`, [eventId]);
    expect(listed.items[0]!.createdAt).toBe(original.rows[0]!.createdAt);
    expect(await store.detail('1', listed.items[0]!.notificationId)).toBeNull();
    expect(await store.markRead('1', listed.items[0]!.notificationId)).toBe(false);
    const rows = await client.query(`SELECT channel,(SELECT count(*)::int FROM notification_delivery_attempts a WHERE a.notification_id=n.notification_id) AS attempts FROM notifications n WHERE event_id=$1`, [eventId]);
    expect(rows.rows).toEqual([{ channel: 'PUSH', attempts: 1 }]);
  });
  it('persists read state and preferences and respects filters and disabled product notifications', async () => {
    const first = await store.list(sellerId, { page: 1, pageSize: 10, q: '', group: 'ALL', read: 'ALL' });
    await store.markRead(sellerId, first.items[0]!.notificationId); await store.markRead(sellerId, first.items[0]!.notificationId);
    expect((await store.summary(sellerId)).unreadCount).toBe(0);
    expect((await store.list(sellerId, { page: 1, pageSize: 10, q: '', group: 'ALL', read: 'UNREAD' })).items).toHaveLength(0);
    expect((await store.list(sellerId, { page: 1, pageSize: 10, q: '%', group: 'ALL', read: 'ALL' })).items).toHaveLength(0);
    const service = new SellerNotificationService(store);
    const prefs = notificationGroups.flatMap(group => (['PUSH', 'EMAIL'] as const).map(channel => ({ group, channel, enabled: group !== 'PRODUCT' })));
    await service.saveSettings(sellerId, prefs);
    expect((await service.settings(sellerId, true)).preferences).toEqual(prefs);
    await client.query(`INSERT INTO integration_outbox(event_id,event_type,aggregate_type,aggregate_id,payload) VALUES($1::uuid,'ProductUpdated','PRODUCT',$2,$3)`, [randomUUID(), productId, JSON.stringify({ productId })]);
    await worker.tick();
    expect((await store.summary(sellerId)).totalItems).toBe(1);
    await store.markRead(sellerId);
  });
  it('observes checkout order status history without changing the checkout module', async () => {
    const order = await client.query<{ id: string }>(`INSERT INTO orders(order_code,buyer_id,seller_id,status,source_type,shipping_recipient,shipping_phone,shipping_address_snapshot)
      VALUES($1,$2::bigint,$2::bigint,'PENDING_PAYMENT','CHECKOUT','Fixture','0123456789','Fixture address') RETURNING order_id::text AS id`, [randomUUID(), sellerId]);
    const orderId = order.rows[0]!.id;
    await client.query(`INSERT INTO order_status_history(order_id,new_status) VALUES($1::bigint,'PENDING_PAYMENT')`, [orderId]);
    await worker.tick(); await worker.tick();
    const first = await store.list(sellerId, { page: 1, pageSize: 10, q: '', group: 'ORDER', read: 'ALL' });
    expect(first.items).toHaveLength(1);
    expect(first.items[0]).toMatchObject({ notificationType: 'OrderCreated', mandatory: true });
    await client.query(`INSERT INTO order_status_history(order_id,old_status,new_status) VALUES($1::bigint,'PENDING_PAYMENT','PAID')`, [orderId]);
    await worker.tick();
    const second = await store.list(sellerId, { page: 1, pageSize: 10, q: '', group: 'ORDER', read: 'ALL' });
    expect(second.items).toHaveLength(2);
    expect(second.items.some(n => n.notificationType === 'OrderPaid')).toBe(true);
  });
  it('recovers an older adjustment reason from its exact event and scopes it to the notification owner', async () => {
    const sku = (await client.query<{ id: string; uuid: string }>(`INSERT INTO product_skus(product_id,sku_code,price,status)
      SELECT product_id,$2,1000,'ACTIVE' FROM products WHERE uuid=$1::uuid RETURNING sku_id::text AS id,uuid::text`, [productId,randomUUID()])).rows[0]!;
    const event = randomUUID(), payload = JSON.stringify({ skuId: sku.uuid, action: 'MARK_UNAVAILABLE', quantity: 1 });
    await client.query(`INSERT INTO event_logs(event_id,event_type,aggregate_type,aggregate_id,operator_user_id,message,payload)
      VALUES($1,'InventoryAdjusted','SKU',$2,$3::bigint,$4,$5)`, [event,sku.uuid,sellerId,'Chuyển sang không khả dụng: 1. Hàng trầy, cần kiểm tra lại.',payload]);
    await client.query(`INSERT INTO integration_outbox(event_id,event_type,aggregate_type,aggregate_id,payload) VALUES($1::uuid,'InventoryAdjusted','SKU',$2,$3)`, [event,sku.uuid,payload]);
    await worker.tick();
    const listed = await store.list(sellerId, { page: 1, pageSize: 10, q: '', group: 'INVENTORY', read: 'ALL' });
    expect(listed.items).toHaveLength(1);
    const id = listed.items[0]!.notificationId, service = new SellerNotificationService(store);
    expect((await service.detail(sellerId,id)).inventoryAdjustment).toEqual({ action: 'MARK_UNAVAILABLE', quantity: 1, reason: 'Hàng trầy, cần kiểm tra lại.' });
    expect(await store.adjustmentContext('1',id)).toBeNull();
    await expect(service.detail('1',id)).rejects.toMatchObject({ status: 404 });
    const unchanged = await client.query<{ payload: string }>('SELECT payload FROM event_logs WHERE event_id=$1', [event]);
    expect(JSON.parse(unchanged.rows[0]!.payload)).not.toHaveProperty('reason');
  });
});
