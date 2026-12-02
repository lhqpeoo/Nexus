import type { AdminCatalogService } from '../modules/catalog/admin-catalog-service.js';
import { adminCatalogRouter } from '../modules/catalog/admin-catalog-routes.js';
import type { AuctionCheckoutService } from '../modules/checkout/auction-checkout-service.js';
import type { SellerOrderService } from '../modules/commerce/seller-order-service.js';
import { sellerOrderRouter } from '../modules/commerce/seller-order-routes.js';
import { auctionCheckoutRouter } from '../modules/checkout/auction-checkout-routes.js';
import type { OrderStockService } from '../modules/checkout/order-stock-service.js';
import { orderStockRouter } from '../modules/checkout/order-stock-routes.js';
import type { SellerInventoryService } from '../modules/fulfillment/seller-inventory-service.js';
import { sellerInventoryRouter } from '../modules/fulfillment/seller-inventory-routes.js';
import type { SellerNotificationService } from '../modules/notification/seller-notification-service.js';
import { sellerNotificationRouter } from '../modules/notification/seller-notification-routes.js';
import { AdminController } from '../modules/admin/admin-controller.js';
import { Router } from 'express';
import { authRouter } from '../modules/user/routes/auth.routes.js';
import { catalogRouter } from '../modules/catalog/catalog-routes.js';
import type { AuthService } from '../modules/user/services/auth.service.js';
import type { RegistrationService } from '../modules/user/services/registration.service.js';
import type { PasswordResetService } from '../modules/user/services/password-reset.service.js';
import type { CatalogService } from '../modules/catalog/catalog-service.js';
import type { CheckoutService } from '../modules/checkout/checkout-service.js';
import { checkoutRouter } from '../modules/checkout/checkout-routes.js';
import { orderComplaintRouter } from '../modules/reputation/order-complaint-routes.js';
import type { OrderComplaintService } from '../modules/reputation/order-complaint-service.js';
import type { ProfileService } from '../modules/iam/profile-service.js';
import { profileRouter } from '../modules/iam/profile-routes.js';
import type { CartService } from '../modules/commerce/cart-service.js';
import { cartRouter } from '../modules/commerce/cart-routes.js';
import type { SellerProductService } from '../modules/catalog/seller-product-service.js';
import { sellerProductRouter } from '../modules/catalog/seller-product-routes.js';
import type { SellerAuctionService } from '../modules/auction/seller-auction-service.js';
import { sellerAuctionRouter } from '../modules/auction/seller-auction-routes.js';
import type { BuyerAuctionService } from '../modules/auction/buyer-auction-service.js';
import { buyerAuctionRouter } from '../modules/auction/buyer-auction-routes.js';
import type { BuyerAuctionRealtimePublisher } from '../modules/auction/buyer-auction-websocket.js';
import type { ProductTrustService } from '../modules/catalog/product-trust-service.js';
import { productTrustRouter } from '../modules/catalog/product-trust-routes.js';
import type { NotificationService } from '../modules/notifications/notification-service.js';
import { notificationRouter } from '../modules/notifications/notification-routes.js';
import { adminNotificationRouter } from '../modules/notifications/admin-notification-routes.js';
import type { ShippingService } from '../modules/shipping/shipping-service.js';
import { shippingOrderStatusRouter, shippingRouter } from '../modules/shipping/shipping-routes.js';
import type { GhnClient } from '../modules/shipping/ghn-client.js';
import { ghnMasterDataRouter } from '../modules/shipping/shipping-routes.js';
import type { AdminService } from '../modules/admin/admin-service.js';
import { adminRouter } from '../modules/admin/admin-routes.js';
import type { VietQrPaymentService } from '../modules/payments/vietqr-payment-service.js';
import { vietQrPaymentRouter } from '../modules/payments/vietqr-payment-routes.js';
import type { ChatService } from '../modules/chat/chat-service.js';
import { chatRouter, sellerChatSettingsRouter } from '../modules/chat/chat-routes.js';
import { buyerAiRouter } from '../modules/buyer-ai/buyer-ai-routes.js';
import type { BuyerAiService } from '../modules/buyer-ai/buyer-ai-service.js';

export function apiRouter(
  auth: AuthService,
  secure: boolean,
  registration?: RegistrationService,
  passwordReset?: PasswordResetService,
  catalog?: CatalogService,
  checkout?: CheckoutService,
  profile?: ProfileService,
  cart?: CartService,
  sellerProducts?: SellerProductService,
  sellerAuctions?: SellerAuctionService,
  buyerAuctions?: BuyerAuctionService,
  productTrust?: ProductTrustService,
  buyerAuctionRealtime?: BuyerAuctionRealtimePublisher,
  notifications?: NotificationService,
  shipping?: ShippingService,
  sellerNotifications?: SellerNotificationService,
  sellerInventory?: SellerInventoryService,
  orderStock?: OrderStockService,
  auctionCheckout?: AuctionCheckoutService,
  sellerOrders?: SellerOrderService,
  admin?: AdminService,
  adminCatalog?: AdminCatalogService,
  vietQrPayments?: VietQrPaymentService,
  chat?: ChatService,
  buyerAi?: BuyerAiService,
  ghnClient?: GhnClient,
  orderComplaints?: OrderComplaintService,
  ghnWebhookSecret?: string,
) {
  const router = Router();
  if (buyerAi) router.use('/buyer/ai', buyerAiRouter(auth, buyerAi));
  if (adminCatalog) router.use('/admin/catalog',adminCatalogRouter(auth,adminCatalog));

  router.get('/health', (_req, res) => res.json({ status: 'ok' }));
  if (sellerOrders) router.use('/seller/orders',sellerOrderRouter(auth,sellerOrders,orderStock));

  router.use('/auth', authRouter(auth, secure, registration, passwordReset));

  if (profile) {
    router.use('/profile', profileRouter(auth, profile, secure));
  }

  if (catalog) {
    const catalogRoutes = catalogRouter(catalog);
    router.use('/catalog', catalogRoutes);
    router.use(catalogRoutes);
  }
  if (sellerNotifications) router.use('/seller/notifications', sellerNotificationRouter(auth, sellerNotifications));
  if (auctionCheckout) router.use(auctionCheckoutRouter(auth, auctionCheckout));
  if (orderStock) router.use(orderStockRouter(auth, orderStock));
  if (sellerInventory) router.use('/seller/inventory', sellerInventoryRouter(auth, sellerInventory));

  if (cart) {
    router.use('/cart', cartRouter(auth, cart));
  }

  if (sellerProducts) {
    router.use(
      '/seller/products',
      sellerProductRouter(auth, sellerProducts)
    );
  }

  if (sellerAuctions) {
    router.use(sellerAuctionRouter(auth, sellerAuctions));
  }

  if (buyerAuctions) {
    router.use(
      buyerAuctionRouter(auth, buyerAuctions, buyerAuctionRealtime)
    );
  }

  if (productTrust) {
    router.use(productTrustRouter(auth, productTrust));
  }

  if (notifications) {
    router.use('/notifications', notificationRouter(auth, notifications));
  }

  if (shipping) {
    router.use('/seller/shipping', shippingRouter(auth, shipping));
    router.use('/shipping', shippingOrderStatusRouter(auth, shipping, ghnWebhookSecret));
  }
  if (ghnClient) {
    router.use('/shipping/ghn', ghnMasterDataRouter(ghnClient));
  }

  if (checkout) {
    router.use(checkoutRouter(auth, checkout));
  }
  if (orderComplaints) router.use(orderComplaintRouter(auth, orderComplaints));
  if (vietQrPayments) {
    router.use('/payments', vietQrPaymentRouter(auth, vietQrPayments));
  }

  if (admin) {
    if (notifications?.admin) router.use('/admin/notifications', adminNotificationRouter(auth, notifications.admin));
    router.use('/admin', adminRouter(auth, admin, shipping, buyerAuctions));
    router.get('/receipts/:receiptId', new AdminController(auth,admin).receiptDocument);
  }

  if (chat) {
    router.use('/chat', chatRouter(auth, chat));
    router.use('/seller/chat', sellerChatSettingsRouter(auth, chat));
  }

  return router;
}
