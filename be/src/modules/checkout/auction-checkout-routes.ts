import { Router, type ErrorRequestHandler } from 'express';
import { ZodError } from 'zod';
import { rateLimit } from 'express-rate-limit';
import { AuctionCheckoutController } from './auction-checkout-controller.js';
import type { AuthService } from '../user/services/auth.service.js';
import type { AuctionCheckoutService } from './auction-checkout-service.js';
export function auctionCheckoutRouter(auth: AuthService, service: AuctionCheckoutService) {
  const router = Router();
  router.use('/orders/auction', rateLimit({ windowMs: 60_000, limit: 60, standardHeaders: 'draft-8', legacyHeaders: false }));
  const controller = new AuctionCheckoutController(auth, service);
  router.get('/orders/auction/:auctionId/options', controller.options);
  router.post('/orders/auction/:auctionId', controller.create);
  const errors: ErrorRequestHandler = (error: unknown, _req, res, next) => {
    if (!(error instanceof ZodError)) return next(error);
    res.status(400).json({ statusCode: 400, code: 'VALIDATION_ERROR', message: 'Thông tin đơn đấu giá chưa hợp lệ.', data: null,
      errors: error.issues.map(i => ({ field: i.path.join('.'), message: i.message })), timestamp: new Date().toISOString(), traceId: res.locals.traceId });
  };
  router.use(errors);
  return router;
}
