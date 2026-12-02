import { Router, type ErrorRequestHandler } from 'express';
import { rateLimit } from 'express-rate-limit';
import { ZodError } from 'zod';
import { AppError } from '../../shared/errors.js';
import type { AuthService } from '../user/services/auth.service.js';
import { SellerInventoryController } from './seller-inventory-controller.js';
import type { SellerInventoryService } from './seller-inventory-service.js';
export function sellerInventoryRouter(auth: AuthService, service: SellerInventoryService) {
  const router = Router(), controller = new SellerInventoryController(auth, service);
  router.use(rateLimit({ windowMs: 60_000, limit: 120, standardHeaders: 'draft-8', legacyHeaders: false,
    handler: (_req, _res, next) => next(new AppError(429, 'RATE_LIMITED', 'Bạn thao tác quá nhanh. Vui lòng thử lại sau.')) }));
  router.get('/', controller.list);
  router.get('/options', controller.options);
  router.get('/overview', controller.overview);
  router.get('/:inventoryId', controller.detail);
  router.get('/:inventoryId/movements', controller.movements);
  router.post('/:inventoryId/adjustments', controller.adjust);
  const errors: ErrorRequestHandler = (error: unknown, _req, res, next) => {
    if (!(error instanceof ZodError)) return next(error);
    res.status(400).json({ statusCode: 400, code: 'VALIDATION_ERROR', message: 'Thông tin kho chưa hợp lệ.', data: null,
      errors: error.issues.map(i => ({ field: i.path.join('.'), message: i.message })), timestamp: new Date().toISOString(), traceId: res.locals.traceId });
  };
  router.use(errors);
  return router;
}
