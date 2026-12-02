import 'dotenv/config';
import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type pg from 'pg';
import request from 'supertest';
import { hash } from 'bcryptjs';
import { createPool } from '../src/db/pool.js';
import { readEnv } from '../src/config/env.js';
import { PgSellerProductStore } from '../src/modules/catalog/seller-product-repository.js';
import { SellerProductService } from '../src/modules/catalog/seller-product-service.js';
import { createSellerProductDto, sellerProductQueryDto } from '../src/modules/catalog/seller-product-dto.js';
import { AuthService } from '../src/modules/user/services/auth.service.js';
import { PgAuthStore } from '../src/modules/user/repositories/auth.repository.js';
import { AccessTokens } from '../src/shared/tokens.js';
import { createApp, logger } from '../src/app.js';
import { CloudinaryImageStorage } from '../src/adapters/storage/cloudinary-image-storage.js';
import { ProductImageRepository } from '../src/modules/catalog/product-image-repository.js';
import { ProductImageService } from '../src/modules/catalog/product-image-service.js';

describe.skipIf(process.env.NEXUS_SELLER_SQL_TEST !== '1')('Seller product PostgreSQL DEV rollback integration', { timeout: 30000 }, () => {
  let pool: pg.Pool, client: pg.PoolClient, adapter: pg.Pool, service: SellerProductService;
  let sellerId: string, categoryId: string, warehouseId: string, username: string;
  const password = 'isolated-product-test-password';
  const meta = { ip: '127.0.0.1', userAgent: 'seller-product-test', traceId: 'seller-product-test' };
  beforeAll(async () => {
    const env = readEnv(process.env); if (env.NODE_ENV !== 'development') throw new Error('DEV only');
    pool = createPool(env); client = await pool.connect();
    const guard = await client.query<{ value: string }>("SELECT config_value AS value FROM public.system_configs WHERE config_key='SYSTEM_ENV'");
    if (JSON.parse(guard.rows[0]?.value ?? 'null') !== 'DEV') throw new Error('DEV database required');
    await client.query('BEGIN');
    // Production transaction code runs through savepoints; all fixture writes are rolled back after the suite.
    adapter = { query: (text: string, values?: unknown[]) => client.query(text, values), connect: async () => ({ query: async (text: string, values?: unknown[]) => {
      if (text === 'BEGIN') return client.query('SAVEPOINT seller_test');
      if (text === 'COMMIT') return client.query('RELEASE SAVEPOINT seller_test');
      if (text === 'ROLLBACK') { await client.query('ROLLBACK TO SAVEPOINT seller_test'); return client.query('RELEASE SAVEPOINT seller_test'); }
      return client.query(text, values);
    }, release: () => {} }) } as unknown as pg.Pool;
    const storage = process.env.NEXUS_CLOUDINARY_SQL_TEST === '1' && env.CLOUDINARY_CLOUD_NAME && env.CLOUDINARY_API_KEY && env.CLOUDINARY_API_SECRET
      ? new CloudinaryImageStorage({ cloudName: env.CLOUDINARY_CLOUD_NAME, apiKey: env.CLOUDINARY_API_KEY, apiSecret: env.CLOUDINARY_API_SECRET }) : undefined;
    service = new SellerProductService(new PgSellerProductStore(adapter), new ProductImageService(new ProductImageRepository('uploads/products'), false, storage));
    username = `seller_test_${Date.now()}`;
    const user = await client.query<{ id: string }>(`INSERT INTO public.users(username,email,phone,identity_number,full_name,password_hash,gender,status)
      VALUES($1,$2,$3,$4,'Seller rollback test',$5,'UNSPECIFIED','ACTIVE') RETURNING user_id::text AS id`,
      [username, `${username}@example.invalid`, username, username, await hash(password, 4)]);
    sellerId = user.rows[0]!.id;
    await client.query(`INSERT INTO public.user_roles(user_id,role_id) SELECT $1::bigint,role_id FROM public.roles WHERE role_code='SELLER' AND deleted_at IS NULL`, [sellerId]);
    categoryId = (await client.query<{ id: string }>("SELECT uuid::text AS id FROM public.categories WHERE status='ACTIVE' AND deleted_at IS NULL LIMIT 1")).rows[0]!.id;
    warehouseId = (await service.options()).warehouses[0]!.warehouseId;
  }, 30000);
  afterAll(async () => { if (client) { await client.query('ROLLBACK').catch(() => {}); client.release(); } await pool?.end(); });
  const input = () => createSellerProductDto.parse({ productName: 'Sản phẩm kiểm thử rollback', description: 'Không giữ dữ liệu sau kiểm thử',
    categoryId, warehouseId, basePrice: '999999999999', quantity: 7, weightGrams: 500, images: [] });
  it('persists product, SKU, inventory, ledger, audit/outbox and exact price without images', async () => {
    const created = await service.create(sellerId, input(), randomUUID(), meta);
    expect(created.imageUrl).toBeNull(); expect(created.basePrice).toBe('999999999999');
    const stored = await client.query(`SELECT p.seller_id::text,p.base_price::text,s.price::text AS sku_price,i.total_quantity,i.available_quantity,
      (SELECT count(image_id)::int FROM public.product_images WHERE product_id=p.product_id) AS images,
      (SELECT count(movement_id)::int FROM public.inventory_movements WHERE sku_id=s.sku_id) AS movements,
      (SELECT count(audit_log_id)::int FROM public.audit_logs WHERE entity_type='PRODUCT' AND entity_id=p.uuid::text) AS audits,
      (SELECT count(outbox_id)::int FROM public.integration_outbox WHERE aggregate_type='PRODUCT' AND aggregate_id=p.uuid::text) AS events
      FROM public.products p JOIN public.product_skus s ON s.product_id=p.product_id JOIN public.inventory i ON i.sku_id=s.sku_id WHERE p.uuid=$1::uuid`, [created.productId]);
    expect(stored.rows[0]).toMatchObject({ seller_id: sellerId, total_quantity: 7, available_quantity: 7, images: 0, movements: 1, audits: 1, events: 1 });
    expect(BigInt(stored.rows[0].base_price.split('.')[0])).toBe(999999999999n);
    const listed = await service.list(sellerId, sellerProductQueryDto.parse({ q: created.productId }));
    expect(listed.items[0]).toMatchObject({ productId: created.productId, quantity: 7, basePrice: '999999999999' });
    expect((await service.list('9223372036854775807', sellerProductQueryDto.parse({ q: created.productId }))).items).toEqual([]);
  });
  it('replays an identical request, rejects changed retries and duplicate SKU', async () => {
    const key = randomUUID(); const body = { ...input(), skuCode: `TEST-${randomUUID()}` };
    const created = await service.create(sellerId, body, key, meta);
    expect(await service.create(sellerId, body, key, meta)).toEqual(created);
    await expect(service.create(sellerId, { ...body, quantity: 8 }, key, meta)).rejects.toMatchObject({ code: 'IDEMPOTENCY_CONFLICT' });
    await expect(service.create(sellerId, body, randomUUID(), meta)).rejects.toMatchObject({ code: 'SKU_EXISTS' });
    const count = await client.query<{ total: number }>('SELECT count(sku_id)::int AS total FROM public.product_skus WHERE sku_code=$1', [body.skuCode]);
    expect(count.rows[0]!.total).toBe(1);
  });
  it('stores online image URLs unchanged and reads the primary image back through the seller list', async () => {
    const imageUrl = 'https://images.example.com/dong-ho.jpg';
    const created = await service.create(sellerId, { ...input(), images: [{ imageUrl, altText: 'Ảnh kiểm thử' }] }, randomUUID(), meta);
    const image = await client.query('SELECT pi.image_url,pi.is_primary,pi.sort_order FROM public.product_images pi JOIN public.products p ON p.product_id=pi.product_id WHERE p.uuid=$1::uuid', [created.productId]);
    expect(image.rows).toEqual([{ image_url: imageUrl, is_primary: true, sort_order: 0 }]);
    const listed = await service.list(sellerId, sellerProductQueryDto.parse({ q: created.productId }));
    expect(listed.items[0]!.imageUrl).toBe(imageUrl);
  });
  it('rolls product and SKU back if stock initialization fails', async () => {
    const code = `TEST-${randomUUID()}`;
    await expect(service.create(sellerId, { ...input(), skuCode: code, warehouseId: '00000000-0000-0000-0000-000000000000' }, randomUUID(), meta)).rejects.toMatchObject({ code: 'WAREHOUSE_UNAVAILABLE' });
    expect((await client.query('SELECT sku_id FROM public.product_skus WHERE sku_code=$1', [code])).rows).toHaveLength(0);
    await expect(service.create(sellerId, { ...input(), categoryId: '00000000-0000-0000-0000-000000000000' }, randomUUID(), meta)).rejects.toMatchObject({ code: 'CATEGORY_UNAVAILABLE' });
  });
  it('real seller login creates a draft through HTTP and reads it back from PostgreSQL', async () => {
    logger.level = 'silent'; const origin = 'http://localhost:8443';
    const auth = new AuthService(new PgAuthStore(adapter), new AccessTokens('isolated-product-secret-'.repeat(3)));
    const app = createApp(auth, { origin, secure: false, sellerProducts: service });
    const login = await request(app).post('/api/v1/auth/login').set('Origin', origin).set('X-Nexus-Request', '1').send({ username, password });
    expect(login.status).toBe(200);
    const api = (method: 'get' | 'post', path: string) => request(app)[method]('/api/v1/seller/products' + path).set('Authorization', `Bearer ${login.body.accessToken}`).set('Origin', origin).set('X-Nexus-Request', '1');
    expect((await api('get', '/options')).body.data.warehouses.length).toBeGreaterThan(0);
    const response = await api('post', '').set('Idempotency-Key', randomUUID()).send({ ...input(), basePrice: '0', quantity: 0, status: 'DRAFT' });
    expect(response.status, JSON.stringify(response.body)).toBe(201);
    const listed = await api('get', '?status=DRAFT'); expect(listed.status).toBe(200);
    expect(listed.body.data.items.some((item: { productId: string }) => item.productId === response.body.data.productId)).toBe(true);
  }, 30000);
  it.skipIf(process.env.NEXUS_CLOUDINARY_SQL_TEST !== '1')('uploads a generated fixture to real Cloudinary through authenticated HTTP and stores its URL in PostgreSQL', async () => {
    logger.level = 'silent'; const origin = 'http://localhost:8443';
    const auth = new AuthService(new PgAuthStore(adapter), new AccessTokens('isolated-cloudinary-secret-'.repeat(3)));
    const app = createApp(auth, { origin, secure: false, sellerProducts: service });
    const session = await auth.login(username, password, meta);
    const api = (method: 'get' | 'post', path: string) => request(app)[method]('/api/v1/seller/products' + path).set('Authorization', `Bearer ${session.accessToken}`).set('Origin', origin).set('X-Nexus-Request', '1');
    const fixture = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aD1sAAAAASUVORK5CYII=', 'base64');
    const uploaded = await api('post', '/images').set('Content-Type', 'image/png').send(fixture);
    expect(uploaded.status, JSON.stringify(uploaded.body)).toBe(201);
    const imageUrl: string = uploaded.body.data.imageUrl;
    expect(imageUrl).toMatch(/^https:\/\/res.cloudinary.com\//);
    const delivery = await fetch(imageUrl, { method: 'HEAD' }); expect(delivery.status).toBe(200);
    const created = await api('post', '').set('Idempotency-Key', randomUUID()).send({ ...input(), images: [{ imageUrl, altText: 'Generated Cloudinary fixture' }] });
    expect(created.status, JSON.stringify(created.body)).toBe(201);
    const stored = await client.query('SELECT pi.image_url,pi.is_primary FROM public.product_images pi JOIN public.products p ON p.product_id=pi.product_id WHERE p.uuid=$1::uuid', [created.body.data.productId]);
    expect(stored.rows).toEqual([{ image_url: imageUrl, is_primary: true }]);
    const listed = await api('get', '?q=' + created.body.data.productId);
    expect(listed.body.data.items[0].imageUrl).toBe(imageUrl);
  }, 60000);
});
