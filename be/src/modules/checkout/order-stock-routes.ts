import { Router, type ErrorRequestHandler } from 'express';
import { rateLimit } from 'express-rate-limit';
import { ZodError } from 'zod';
import { OrderStockController } from './order-stock-controller.js';
import type { AuthService } from '../user/services/auth.service.js';
import type { OrderStockService } from './order-stock-service.js';
export function orderStockRouter(auth: AuthService, service: OrderStockService) {
  const router = Router();
  const controller = new OrderStockController(auth, service);
  router.use('/seller/inventory/orders', rateLimit({ windowMs: 60_000, limit: 60, standardHeaders: 'draft-8', legacyHeaders: false }));
  router.get('/seller/inventory/orders', controller.queue);
  router.post('/seller/inventory/orders/:orderId/dispatch', controller.dispatch);
  router.post('/orders/:orderId/cancel', controller.cancel);
  const errors: ErrorRequestHandler = (error: unknown, _req, res, next) => {
    if (!(error instanceof ZodError)) return next(error);
    res.status(400).json({ statusCode: 400, message: 'Thông tin xuất/hủy đơn chưa hợp lệ.', code: 'VALIDATION_ERROR', data: null,
      errors: error.issues.map(i => ({ field: i.path.join('.'), message: i.message })), timestamp: new Date().toISOString(), traceId: res.locals.traceId });
  };
  router.use(errors);
  return router;
}
