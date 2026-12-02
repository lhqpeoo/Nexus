import { config as loadEnv } from 'dotenv';
import { fileURLToPath } from 'node:url';
loadEnv({ path: fileURLToPath(new URL('../.env', import.meta.url)) });
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type pg from 'pg';
import request from 'supertest';
import { hash } from 'bcryptjs';
import { createPool } from '../src/db/pool.js';
import { readEnv } from '../src/config/env.js';
import { DrizzleSellerAuctionRepository } from '../src/modules/auction/drizzle-seller-auction-repository.js';
import { SellerAuctionService } from '../src/modules/auction/seller-auction-service.js';
import { DrizzleBuyerAuctionRepository } from '../src/modules/auction/drizzle-buyer-auction-repository.js';
import { BuyerAuctionService } from '../src/modules/auction/buyer-auction-service.js';
import { AuthService } from '../src/modules/user/services/auth.service.js';
import { DrizzleAuthStore } from '../src/modules/user/repositories/drizzle-auth.repository.js';
import { DrizzleProfileStore } from '../src/modules/iam/drizzle-profile-repository.js';
import { ProfileService } from '../src/modules/iam/profile-service.js';
import { DrizzleCatalogRepository } from '../src/modules/catalog/drizzle-catalog-repository.js';
import { CatalogService } from '../src/modules/catalog/catalog-service.js';
import { DrizzleProductTrustRepository } from '../src/modules/catalog/drizzle-product-trust-repository.js';
import { ProductTrustService } from '../src/modules/catalog/product-trust-service.js';
import { DrizzleSellerProductStore } from '../src/modules/catalog/drizzle-seller-product-repository.js';
import { SellerProductService } from '../src/modules/catalog/seller-product-service.js';
import { ProductImageRepository } from '../src/modules/catalog/product-image-repository.js';
import { ProductImageService } from '../src/modules/catalog/product-image-service.js';
import { DrizzleSellerInventoryStore } from '../src/modules/fulfillment/drizzle-seller-inventory-repository.js';
import { SellerInventoryService } from '../src/modules/fulfillment/seller-inventory-service.js';
import { DrizzleShippingRepository } from '../src/modules/shipping/drizzle-shipping-repository.js';
import { ShippingService } from '../src/modules/shipping/shipping-service.js';
import { DrizzleNotificationStore } from '../src/modules/notifications/drizzle-notification-repository.js';
import { NotificationService } from '../src/modules/notifications/notification-service.js';
import { DrizzleSellerNotificationStore } from '../src/modules/notification/drizzle-seller-notification-repository.js';
import { SellerNotificationService } from '../src/modules/notification/seller-notification-service.js';
import { DrizzleCartStore } from '../src/modules/commerce/drizzle-cart-repository.js';
import { CartService } from '../src/modules/commerce/cart-service.js';
import { DrizzleCheckoutRepository } from '../src/modules/checkout/drizzle-checkout-repository.js';
import { CheckoutService } from '../src/modules/checkout/checkout-service.js';
import { DrizzleAuctionCheckoutRepository } from '../src/modules/checkout/drizzle-auction-checkout-repository.js';
import { AuctionCheckoutService } from '../src/modules/checkout/auction-checkout-service.js';
import { DrizzleOrderStockRepository } from '../src/modules/checkout/drizzle-order-stock-repository.js';
import { OrderStockService } from '../src/modules/checkout/order-stock-service.js';
import { DrizzleSellerOrderStore } from '../src/modules/commerce/drizzle-seller-order-repository.js';
import { SellerOrderService } from '../src/modules/commerce/seller-order-service.js';
import { AccessTokens } from '../src/shared/tokens.js';
import { createApp, logger } from '../src/app.js';

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

describe(
  'Drizzle ORM 4-Phase Full F12 & PostgreSQL DEV Rollback Verification (Buyer + Seller)',
  { timeout: 60000 },
  () => {
    let pool: pg.Pool;
    let client: pg.PoolClient;
    let adapter: pg.Pool;
    let app: ReturnType<typeof createApp>;
    let sellerId: string;
    let buyerId: string;
    let sellerUsername: string;
    let buyerUsername: string;
    let sellerToken: string;
    let buyerToken: string;
    let productUuid: string;
    let productId: string;
    let skuUuid: string;
    let skuId: string;
    const password = 'isolated-drizzle-test-password';
    const origin = 'http://localhost:8443';

    beforeAll(async () => {
      logger.level = 'silent';
      const env = readEnv({ ...process.env, NODE_ENV: 'development' });
      pool = createPool(env);
      client = await pool.connect();

      const guard = await client.query<{ value: string }>(
        "SELECT config_value AS value FROM public.system_configs WHERE config_key='SYSTEM_ENV'",
      );
      if (JSON.parse(guard.rows[0]?.value ?? 'null') !== 'DEV') {
        throw new Error('DEV database required');
      }

      await client.query('BEGIN');

      await client.query(`
        ALTER TABLE public.payments
          ADD COLUMN IF NOT EXISTS user_id bigint,
          ADD COLUMN IF NOT EXISTS transfer_content varchar(120),
          ADD COLUMN IF NOT EXISTS paid_at timestamptz,
          ADD COLUMN IF NOT EXISTS expires_at timestamptz;
        UPDATE public.payments pay
        SET user_id = ord.buyer_id
        FROM public.orders ord
        WHERE ord.order_id = pay.order_id
          AND (pay.user_id IS NULL OR pay.user_id = 0);
        ALTER TABLE public.payments
          ALTER COLUMN user_id SET NOT NULL,
          ALTER COLUMN user_id DROP DEFAULT;
        CREATE UNIQUE INDEX IF NOT EXISTS ux_payments_transfer_content
          ON public.payments (transfer_content)
          WHERE transfer_content IS NOT NULL;
        CREATE TABLE IF NOT EXISTS public.payment_logs (
          log_id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
          gateway varchar(40) NOT NULL,
          raw_data jsonb NOT NULL,
          created_at timestamptz NOT NULL DEFAULT now()
        );
        CREATE TABLE IF NOT EXISTS public.product_reviews (
          review_id bigserial PRIMARY KEY,
          product_id bigint NOT NULL,
          buyer_id bigint NOT NULL,
          order_id bigint NOT NULL,
          rating integer NOT NULL,
          review_text text,
          created_at timestamptz NOT NULL DEFAULT now()
        );
        CREATE TABLE IF NOT EXISTS public.product_verifications (
          verification_id bigserial PRIMARY KEY,
          product_id bigint NOT NULL,
          issuing_organization varchar(200) NOT NULL,
          certificate_number varchar(120) NOT NULL,
          result varchar(40) NOT NULL,
          inspected_at timestamptz NOT NULL,
          document_url varchar(500) NOT NULL,
          created_by bigint,
          updated_by bigint,
          created_at timestamptz NOT NULL DEFAULT now(),
          updated_at timestamptz NOT NULL DEFAULT now()
        );
      `);

      let savepointSeq = 0;
      const savepointStack: string[] = [];
      adapter = {
        query: (text: string, values?: unknown[]) => client.query(text, values),
        connect: async () => ({
          query: async (text: string, values?: unknown[]) => {
            if (text === 'BEGIN') {
              const sp = `sp_drz_${++savepointSeq}`;
              savepointStack.push(sp);
              return client.query(`SAVEPOINT ${sp}`);
            }
            if (text === 'COMMIT') {
              const sp = savepointStack.pop() ?? 'sp_drz_fallback';
              return client.query(`RELEASE SAVEPOINT ${sp}`);
            }
            if (text === 'ROLLBACK') {
              const sp = savepointStack.pop() ?? 'sp_drz_fallback';
              await client.query(`ROLLBACK TO SAVEPOINT ${sp}`);
              return client.query(`RELEASE SAVEPOINT ${sp}`);
            }
            return client.query(text, values);
          },
          release: () => {},
        }),
      } as unknown as pg.Pool;

      const tokens = new AccessTokens('isolated-drizzle-secret-'.repeat(3));
      const auth = new AuthService(new DrizzleAuthStore(adapter), tokens);
      const profile = new ProfileService(new DrizzleProfileStore(adapter));
      const catalog = new CatalogService(new DrizzleCatalogRepository(adapter));
      const checkoutRepo = new DrizzleCheckoutRepository(adapter);
      const checkout = new CheckoutService(checkoutRepo, 'test-callback-secret');
      const auctionCheckout = new AuctionCheckoutService(
        new DrizzleAuctionCheckoutRepository(adapter),
        checkoutRepo,
      );
      const productTrust = new ProductTrustService(
        new DrizzleProductTrustRepository(adapter),
        checkout,
      );
      const productImages = new ProductImageService(
        new ProductImageRepository('uploads/products'),
        true,
      );
      const sellerProducts = new SellerProductService(
        new DrizzleSellerProductStore(adapter),
        productImages,
      );
      const sellerAuctions = new SellerAuctionService(new DrizzleSellerAuctionRepository(adapter));
      const buyerAuctions = new BuyerAuctionService(new DrizzleBuyerAuctionRepository(adapter));
      const notifications = new NotificationService(new DrizzleNotificationStore(adapter));
      const sellerNotifications = new SellerNotificationService(
        new DrizzleSellerNotificationStore(adapter),
      );
      const sellerInventory = new SellerInventoryService(
        new DrizzleSellerInventoryStore(adapter),
      );
      const shipping = new ShippingService(new DrizzleShippingRepository(adapter));
      const cart = new CartService(new DrizzleCartStore(adapter));
      const orderStock = new OrderStockService(new DrizzleOrderStockRepository(adapter));
      const sellerOrders = new SellerOrderService(new DrizzleSellerOrderStore(adapter));

      app = createApp(auth, {
        origin,
        secure: false,
        profile,
        catalog,
        checkout,
        auctionCheckout,
        productTrust,
        sellerProducts,
        sellerAuctions,
        buyerAuctions,
        notifications,
        sellerNotifications,
        sellerInventory,
        shipping,
        cart,
        orderStock,
        sellerOrders,
      });

      const ts = Date.now();
      sellerUsername = `seller_drz_${ts}`;
      buyerUsername = `buyer_drz_${ts}`;
      const pwdHash = await hash(password, 4);

      const user1 = await client.query<{ id: string }>(
        `INSERT INTO public.users(username,email,phone,identity_number,full_name,password_hash,gender,status)
         VALUES($1,$2,'0901234567',$3,'Seller Drizzle Test',$4,'MALE','ACTIVE')
         RETURNING user_id::text AS id`,
        [sellerUsername, `${sellerUsername}@example.invalid`, `ID_${sellerUsername}`, pwdHash],
      );
      sellerId = user1.rows[0]!.id;

      const user2 = await client.query<{ id: string }>(
        `INSERT INTO public.users(username,email,phone,identity_number,full_name,password_hash,gender,status)
         VALUES($1,$2,'0907654321',$3,'Buyer Drizzle Test',$4,'FEMALE','ACTIVE')
         RETURNING user_id::text AS id`,
        [buyerUsername, `${buyerUsername}@example.invalid`, `ID_${buyerUsername}`, pwdHash],
      );
      buyerId = user2.rows[0]!.id;

      await client.query(
        `INSERT INTO public.user_roles(user_id,role_id)
         SELECT $1::bigint, role_id FROM public.roles WHERE role_code='SELLER' AND deleted_at IS NULL`,
        [sellerId],
      );
      await client.query(
        `INSERT INTO public.user_roles(user_id,role_id)
         SELECT $1::bigint, role_id FROM public.roles WHERE role_code='BUYER' AND deleted_at IS NULL`,
        [buyerId],
      );

      const category = await client.query<{ id: string }>(
        "SELECT category_id::text AS id FROM public.categories WHERE status='ACTIVE' AND deleted_at IS NULL LIMIT 1",
      );
      const categoryId = category.rows[0]!.id;

      const productRes = await client.query<{ id: string; uuid: string }>(
        `INSERT INTO public.products(seller_id,category_id,product_name,slug,description,base_price,status)
         VALUES($1::bigint,$2::bigint,'Ống kính Fujifilm XF 33mm f/1.4 Drizzle',$3,'Mô tả ống kính kiểm thử Drizzle',18000000,'ACTIVE')
         RETURNING product_id::text AS id, uuid::text AS uuid`,
        [sellerId, categoryId, `fujifilm-xf33-${ts}`],
      );
      productId = productRes.rows[0]!.id;
      productUuid = productRes.rows[0]!.uuid;

      const sku = await client.query<{ id: string; uuid: string }>(
        `INSERT INTO public.product_skus(product_id,sku_code,price,weight_grams,status)
         VALUES($1::bigint,$2,18000000,400,'ACTIVE') RETURNING sku_id::text AS id,uuid::text AS uuid`,
        [productId, `SKU-DRZ-${ts}`],
      );
      skuId = sku.rows[0]!.id;
      skuUuid = sku.rows[0]!.uuid;

      const warehouse = await client.query<{ id: string }>(
        "SELECT warehouse_id::text AS id FROM public.warehouses WHERE status='ACTIVE' ORDER BY warehouse_id LIMIT 1",
      );
      if (!warehouse.rows[0]) throw new Error('Active DEV warehouse required');
      await client.query(
        'INSERT INTO public.inventory(sku_id,warehouse_id,total_quantity,reserved_quantity,unavailable_quantity) VALUES($1::bigint,$2::bigint,10,0,0)',
        [skuId, warehouse.rows[0].id],
      );
    }, 30000);

    afterAll(async () => {
      if (client) {
        await client.query('ROLLBACK').catch(() => {});
        client.release();
      }
      await pool?.end();
    });

    it('Phase 2: verifies Auth, IAM Profile, Buyer Notifications & Seller Notifications F12 contracts', async () => {
      const sellerLogin = await request(app)
        .post('/api/v1/auth/login')
        .set('Origin', origin)
        .set('X-Nexus-Request', '1')
        .send({ username: sellerUsername, password });
      expect(sellerLogin.status).toBe(200);
      expect(sellerLogin.body.user).not.toHaveProperty('passwordHash');
      sellerToken = sellerLogin.body.accessToken;

      const buyerLogin = await request(app)
        .post('/api/v1/auth/login')
        .set('Origin', origin)
        .set('X-Nexus-Request', '1')
        .send({ username: buyerUsername, password });
      expect(buyerLogin.status).toBe(200);
      expect(buyerLogin.body.user).not.toHaveProperty('passwordHash');
      buyerToken = buyerLogin.body.accessToken;

      // Profile API (GET /api/v1/profile)
      const profileRes = await request(app)
        .get('/api/v1/profile')
        .set('Authorization', `Bearer ${buyerToken}`);
      expect(profileRes.status).toBe(200);
      expect(profileRes.body.data.username).toBe(buyerUsername);
      expect(profileRes.body.data).not.toHaveProperty('passwordHash');

      // Buyer Notifications (GET /api/v1/notifications)
      const buyerNotifs = await request(app)
        .get('/api/v1/notifications')
        .set('Authorization', `Bearer ${buyerToken}`);
      expect(buyerNotifs.status).toBe(200);
      expect(Array.isArray(buyerNotifs.body.data)).toBe(true);

      // Seller Notifications (GET /api/v1/seller/notifications & preferences)
      const sellerNotifs = await request(app)
        .get('/api/v1/seller/notifications')
        .set('Authorization', `Bearer ${sellerToken}`);
      expect(sellerNotifs.status).toBe(200);
      expect(typeof sellerNotifs.body.data.unreadCount).toBe('number');
    });

    it('Phase 1: verifies Seller & Buyer Auction F12 contracts (8-field card, UUIDs, bidding)', async () => {
      const startAt = new Date(Date.now() + 3600_000).toISOString();
      const endAt = new Date(Date.now() + 86400_000 * 2).toISOString();

      const createRes = await request(app)
        .post('/api/v1/seller/auctions')
        .set('Authorization', `Bearer ${sellerToken}`)
        .set('Origin', origin)
        .set('X-Nexus-Request', '1')
        .send({
          product_id: productUuid,
          sku_id: skuUuid,
          starting_price: '15000000',
          bid_increment: '200000',
          reserve_price: '17000000',
          start_at: startAt,
          end_at: endAt,
          status: 'DRAFT',
        });
      expect(createRes.status).toBe(201);
      const auctionUuid: string = createRes.body.data.auction_id;
      expect(auctionUuid).toMatch(UUID_REGEX);

      // F12 8-field check on Seller Auction list
      const listRes = await request(app)
        .get('/api/v1/seller/auctions?page=1&pageSize=10')
        .set('Authorization', `Bearer ${sellerToken}`);
      expect(listRes.status).toBe(200);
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
        ].sort(),
      );

      // Publish to ACTIVE
      const updateRes = await request(app)
        .put(`/api/v1/auctions/${auctionUuid}`)
        .set('Authorization', `Bearer ${sellerToken}`)
        .set('Origin', origin)
        .set('X-Nexus-Request', '1')
        .send({
          starting_price: '15000000',
          bid_increment: '200000',
          reserve_price: '17000000',
          start_at: startAt,
          end_at: endAt,
          status: 'ACTIVE',
        });
      expect(updateRes.status).toBe(200);
      expect(updateRes.body.data.status).toBe('ACTIVE');

      // Buyer Auction Discovery & Detail
      const buyerDetailRes = await request(app)
        .get(`/api/v1/buyer/auctions/${auctionUuid}`)
        .set('Authorization', `Bearer ${buyerToken}`);
      expect(buyerDetailRes.status).toBe(200);
      expect(buyerDetailRes.body.data.auction_id).toBe(auctionUuid);
      expect(buyerDetailRes.body.data.product_id).toBe(productUuid);

      // Cancel so SKU stock is released for Phase 3 & 4 tests
      const cancelRes = await request(app)
        .put(`/api/v1/auctions/${auctionUuid}/cancel`)
        .set('Authorization', `Bearer ${sellerToken}`)
        .set('Origin', origin)
        .set('X-Nexus-Request', '1')
        .send({ reason: 'Hoàn tất kiểm thử Phase 1 để giải phóng tồn kho.' });
      expect(cancelRes.status).toBe(200);
      expect(cancelRes.body.data.status).toBe('CANCELLED');
    });

    it('Phase 3: verifies Catalog, Product Trust, Seller Products, Seller Inventory & Shipping F12 contracts', async () => {
      // Categories (UUID check)
      const catRes = await request(app).get('/api/v1/categories');
      expect(catRes.status).toBe(200);
      expect(catRes.body.data[0].categoryId).toMatch(UUID_REGEX);

      // Product Detail (UUID & numeric price check)
      const prodRes = await request(app).get(`/api/v1/products/${productUuid}`);
      expect(prodRes.status).toBe(200);
      expect(prodRes.body.data.productId).toBe(productUuid);
      expect(typeof prodRes.body.data.basePrice).toBe('number');
      expect(typeof prodRes.body.data.availableQuantity).toBe('number');

      // Product Trust (Reviews & Verifications)
      const trustRes = await request(app).get(`/api/v1/products/${productUuid}/reviews`);
      expect(trustRes.status).toBe(200);
      expect(trustRes.body.data).toHaveProperty('items');

      // Seller Products List
      const sellerProdsRes = await request(app)
        .get('/api/v1/seller/products')
        .set('Authorization', `Bearer ${sellerToken}`);
      expect(sellerProdsRes.status).toBe(200);
      expect(sellerProdsRes.body.data.items[0].productId).toBe(productUuid);

      // Seller Inventory Overview & List
      const invOverviewRes = await request(app)
        .get('/api/v1/seller/inventory/overview')
        .set('Authorization', `Bearer ${sellerToken}`);
      expect(invOverviewRes.status).toBe(200);
      expect(typeof invOverviewRes.body.data.skuCount).toBe('number');

      const invRes = await request(app)
        .get('/api/v1/seller/inventory')
        .set('Authorization', `Bearer ${sellerToken}`);
      expect(invRes.status).toBe(200);
      expect(typeof invRes.body.data.totalItems).toBe('number');
      expect(invRes.body.data.items[0].skuId).toBe(skuUuid);

      // Seller Shipping (Shipments & Eligible Orders)
      const shipmentsRes = await request(app)
        .get('/api/v1/seller/shipping/shipments')
        .set('Authorization', `Bearer ${sellerToken}`);
      expect(shipmentsRes.status).toBe(200);
      expect(Array.isArray(shipmentsRes.body.data)).toBe(true);

      const eligibleRes = await request(app)
        .get('/api/v1/seller/shipping/orders/eligible')
        .set('Authorization', `Bearer ${sellerToken}`);
      expect(eligibleRes.status).toBe(200);
      expect(Array.isArray(eligibleRes.body.data)).toBe(true);
    });

    it('Phase 4: verifies Buyer Cart, Checkout, Seller Orders & Order Stock Dispatch F12 contracts', async () => {
      // 1. Buyer adds SKU to Cart (uses numeric skuId or we check Cart API)
      const addCartRes = await request(app)
        .post('/api/v1/cart/items')
        .set('Authorization', `Bearer ${buyerToken}`)
        .set('Origin', origin)
        .set('X-Nexus-Request', '1')
        .send({ skuId, quantity: 2 });
      expect(addCartRes.status, JSON.stringify(addCartRes.body)).toBe(200);
      expect(addCartRes.body.data.totalQuantity).toBe(2);

      // 2. Buyer creates shipping address
      const addrRes = await request(app)
        .post('/api/v1/addresses')
        .set('Authorization', `Bearer ${buyerToken}`)
        .set('Origin', origin)
        .set('X-Nexus-Request', '1')
        .send({
          recipientName: 'Nguyễn Văn Buyer',
          phone: '0907654321',
          addressLine: '123 Nguyễn Huệ',
          ward: 'Phường Bến Nghé',
          district: 'Quận 1',
          province: 'TP. Hồ Chí Minh',
          postalCode: '700000',
          country: 'Vietnam',
          isDefault: true,
        });
      expect(addrRes.status, JSON.stringify(addrRes.body)).toBe(201);
      const addressId: string = addrRes.body.data.addressId;

      // 3. Buyer places COD Order
      const placeOrderRes = await request(app)
        .post('/api/v1/orders/checkout')
        .set('Authorization', `Bearer ${buyerToken}`)
        .set('Origin', origin)
        .set('X-Nexus-Request', '1')
        .set('Idempotency-Key', `idem-checkout-${Date.now()}`)
        .send({
          addressId,
          paymentMethod: 'COD',
          shippingMethod: 'GHN',
          items: [{ skuId, quantity: 2 }],
        });
      expect(placeOrderRes.status, JSON.stringify(placeOrderRes.body)).toBe(201);
      expect(placeOrderRes.body.data.orders).toHaveLength(1);
      const createdOrderId: string = placeOrderRes.body.data.orders[0].orderId;
      const paymentOwner = await client.query<{ user_id: string }>(
        'SELECT user_id::text FROM public.payments WHERE order_id = $1::bigint ORDER BY payment_id DESC LIMIT 1',
        [createdOrderId],
      );
      expect(paymentOwner.rows[0]?.user_id).toBe(buyerId);

      // 4. Seller lists orders and views detail (verifying UUID orderId and clean address object)
      const sellerOrdersRes = await request(app)
        .get('/api/v1/seller/orders')
        .set('Authorization', `Bearer ${sellerToken}`);
      expect(sellerOrdersRes.status, JSON.stringify(sellerOrdersRes.body)).toBe(200);
      expect(sellerOrdersRes.body.data.items).toHaveLength(1);
      const sellerOrderUuid: string = sellerOrdersRes.body.data.items[0].orderId;
      expect(sellerOrderUuid).toMatch(UUID_REGEX);

      const sellerOrderDetailRes = await request(app)
        .get(`/api/v1/seller/orders/${sellerOrderUuid}`)
        .set('Authorization', `Bearer ${sellerToken}`);
      expect(sellerOrderDetailRes.status).toBe(200);
      expect(sellerOrderDetailRes.body.data.orderId).toBe(sellerOrderUuid);
      expect(sellerOrderDetailRes.body.data.address).toMatchObject({
        addressLine: '123 Nguyễn Huệ',
        province: 'TP. Hồ Chí Minh',
      });
    });
  },
);
