import { Router } from 'express';
import { rateLimit } from 'express-rate-limit';
import type { AuthService } from '../user/services/auth.service.js';
import type { VietQrPaymentService } from './vietqr-payment-service.js';
import { VietQrPaymentController } from './vietqr-payment-controller.js';

export function vietQrPaymentRouter(auth: AuthService, service: VietQrPaymentService): Router {
  const router = Router();
  const controller = new VietQrPaymentController(auth, service);
  router.use(rateLimit({
    windowMs: 60_000,
    limit: 60,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
  }));
  router.post('/create-qr', controller.createQr);
  router.get('/check-status/:orderId', controller.checkStatus);
  router.post('/mock-success', controller.mockSuccess);
  router.post('/webhook', controller.webhook);
  router.post('/vietqr/webhook', controller.sepayWebhook);
  router.get('/vietqr/:orderId/stream', controller.stream);
  return router;
}
