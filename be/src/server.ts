import { AdminCatalogService } from './modules/catalog/admin-catalog-service.js';
import { PgAdminCatalogRepository } from './modules/catalog/admin-catalog-repository.js';
import { DrizzleAdminCatalogRepository } from './modules/catalog/drizzle-admin-catalog-repository.js';
import { AuctionCheckoutService } from './modules/checkout/auction-checkout-service.js';
import { AuctionCheckoutRepository } from './modules/checkout/auction-checkout-repository.js';
import { DrizzleAuctionCheckoutRepository } from './modules/checkout/drizzle-auction-checkout-repository.js';
import { OrderStockService } from './modules/checkout/order-stock-service.js';
import { OrderStockRepository } from './modules/checkout/order-stock-repository.js';
import { DrizzleOrderStockRepository } from './modules/checkout/drizzle-order-stock-repository.js';
import { SellerInventoryService } from './modules/fulfillment/seller-inventory-service.js';
import { PgSellerInventoryStore } from './modules/fulfillment/seller-inventory-repository.js';
import { DrizzleSellerInventoryStore } from './modules/fulfillment/drizzle-seller-inventory-repository.js';
import { SellerNotificationService } from './modules/notification/seller-notification-service.js';
import { PgSellerNotificationStore } from './modules/notification/seller-notification-repository.js';
import { DrizzleSellerNotificationStore } from './modules/notification/drizzle-seller-notification-repository.js';
import { SellerNotificationEventRepository } from './modules/notification/seller-notification-event-repository.js';
import { DrizzleSellerNotificationEventRepository } from './modules/notification/drizzle-seller-notification-event-repository.js';
import { SellerNotificationWorker } from './modules/notification/seller-notification-worker.js';
import 'dotenv/config';
import { readEnv } from './config/env.js';
import { createPool } from './db/pool.js';
import { SqlAuthStore } from './modules/user/repositories/auth.repository.js';
import { DrizzleAuthStore } from './modules/user/repositories/drizzle-auth.repository.js';
import { AuthService } from './modules/user/services/auth.service.js';
import { AccessTokens } from './shared/tokens.js';
import { createApp, logger } from './app.js';
import { PgRegistrationStore } from './modules/user/repositories/registration.repository.js';
import { DrizzleRegistrationStore } from './modules/user/repositories/drizzle-registration.repository.js';
import { RegistrationService } from './modules/user/services/registration.service.js';
import { SmtpVerificationMailer } from './shared/verification-mailer.js';
import { PgPasswordResetStore } from './modules/user/repositories/password-reset.repository.js';
import { DrizzlePasswordResetStore } from './modules/user/repositories/drizzle-password-reset.repository.js';
import { PasswordResetService } from './modules/user/services/password-reset.service.js';
import { CatalogRepository } from './modules/catalog/catalog-repository.js';
import { DrizzleCatalogRepository } from './modules/catalog/drizzle-catalog-repository.js';
import { CatalogService } from './modules/catalog/catalog-service.js';
import { CheckoutRepository } from './modules/checkout/checkout-repository.js';
import { DrizzleCheckoutRepository } from './modules/checkout/drizzle-checkout-repository.js';
import { CheckoutService } from './modules/checkout/checkout-service.js';
import { OrderComplaintRepository } from './modules/reputation/order-complaint-repository.js';
import { OrderComplaintService } from './modules/reputation/order-complaint-service.js';
import { ProfileService } from './modules/iam/profile-service.js';
import { PgProfileStore } from './modules/iam/profile-repository.js';
import { DrizzleProfileStore } from './modules/iam/drizzle-profile-repository.js';
import { CartService } from './modules/commerce/cart-service.js';
import { OrderReceiptRepository } from './modules/commerce/order-receipt-repository.js';
import { OrderReceiptService } from './modules/commerce/order-receipt-service.js';
import { AdminOrderRepository } from './modules/admin/admin-order-repository.js';
import { AdminOrderService } from './modules/admin/admin-order-service.js';
import { SellerOrderService } from './modules/commerce/seller-order-service.js';
import { PgSellerOrderStore } from './modules/commerce/seller-order-repository.js';
import { DrizzleSellerOrderStore } from './modules/commerce/drizzle-seller-order-repository.js';
import { PgCartStore } from './modules/commerce/cart-repository.js';
import { DrizzleCartStore } from './modules/commerce/drizzle-cart-repository.js';
import { SellerProductService } from './modules/catalog/seller-product-service.js';
import { PgSellerProductStore } from './modules/catalog/seller-product-repository.js';
import { DrizzleSellerProductStore } from './modules/catalog/drizzle-seller-product-repository.js';
import { ProductImageRepository } from './modules/catalog/product-image-repository.js';
import { ProductImageService } from './modules/catalog/product-image-service.js';
import { CloudinaryImageStorage } from './adapters/storage/cloudinary-image-storage.js';
import { PgSellerAuctionRepository } from './modules/auction/seller-auction-repository.js';
import { DrizzleSellerAuctionRepository } from './modules/auction/drizzle-seller-auction-repository.js';
import { SellerAuctionService } from './modules/auction/seller-auction-service.js';
import { PgBuyerAuctionRepository } from './modules/auction/buyer-auction-repository.js';
import { DrizzleBuyerAuctionRepository } from './modules/auction/drizzle-buyer-auction-repository.js';
import { BuyerAuctionService } from './modules/auction/buyer-auction-service.js';
import { BuyerAuctionWebSocketServer } from './modules/auction/buyer-auction-websocket.js';
import { ProductTrustRepository } from './modules/catalog/product-trust-repository.js';
import { DrizzleProductTrustRepository } from './modules/catalog/drizzle-product-trust-repository.js';
import { ProductTrustService } from './modules/catalog/product-trust-service.js';
import { PgNotificationStore } from './modules/notifications/notification-repository.js';
import { DrizzleNotificationStore } from './modules/notifications/drizzle-notification-repository.js';
import { NotificationService } from './modules/notifications/notification-service.js';
import { PgAdminNotificationStore } from './modules/notifications/admin-notification-repository.js';
import { ShippingRepository } from './modules/shipping/shipping-repository.js';
import { DrizzleShippingRepository } from './modules/shipping/drizzle-shipping-repository.js';
import { ShippingService } from './modules/shipping/shipping-service.js';
import { GhnClient } from './modules/shipping/ghn-client.js';
import { PgAdminRepository } from './modules/admin/admin-repository.js';
import { DrizzleAdminRepository } from './modules/admin/drizzle-admin-repository.js';
import { AdminService } from './modules/admin/admin-service.js';
import { AdminRealtimeWebSocketServer } from './modules/admin/admin-websocket.js';
import { VietQrPaymentService } from './modules/payments/vietqr-payment-service.js';
import { PgChatRepository } from './modules/chat/chat-repository.js';
import { BuyerAiService } from './modules/buyer-ai/buyer-ai-service.js';
import { GeminiClient } from './modules/buyer-ai/gemini-client.js';
import { DrizzleChatRepository } from './modules/chat/drizzle-chat-repository.js';
import { ChatService } from './modules/chat/chat-service.js';
import { ChatRealtimeWebSocketServer } from './modules/chat/chat-websocket.js';

async function start() {
  const env = readEnv(process.env);
  const pool = createPool(env);
  pool.on('error', () => logger.error({ code: 'DATABASE_POOL_ERROR' }, 'database connection failed'));
  await pool.query('SELECT 1');
  const useOrm = env.USE_ORM_REPOSITORY;
  const tokens = new AccessTokens(env.JWT_SECRET);
  const service = new AuthService(
    useOrm ? new DrizzleAuthStore(pool) : new SqlAuthStore(pool),
    tokens,
    env.AUTH_LOCKOUT_MINUTES,
  );
  const origin = new URL(env.FRONTEND_ORIGIN).origin;
  const mailer = new SmtpVerificationMailer(env);
  const registration = new RegistrationService(
    useOrm ? new DrizzleRegistrationStore(pool) : new PgRegistrationStore(pool),
    mailer,
    tokens,
  );
  const passwordReset = new PasswordResetService(
    useOrm ? new DrizzlePasswordResetStore(pool) : new PgPasswordResetStore(pool),
    mailer,
    tokens,
    () => logger.warn({ code: 'PASSWORD_RESET_EMAIL_FAILED' }, 'password reset email delivery failed'),
  );
  const catalog = new CatalogService(
    useOrm ? new DrizzleCatalogRepository(pool) : new CatalogRepository(pool),
  );
  const checkoutRepository = useOrm
    ? new DrizzleCheckoutRepository(pool)
    : new CheckoutRepository(pool);
  const ghnClient = new GhnClient(env);
  const checkout = new CheckoutService(
    checkoutRepository,
    env.PAYMENT_CALLBACK_SECRET,
    ghnClient,
    env.GHN_FROM_DISTRICT_ID,
  );
  const vietQrPayments = new VietQrPaymentService(
    pool,
    checkout,
    {
      bankId: env.VIETQR_BANK_ID,
      bankName: env.VIETQR_BANK_NAME,
      accountNumber: env.VIETQR_ACCOUNT_NO,
      accountName: env.VIETQR_ACCOUNT_NAME,
      sepayApiToken: env.SEPAY_API_TOKEN,
      sepayWebhookApiKey: env.SEPAY_WEBHOOK_API_KEY,
    },
    env.NODE_ENV,
  );
  const auctionCheckout = new AuctionCheckoutService(
    useOrm ? new DrizzleAuctionCheckoutRepository(pool) : new AuctionCheckoutRepository(pool),
    checkoutRepository,
    checkout,
  );
  const profile = new ProfileService(
    useOrm ? new DrizzleProfileStore(pool) : new PgProfileStore(pool),
  );
  const cart = new CartService(
    useOrm ? new DrizzleCartStore(pool) : new PgCartStore(pool),
  );
  const imageStorage = env.CLOUDINARY_CLOUD_NAME && env.CLOUDINARY_API_KEY && env.CLOUDINARY_API_SECRET
    ? new CloudinaryImageStorage({ cloudName: env.CLOUDINARY_CLOUD_NAME, apiKey: env.CLOUDINARY_API_KEY, apiSecret: env.CLOUDINARY_API_SECRET }) : undefined;
  const productImages = new ProductImageService(new ProductImageRepository('uploads/products'), env.NODE_ENV === 'development', imageStorage);
  const adminCatalog = new AdminCatalogService(useOrm ? new DrizzleAdminCatalogRepository(pool) : new PgAdminCatalogRepository(pool), productImages);
  const sellerProducts = new SellerProductService(
    useOrm ? new DrizzleSellerProductStore(pool) : new PgSellerProductStore(pool),
    productImages,
  );
  const sellerAuctions = new SellerAuctionService(
    useOrm ? new DrizzleSellerAuctionRepository(pool) : new PgSellerAuctionRepository(pool),
  );
  const buyerAuctions = new BuyerAuctionService(
    useOrm ? new DrizzleBuyerAuctionRepository(pool) : new PgBuyerAuctionRepository(pool),
    env.NODE_ENV === 'development',
  );
  const buyerAuctionRealtime = new BuyerAuctionWebSocketServer(
    service,
    buyerAuctions,
    origin,
    error => logger.error(
      { code: 'BUYER_AUCTION_WEBSOCKET_FAILED', error: error instanceof Error ? error.message : String(error) },
      'buyer auction WebSocket operation failed'
    ),
  );
  buyerAuctions.setNotificationPublisher(userId => buyerAuctionRealtime.refreshNotificationSubscribers(userId));
  const productTrust = new ProductTrustService(
    useOrm ? new DrizzleProductTrustRepository(pool) : new ProductTrustRepository(pool),
    checkout,
  );
  const notifications = new NotificationService(
    useOrm ? new DrizzleNotificationStore(pool) : new PgNotificationStore(pool),
    new PgAdminNotificationStore(pool),
  );
  const shipping = new ShippingService(
    useOrm ? new DrizzleShippingRepository(pool) : new ShippingRepository(pool),
    ghnClient,
    env.GHN_FROM_DISTRICT_ID,
    env.GHN_FROM_WARD_CODE,
  );
  const sellerNotifications = new SellerNotificationService(
    useOrm ? new DrizzleSellerNotificationStore(pool) : new PgSellerNotificationStore(pool),
  );
  const notificationWorker = new SellerNotificationWorker(
    useOrm ? new DrizzleSellerNotificationEventRepository(pool) : new SellerNotificationEventRepository(pool),
  );
  const sellerInventory = new SellerInventoryService(
    useOrm ? new DrizzleSellerInventoryStore(pool) : new PgSellerInventoryStore(pool),
  );
  const orderStock = new OrderStockService(
    useOrm ? new DrizzleOrderStockRepository(pool) : new OrderStockRepository(pool),
  );
  const sellerOrders = new SellerOrderService(
    useOrm ? new DrizzleSellerOrderStore(pool) : new PgSellerOrderStore(pool),
  );
  const receipts = new OrderReceiptService(new OrderReceiptRepository(pool));
  const admin = new AdminService(
    useOrm ? new DrizzleAdminRepository(pool) : new PgAdminRepository(pool),
    new AdminOrderService(new AdminOrderRepository(pool), sellerOrders),
    receipts,
    ghnClient,
  );
  const adminRealtime = new AdminRealtimeWebSocketServer(
    service,
    pool,
    origin,
    error => logger.error(
      { code: 'ADMIN_WEBSOCKET_FAILED', error: error instanceof Error ? error.message : String(error) },
      'admin WebSocket operation failed'
    ),
  );
  admin.setRealtimePublisher(adminRealtime);
  const chat = new ChatService(
    useOrm ? new DrizzleChatRepository(pool) : new PgChatRepository(pool),
    productImages,
  );
  const chatRealtime = new ChatRealtimeWebSocketServer(
    service,
    origin,
    error => logger.error(
      { code: 'CHAT_WEBSOCKET_FAILED', error: error instanceof Error ? error.message : String(error) },
      'chat WebSocket operation failed'
    ),
  );
  chat.setRealtimePublisher(chatRealtime);
  chat.setNotificationPublisher(userId => buyerAuctionRealtime.refreshNotificationSubscribers(userId));
  const app = createApp(service, {
    origin,
    secure: env.NODE_ENV === 'production',
    registration,
    passwordReset,
    catalog,
    checkout,
    profile,
    cart,
    sellerProducts,
    sellerAuctions,
    buyerAuctions,
    buyerAuctionRealtime,
    productTrust,
    notifications,
    shipping,
    sellerNotifications,
    sellerInventory,
    orderStock,
    auctionCheckout,
    sellerOrders,
    admin,
    adminCatalog,
    vietQrPayments,
    chat,
    buyerAi: new BuyerAiService(catalog, new GeminiClient(env.GEMINI_API_KEY, env.GEMINI_MODEL), buyerAuctions),
    ghnClient,
    ghnWebhookSecret: env.GHN_WEBHOOK_SECRET,
    orderComplaints: new OrderComplaintService(
      new OrderComplaintRepository(pool),
      userId => buyerAuctionRealtime.refreshNotificationSubscribers(userId),
    ),
  });
  let expiringStock = false;
  const stockTimer = setInterval(() => {
    if (expiringStock) return;
    expiringStock = true;
    void orderStock.expire().catch(() => logger.error({ code: 'STOCK_EXPIRY_FAILED' }, 'inventory expiration failed'))
      .finally(() => { expiringStock = false; });
  }, 5000);
  stockTimer.unref();
  let notifying = false;
  const notificationTimer = setInterval(() => {
    if (notifying) return;
    notifying = true;
    void notificationWorker.tick()
      .catch(() => logger.error({ code: 'SELLER_NOTIFICATION_FAILED' }, 'seller notification processing failed'))
      .finally(() => { notifying = false; });
  }, 1000);
  notificationTimer.unref();
  let settling = false;
  const settleTimer = setInterval(() => {
    if (settling) return;
    settling = true;
    void buyerAuctions.settleExpired()
      .then(() => buyerAuctionRealtime.refreshSubscribedAuctions())
      .catch((error: unknown) => logger.error(
        { code: 'AUCTION_SETTLEMENT_FAILED', error: error instanceof Error ? error.message : String(error) },
        'auction settlement batch failed'
      ))
      .finally(() => { settling = false; });
  }, 5000);
  settleTimer.unref();
  let issuingReceipts = false;
  const receiptTimer = setInterval(() => {
    if (issuingReceipts) return;
    issuingReceipts = true;
    void receipts.issueCompleted()
      .then(count => { if (count) adminRealtime.publishUpdate(['orders'], 'Biên nhận đơn hàng đã sẵn sàng.'); })
      .catch((error: unknown) => logger.error(
        { code: 'ORDER_RECEIPT_FAILED', error: error instanceof Error ? error.message : String(error) },
        'order receipt generation failed',
      ))
      .finally(() => { issuingReceipts = false; });
  }, 15000);
  receiptTimer.unref();
  const server = app.listen(env.PORT, '127.0.0.1', () => logger.info({ port: env.PORT, useOrm }, 'server listening'));
  buyerAuctionRealtime.attach(server);
  adminRealtime.attach(server);
  chatRealtime.attach(server);
  let shuttingDown = false;
  const shutdown = () => {
    if (shuttingDown) return;
    shuttingDown = true;
    clearInterval(settleTimer);
    clearInterval(receiptTimer);
    buyerAuctionRealtime.close();
    adminRealtime.close();
    chatRealtime.close();
    clearInterval(notificationTimer);
    clearInterval(stockTimer);
    server.closeIdleConnections?.();
    server.closeAllConnections?.();
    server.close(() => { void pool.end().finally(() => process.exit(0)); });
    setTimeout(() => process.exit(1), 3000).unref();
  };
  process.on('SIGTERM', shutdown);
  process.on('SIGINT', shutdown);
}
start().catch((err: unknown) => {
  logger.error({ code: 'STARTUP_FAILED', error: err instanceof Error ? err.message : String(err) }, 'Check local environment and database availability.');
  process.exitCode = 1;
});
