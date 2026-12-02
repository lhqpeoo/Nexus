import 'dotenv/config';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type pg from 'pg';
import request from 'supertest';
import { hash } from 'bcryptjs';
import { createPool } from '../src/db/pool.js';
import { readEnv } from '../src/config/env.js';
import { PgSellerAuctionRepository } from '../src/modules/auction/seller-auction-repository.js';
import { SellerAuctionService } from '../src/modules/auction/seller-auction-service.js';
import { AuthService } from '../src/modules/user/services/auth.service.js';
import { PgAuthStore } from '../src/modules/user/repositories/auth.repository.js';
import { AccessTokens } from '../src/shared/tokens.js';
import { createApp, logger } from '../src/app.js';

describe.skipIf(process.env.NEXUS_SELLER_SQL_TEST !== '1')(
  'Seller Auction PostgreSQL DEV rollback integration (Full End-to-End Flow)',
  { timeout: 30000 },
  () => {
    let pool: pg.Pool;
    let client: pg.PoolClient;
    let adapter: pg.Pool;
    let service: SellerAuctionService;
    let sellerId: string;
    let otherSellerId: string;
    let username: string;
    let productUuid: string;
    let productId: string;
    let skuUuid: string;
    const password = 'isolated-auction-test-password';

    beforeAll(async () => {
      const env = readEnv({ ...process.env, NODE_ENV: 'development' });
      pool = createPool(env);
      client = await pool.connect();

      const guard = await client.query<{ value: string }>(
        "SELECT config_value AS value FROM public.system_configs WHERE config_key='SYSTEM_ENV'"
      );
      if (JSON.parse(guard.rows[0]?.value ?? 'null') !== 'DEV') {
        throw new Error('DEV database required');
      }

      await client.query('BEGIN');

      adapter = {
        query: (text: string, values?: unknown[]) => client.query(text, values),
        connect: async () => ({
          query: async (text: string, values?: unknown[]) => {
            if (text === 'BEGIN') return client.query('SAVEPOINT seller_auction_test');
            if (text === 'COMMIT') return client.query('RELEASE SAVEPOINT seller_auction_test');
            if (text === 'ROLLBACK') {
              await client.query('ROLLBACK TO SAVEPOINT seller_auction_test');
              return client.query('RELEASE SAVEPOINT seller_auction_test');
            }
            return client.query(text, values);
          },
          release: () => {},
        }),
      } as unknown as pg.Pool;

      service = new SellerAuctionService(new PgSellerAuctionRepository(adapter));
      username = `seller_auc_${Date.now()}`;
      const pwdHash = await hash(password, 4);

      const user1 = await client.query<{ id: string }>(
        `INSERT INTO public.users(username,email,phone,identity_number,full_name,password_hash,gender,status)
         VALUES($1,$2,$3,$4,'Seller Auction Test',$5,'UNSPECIFIED','ACTIVE')
         RETURNING user_id::text AS id`,
        [username, `${username}@example.invalid`, username, username, pwdHash]
      );
      sellerId = user1.rows[0]!.id;

      const user2 = await client.query<{ id: string }>(
        `INSERT INTO public.users(username,email,phone,identity_number,full_name,password_hash,gender,status)
         VALUES($1,$2,$3,$4,'Other Seller Test',$5,'UNSPECIFIED','ACTIVE')
         RETURNING user_id::text AS id`,
        [`${username}_2`, `${username}_2@example.invalid`, `${username}_2`, `${username}_2`, pwdHash]
      );
      otherSellerId = user2.rows[0]!.id;

      await client.query(
        `INSERT INTO public.user_roles(user_id,role_id)
         SELECT $1::bigint, role_id FROM public.roles WHERE role_code='SELLER' AND deleted_at IS NULL`,
        [sellerId]
      );

      const category = await client.query<{ id: string }>(
        "SELECT category_id::text AS id FROM public.categories WHERE status='ACTIVE' AND deleted_at IS NULL LIMIT 1"
      );
      const categoryId = category.rows[0]!.id;

      const productRes = await client.query<{ id: string; uuid: string }>(
        `INSERT INTO public.products(seller_id,category_id,product_name,slug,description,base_price,status)
         VALUES($1::bigint,$2::bigint,'Máy ảnh Fujifilm X-T5 Đấu giá',$3,'Mô tả máy ảnh đấu giá',35000000,'ACTIVE')
         RETURNING product_id::text AS id, uuid::text AS uuid`,
        [sellerId, categoryId, `fujifilm-xt5-${Date.now()}`]
      );
      productId = productRes.rows[0]!.id;
      productUuid = productRes.rows[0]!.uuid;

      const sku = await client.query<{id:string;uuid:string}>(
        `INSERT INTO public.product_skus(product_id,sku_code,price,weight_grams,status)
         VALUES($1::bigint,$2,35000000,600,'ACTIVE') RETURNING sku_id::text AS id,uuid::text AS uuid`,
        [productId, `SKU-AUC-${Date.now()}`]
      );
      skuUuid = sku.rows[0]!.uuid;
      const warehouse = await client.query<{id:string}>("SELECT warehouse_id::text AS id FROM public.warehouses WHERE status='ACTIVE' ORDER BY warehouse_id LIMIT 1");
      if(!warehouse.rows[0])throw new Error('Active DEV warehouse required');
      await client.query('INSERT INTO public.inventory(sku_id,warehouse_id,total_quantity,reserved_quantity,unavailable_quantity) VALUES($1::bigint,$2::bigint,3,0,0)',[sku.rows[0]!.id,warehouse.rows[0].id]);
    }, 30000);

    afterAll(async () => {
      if (client) {
        await client.query('ROLLBACK').catch(() => {});
        client.release();
      }
      await pool?.end();
    });

    it('creates, schedules, automatically starts, and cancels an auction in PostgreSQL', async () => {
      logger.level = 'silent';
      const origin = 'http://localhost:8443';
      const auth = new AuthService(
        new PgAuthStore(adapter),
        new AccessTokens('isolated-auction-secret-'.repeat(3))
      );
      const app = createApp(auth, { origin, secure: false, sellerAuctions: service });

      const login = await request(app)
        .post('/api/v1/auth/login')
        .set('Origin', origin)
        .set('X-Nexus-Request', '1')
        .send({ username, password });
      expect(login.status).toBe(200);
      const token: string = login.body.accessToken;

      const startAt = new Date(Date.now() + 3600_000).toISOString();
      const endAt = new Date(Date.now() + 86400_000 * 2).toISOString();

      // 1. POST /api/v1/seller/auctions (Create DRAFT auction using product UUID)
      const createRes = await request(app)
        .post('/api/v1/seller/auctions')
        .set('Authorization', `Bearer ${token}`)
        .set('Origin', origin)
        .set('X-Nexus-Request', '1')
        .send({
          product_id: productUuid,
          sku_id: skuUuid,
          starting_price: '30000000',
          bid_increment: '500000',
          reserve_price: '35000000',
          start_at: startAt,
          end_at: endAt,
          status: 'DRAFT',
        });
      expect(createRes.status, JSON.stringify(createRes.body)).toBe(201);
      const auctionUuid: string = createRes.body.data.auction_id;
      expect(auctionUuid).toMatch(
        /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
      );
      expect(createRes.body.data.status).toBe('DRAFT');

      // 2. GET /api/v1/seller/auctions (F12 strict 8 fields)
      const listRes = await request(app)
        .get('/api/v1/seller/auctions?page=1&pageSize=10')
        .set('Authorization', `Bearer ${token}`);
      expect(listRes.status).toBe(200);
      expect(listRes.body.data.totalItems).toBe(1);
      const card = listRes.body.data.items[0];
      expect(Object.keys(card).sort()).toEqual(
        [
          'auction_id',
          'auction_code',
          'product_name',
          'starting_price',
          'current_price',
          'start_at',
          'end_at',
          'status',
        ].sort()
      );
      expect(card.auction_id).toBe(auctionUuid);
      expect(card.product_name).toBe('Máy ảnh Fujifilm X-T5 Đấu giá');

      // Other seller cannot see this seller's auctions
      const otherList = await service.list(otherSellerId, { page: 1, pageSize: 10 });
      expect(otherList.items).toHaveLength(0);

      // 3. GET /api/v1/auctions/:auction_id
      const detailRes = await request(app)
        .get(`/api/v1/auctions/${auctionUuid}`)
        .set('Authorization', `Bearer ${token}`);
      expect(detailRes.status).toBe(200);
      expect(detailRes.body.data).toMatchObject({
        auction_id: auctionUuid,
        product_id: productUuid,
        product_name: 'Máy ảnh Fujifilm X-T5 Đấu giá',
        starting_price: '30000000',
        current_price: '30000000',
        status: 'DRAFT',
      });

      const update = (status: 'ACTIVE' | 'SCHEDULED') => request(app)
        .put(`/api/v1/auctions/${auctionUuid}`)
        .set('Authorization', `Bearer ${token}`)
        .set('Origin', origin)
        .set('X-Nexus-Request', '1')
        .send({
          starting_price: '31000000',
          bid_increment: '500000',
          reserve_price: '36000000',
          start_at: startAt,
          end_at: endAt,
          status,
        });
      expect((await update('ACTIVE')).status).toBe(400);
      const updateRes = await update('SCHEDULED');
      expect(updateRes.status, JSON.stringify(updateRes.body)).toBe(200);
      expect(updateRes.body.data.starting_price).toBe('31000000');
      expect(updateRes.body.data.status).toBe('SCHEDULED');

      await client.query(
        "UPDATE public.auctions SET start_at = (CURRENT_TIMESTAMP AT TIME ZONE 'UTC') - interval '1 minute' WHERE uuid = $1::uuid",
        [auctionUuid],
      );
      const started = await request(app).get(`/api/v1/auctions/${auctionUuid}`).set('Authorization', `Bearer ${token}`);
      expect(started.status).toBe(200);
      expect(started.body.data.status).toBe('ACTIVE');

      // Once ACTIVE, editing configuration is locked (409 AUCTION_EDIT_LOCKED)
      const lockedEditRes = await request(app)
        .put(`/api/v1/auctions/${auctionUuid}`)
        .set('Authorization', `Bearer ${token}`)
        .set('Origin', origin)
        .set('X-Nexus-Request', '1')
        .send({
          starting_price: '32000000',
          bid_increment: '500000',
          start_at: startAt,
          end_at: endAt,
        });
      expect(lockedEditRes.status).toBe(409);
      expect(lockedEditRes.body.code).toBe('AUCTION_EDIT_LOCKED');

      // 5. PUT /api/v1/auctions/:auction_id/cancel
      const cancelRes = await request(app)
        .put(`/api/v1/auctions/${auctionUuid}/cancel`)
        .set('Authorization', `Bearer ${token}`)
        .set('Origin', origin)
        .set('X-Nexus-Request', '1')
        .send({ reason: 'Phát hiện lỗi ngoại quan trước khi giao đấu giá.' });
      expect(cancelRes.status, JSON.stringify(cancelRes.body)).toBe(200);
      expect(cancelRes.body.data).toMatchObject({
        auction_id: auctionUuid,
        old_status: 'ACTIVE',
        status: 'CANCELLED',
        cancellation_reason: 'Phát hiện lỗi ngoại quan trước khi giao đấu giá.',
      });

      // Verify the create, schedule, automatic start and cancellation history entries.
      const dbCheck = await client.query<{
        status: string;
        cancellation_reason: string;
        history_count: number;
      }>(
        `SELECT
           a.status,
           a.cancellation_reason,
           (SELECT COUNT(*)::int FROM public.auction_status_history ash WHERE ash.auction_id = a.auction_id) AS history_count
         FROM public.auctions a
         WHERE a.uuid = $1::uuid`,
        [auctionUuid]
      );
      expect(dbCheck.rows[0]).toEqual({
        status: 'CANCELLED',
        cancellation_reason: 'Phát hiện lỗi ngoại quan trước khi giao đấu giá.',
        history_count: 4,
      });
    });

    it('filters eligible products/SKUs, enforces inventory/ownership and records the created event atomically',async()=>{
      const options = await service.createOptions(sellerId,{page:1,pageSize:50});
      expect(options.items.some(item=>item.productId===productUuid && item.skus.some(sku=>sku.skuId===skuUuid))).toBe(true);
      const input = {product_id:productUuid,sku_id:skuUuid,starting_price:'100000',bid_increment:'1000',reserve_price:null,
        start_at:new Date(Date.now()+3600000).toISOString(),end_at:new Date(Date.now()+7200000).toISOString(),status:'SCHEDULED' as const};
      await expect(service.create(otherSellerId,input,{ip:'',userAgent:'test',traceId:'other'})).rejects.toMatchObject({status:403});
      const created = await service.create(sellerId,input,{ip:'',userAgent:'test',traceId:'create-event'});
      expect(created.status).toBe('SCHEDULED');
      expect((await service.createOptions(sellerId,{page:1,pageSize:50})).items.some(item=>item.productId===productUuid)).toBe(false);
      await expect(service.create(sellerId,input,{ip:'',userAgent:'test',traceId:'duplicate'})).rejects.toMatchObject({code:'PRODUCT_AUCTION_EXISTS'});
      const events=await client.query<{event_type:string}>("SELECT event_type FROM public.integration_outbox WHERE aggregate_type='AUCTION' AND aggregate_id=$1 ORDER BY event_type",[created.auction_id]);
      expect(events.rows.map(item=>item.event_type)).toEqual(['AuctionCreated','AuctionScheduled']);
    });

    it('rejects sold-out SKU and rolls back creation if audit persistence fails',async()=>{
      await client.query("UPDATE public.auctions SET status='CANCELLED' WHERE product_id=$1::bigint",[productId]);
      const input={product_id:productUuid,sku_id:skuUuid,starting_price:'100000',bid_increment:'1000',reserve_price:null,
        start_at:new Date(Date.now()+3600000).toISOString(),end_at:new Date(Date.now()+7200000).toISOString(),status:'DRAFT' as const};
      await client.query('UPDATE public.inventory SET total_quantity=0 WHERE sku_id=(SELECT sku_id FROM public.product_skus WHERE uuid=$1::uuid)',[skuUuid]);
      await expect(service.create(sellerId,input,{ip:'',userAgent:'test',traceId:'empty'})).rejects.toMatchObject({code:'AUCTION_OUT_OF_STOCK'});
      await client.query('UPDATE public.inventory SET total_quantity=3 WHERE sku_id=(SELECT sku_id FROM public.product_skus WHERE uuid=$1::uuid)',[skuUuid]);
      const before=await client.query<{count:string}>('SELECT count(*)::text AS count FROM public.auctions WHERE product_id=$1::bigint',[productId]);
      // Force the audit write to fail after INSERT; the test adapter rolls back the savepoint.
      await expect(service.create(sellerId,input,{ip:'x'.repeat(1000),userAgent:'test',traceId:'rollback'})).rejects.toThrow();
      const after=await client.query<{count:string}>('SELECT count(*)::text AS count FROM public.auctions WHERE product_id=$1::bigint',[productId]);
      expect(after.rows[0]?.count).toBe(before.rows[0]?.count);
    });
  }
);
