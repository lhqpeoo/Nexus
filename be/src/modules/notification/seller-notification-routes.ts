import { Router, type ErrorRequestHandler } from 'express';
import { rateLimit } from 'express-rate-limit';
import { ZodError } from 'zod';
import { AppError } from '../../shared/errors.js';
import type { AuthService } from '../user/services/auth.service.js';
import { SellerNotificationController } from './seller-notification-controller.js';
import type { SellerNotificationService } from './seller-notification-service.js';

export function sellerNotificationRouter(auth: AuthService, service: SellerNotificationService) {
  const router = Router(), controller = new SellerNotificationController(auth, service);
  router.use(rateLimit({ windowMs: 60_000, limit: 120, standardHeaders: 'draft-8', legacyHeaders: false,
    handler: (_req, _res, next) => next(new AppError(429, 'RATE_LIMITED', 'Bạn thao tác quá nhanh. Vui lòng thử lại.')) }));
  router.get('/', controller.list);
  router.get('/summary', controller.summary);
  router.get('/events', controller.events);
  router.get('/preferences', controller.settings);
  router.put('/preferences', controller.saveSettings);
  router.patch('/read-all', controller.readAll);
  router.get('/:notificationId', controller.detail);
  router.patch('/:notificationId/read', controller.read);
  const errors: ErrorRequestHandler = (error: unknown, _req, res, next) => {
    if (!(error instanceof ZodError)) return next(error);
    res.status(400).json({ statusCode: 400, code: 'VALIDATION_ERROR', message: 'Thông tin thông báo chưa hợp lệ.', data: null,
      errors: error.issues.map(i => ({ field: i.path.join('.'), message: i.message })), timestamp: new Date().toISOString(), traceId: res.locals.traceId });
  };
  router.use(errors);
  return router;
}
