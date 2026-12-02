import { raw, Router, type ErrorRequestHandler } from 'express';
import { rateLimit } from 'express-rate-limit';
import { ZodError } from 'zod';
import { AppError } from '../../shared/errors.js';
import type { AuthService } from '../user/services/auth.service.js';
import { ProfileController } from './profile-controller.js';
import type { ProfileService } from './profile-service.js';

export function profileRouter(auth: AuthService, service: ProfileService, secure: boolean) {
  const router = Router();
  const controller = new ProfileController(auth, service, secure);
  router.get('/ratings/images/:imageId', rateLimit({ windowMs: 15*60000, limit: 180, standardHeaders: 'draft-8', legacyHeaders: false,
    handler: (_req,_res,next) => next(new AppError(429,'RATE_LIMITED','Quá nhiều yêu cầu. Vui lòng thử lại sau.')) }), controller.ratingImage);
  router.use(rateLimit({ windowMs: 15*60000, limit: 60, standardHeaders: 'draft-8', legacyHeaders: false,
    handler: (_req,_res,next) => next(new AppError(429,'RATE_LIMITED','Quá nhiều yêu cầu. Vui lòng thử lại sau.')) }));
  router.get('/', controller.get);
  router.patch('/', controller.update);
  router.get('/reputation', controller.reputation);
  router.post('/ratings', controller.authenticateRating, raw({ type: 'multipart/form-data', limit: '16mb' }), controller.submitRating);
  router.post('/change-password', rateLimit({ windowMs: 15*60000, limit: 10, standardHeaders: 'draft-8', legacyHeaders: false,
    handler: (_req,_res,next) => next(new AppError(429,'RATE_LIMITED','Quá nhiều lần đổi mật khẩu. Vui lòng thử lại sau.')) }), controller.changePassword);
  const errors: ErrorRequestHandler = (error: unknown,_req,res,next) => {
    if (!(error instanceof AppError) && !(error instanceof ZodError)) return next(error);
    const status = error instanceof AppError ? error.status : 400;
    res.status(status).json({statusCode: status, code: error instanceof AppError ? error.code : 'VALIDATION_ERROR',
      message: error instanceof AppError ? error.message : 'Thông tin chưa hợp lệ. Vui lòng kiểm tra lại.', data: null,
      timestamp: new Date().toISOString(), traceId: res.locals.traceId,
      ...(error instanceof ZodError ? {errors:error.issues.map(issue=>({field:issue.path.join('.'),message:issue.message}))} : {})});
  };
  router.use(errors);
  return router;
}
