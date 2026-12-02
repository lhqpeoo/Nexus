import type { AdminCatalogService } from './modules/catalog/admin-catalog-service.js';
import type { AuctionCheckoutService } from './modules/checkout/auction-checkout-service.js';
import type { SellerOrderService } from './modules/commerce/seller-order-service.js';
import type { OrderStockService } from './modules/checkout/order-stock-service.js';
import type { SellerInventoryService } from './modules/fulfillment/seller-inventory-service.js';
import type { SellerNotificationService } from './modules/notification/seller-notification-service.js';
import express, { type ErrorRequestHandler } from 'express';
import cookieParser from 'cookie-parser';
import helmet from 'helmet';
import { randomUUID } from 'node:crypto';
import { ZodError } from 'zod';
import pino from 'pino';
import { AppError, EmailNotVerifiedError } from './shared/errors.js';
import { apiRouter } from './gateway/index.js';
import type { AuthService } from './modules/user/services/auth.service.js';
import type { RegistrationService } from './modules/user/services/registration.service.js';
import type { PasswordResetService } from './modules/user/services/password-reset.service.js';
import type { CatalogService } from './modules/catalog/catalog-service.js';
import type { CheckoutService } from './modules/checkout/checkout-service.js';
import type { OrderComplaintService } from './modules/reputation/order-complaint-service.js';
import type { ProfileService } from './modules/iam/profile-service.js';
import type { CartService } from './modules/commerce/cart-service.js';
import type { SellerProductService } from './modules/catalog/seller-product-service.js';
import type { SellerAuctionService } from './modules/auction/seller-auction-service.js';
import type { BuyerAuctionService } from './modules/auction/buyer-auction-service.js';
import type { BuyerAuctionRealtimePublisher } from './modules/auction/buyer-auction-websocket.js';
import type { ProductTrustService } from './modules/catalog/product-trust-service.js';
import type { NotificationService } from './modules/notifications/notification-service.js';
import type { ShippingService } from './modules/shipping/shipping-service.js';
import type { GhnClient } from './modules/shipping/ghn-client.js';
import type { AdminService } from './modules/admin/admin-service.js';
import type { VietQrPaymentService } from './modules/payments/vietqr-payment-service.js';
import type { ChatService } from './modules/chat/chat-service.js';
import type { BuyerAiService } from './modules/buyer-ai/buyer-ai-service.js';

export const logger = pino({
  base: { service: 'nexus-user' },
  timestamp: pino.stdTimeFunctions.isoTime,
});

export function createApp(
  auth: AuthService,
  options: {
    origin: string;
    secure: boolean;
    registration?: RegistrationService;
    passwordReset?: PasswordResetService;
    catalog?: CatalogService;
    checkout?: CheckoutService;
    orderComplaints?: OrderComplaintService;
    profile?: ProfileService;
    cart?: CartService;
    sellerProducts?: SellerProductService;
    sellerAuctions?: SellerAuctionService;
    buyerAuctions?: BuyerAuctionService;
    buyerAuctionRealtime?: BuyerAuctionRealtimePublisher;
    productTrust?: ProductTrustService;
    notifications?: NotificationService;
    shipping?: ShippingService;
    sellerNotifications?: SellerNotificationService;
    sellerInventory?: SellerInventoryService;
    orderStock?: OrderStockService;
    auctionCheckout?: AuctionCheckoutService;
    sellerOrders?: SellerOrderService;
    admin?: AdminService;
    adminCatalog?: AdminCatalogService;
    vietQrPayments?: VietQrPaymentService;
    chat?: ChatService;
    buyerAi?: BuyerAiService;
    ghnClient?: GhnClient;
    ghnWebhookSecret?: string;
  }
) {
  const app = express();

  app.disable('x-powered-by');
  if (options.secure || process.env.RENDER) {
    app.set('trust proxy', 1);
  }

  app.use((req, res, next) => {
    res.locals.traceId = randomUUID();
    res.setHeader('X-Request-Id', res.locals.traceId);
    res.setHeader('Cache-Control', 'no-store');

    const start = performance.now();

    res.on('finish', () => {
      logger.info(
        {
          traceId: res.locals.traceId,
          method: req.method,
          status: res.statusCode,
          durationMs: Math.round(performance.now() - start),
        },
        'request'
      );
    });

    next();
  });

  app.use(helmet());

  app.use((req, _res, next) => {
    // Same-origin Vite proxy in development, same-origin reverse proxy in production.
    // No permissive CORS. Mutations require exact Origin + custom header to block CSRF.
    const isProviderCallback = req.originalUrl.startsWith(
      '/api/v1/orders/payment-callback/'
    ) || req.originalUrl.startsWith('/api/v1/payments/webhook')
      || req.originalUrl.startsWith('/api/v1/payments/vietqr/webhook')
      || req.originalUrl.startsWith('/api/v1/shipping/ghn/webhook');

    if (
      !isProviderCallback &&
      !['GET', 'HEAD', 'OPTIONS'].includes(req.method) &&
      (req.get('origin') !== options.origin ||
        req.get('x-nexus-request') !== '1')
    ) {
      return next(
        new AppError(403, 'ORIGIN_DENIED', 'Nguồn yêu cầu không được phép.')
      );
    }

    next();
  });

  app.use('/api/v1/seller/products', express.json({ limit: '64kb' }));

  app.use(
    express.json({
      limit: '16kb',
      verify: (req, _res, buffer) => {
        (req as express.Request & { rawBody?: Buffer }).rawBody = Buffer.from(
          buffer
        );
      },
    })
  );

  app.use(cookieParser());

  app.use(
    '/api/v1',
    apiRouter(
      auth,
      options.secure,
      options.registration,
      options.passwordReset,
      options.catalog,
      options.checkout,
      options.profile,
      options.cart,
      options.sellerProducts,
      options.sellerAuctions,
      options.buyerAuctions,
      options.productTrust,
      options.buyerAuctionRealtime,
      options.notifications,
      options.shipping,
      options.sellerNotifications,
      options.sellerInventory,
      options.orderStock,
      options.auctionCheckout,
      options.sellerOrders,
      options.admin,
      options.adminCatalog,
      options.vietQrPayments,
      options.chat,
      options.buyerAi,
      options.ghnClient,
      options.orderComplaints,
      options.ghnWebhookSecret,
    )
  );

  app.use((_req, _res, next) =>
    next(new AppError(404, 'NOT_FOUND', 'Không tìm thấy API.'))
  );

  const handler: ErrorRequestHandler = (
    error: unknown,
    _req,
    res,
    _next
  ) => {
    const bodyError = error as { type?: string; name?: string; issues?: unknown[] };
    const isZod =
      error instanceof ZodError ||
      bodyError?.name === 'ZodError' ||
      Array.isArray(bodyError?.issues);
    const isPayloadTooLarge = bodyError?.type === 'entity.too.large';
    const isEntityParseFailed = bodyError?.type === 'entity.parse.failed';

    let known: AppError;
    if (error instanceof AppError) {
      known = error;
    } else if (isZod || isEntityParseFailed) {
      const firstIssue = isZod && Array.isArray(bodyError?.issues) && bodyError.issues.length > 0
        ? (bodyError.issues[0] as { message?: string; path?: (string | number)[] })
        : undefined;
      const message = firstIssue?.message
        ? firstIssue.path && firstIssue.path.length > 0
          ? `${firstIssue.path.join('.')}: ${firstIssue.message}`
          : firstIssue.message
        : 'Dữ liệu gửi lên không hợp lệ.';
      known = new AppError(400, 'VALIDATION_ERROR', message);
    } else if (isPayloadTooLarge) {
      known = new AppError(
        413,
        'PAYLOAD_TOO_LARGE',
        'Yêu cầu vượt quá dung lượng cho phép.'
      );
    } else {
      known = new AppError(
        503,
        'SERVICE_UNAVAILABLE',
        'Dịch vụ tạm thời không khả dụng. Vui lòng thử lại.'
      );
    }

    if (!(error instanceof AppError) && !isZod) {
      logger.error(
        {
          err: error,
          traceId: res.locals.traceId,
          code: known.code,
          errorMessage: error instanceof Error ? error.message : String(error),
          errorStack: error instanceof Error ? error.stack : undefined,
        },
        'request failed'
      );
    }

    res.status(known.status).json({
      code: known.code,
      message: known.message,
      traceId: res.locals.traceId,
      ...(isZod && Array.isArray(bodyError?.issues) ? { details: bodyError.issues } : {}),
      ...(error instanceof EmailNotVerifiedError
        ? { verificationChallenge: error.challenge }
        : {}),
    });
  };

  app.use(handler);

  return app;
}
