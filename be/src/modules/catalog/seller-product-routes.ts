import { Router, raw, type ErrorRequestHandler } from 'express';
import { rateLimit } from 'express-rate-limit';
import { ZodError } from 'zod';
import { AppError } from '../../shared/errors.js';
import type { AuthService } from '../user/services/auth.service.js';
import type { SellerProductService } from './seller-product-service.js';
import { SellerProductController } from './seller-product-controller.js';

export function sellerProductRouter(auth: AuthService, service: SellerProductService) {
  const router = Router();
  const controller = new SellerProductController(auth,service);
  router.use(rateLimit({windowMs:60000,limit:120,standardHeaders:'draft-8',legacyHeaders:false,
    handler:(_req,_res,next)=>next(new AppError(429,'RATE_LIMITED','Quá nhiều yêu cầu. Vui lòng thử lại sau.'))}));
  router.get('/',controller.list);
  router.get('/options',controller.options);
  router.get('/images/:name',controller.readImage);
  router.get('/:productId',controller.getDetail);
  router.put('/:productId',controller.update);
  router.patch('/:productId/status',controller.updateStatus);
  router.delete('/:productId',controller.delete);
  router.post('/images', controller.authorizeUpload,
    rateLimit({ windowMs: 60000, limit: 20, standardHeaders: 'draft-8', legacyHeaders: false,
      handler: (_req, _res, next) => next(new AppError(429, 'RATE_LIMITED', 'Bạn tải ảnh quá nhanh. Vui lòng thử lại sau.')) }),
    raw({ type: ['image/jpeg', 'image/png', 'image/webp'], limit: '5mb' }), controller.uploadImage);
  router.post('/',controller.create);
  const errors: ErrorRequestHandler = (error: unknown,_req,res,next) => {
    if (error && typeof error === 'object' && 'type' in error && error.type === 'entity.too.large') {
      return next(new AppError(413, 'IMAGE_TOO_LARGE', 'Mỗi ảnh tối đa 5 MB.'));
    }
    if (!(error instanceof AppError) && !(error instanceof ZodError)) return next(error);
    const status = error instanceof AppError ? error.status : 400;
    res.status(status).json({statusCode:status,code:error instanceof AppError?error.code:'VALIDATION_ERROR',
      message:error instanceof AppError?error.message:'Thông tin sản phẩm chưa hợp lệ. Vui lòng kiểm tra lại.',data:null,
      timestamp:new Date().toISOString(),traceId:res.locals.traceId,
      ...(error instanceof ZodError?{errors:error.issues.map(issue=>({field:issue.path.join('.'),message:issue.message}))}:{})});
  };
  router.use(errors);
  return router;
}
