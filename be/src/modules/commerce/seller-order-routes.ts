import { Router, type ErrorRequestHandler } from 'express';
import { rateLimit } from 'express-rate-limit';
import { ZodError } from 'zod';
import type { AuthService } from '../user/services/auth.service.js';
import type { OrderStockService } from '../checkout/order-stock-service.js';
import type { SellerOrderService } from './seller-order-service.js';
import { SellerOrderController } from './seller-order-controller.js';
export function sellerOrderRouter(auth: AuthService,service: SellerOrderService,stock?: OrderStockService) {
  const router=Router(), controller=new SellerOrderController(auth,service,stock);
  router.use(rateLimit({windowMs:60000,limit:120,standardHeaders:'draft-8',legacyHeaders:false}));
  router.get('/',controller.list);
  router.get('/:orderId',controller.detail);
  router.post('/:orderId/cancel',controller.cancel);
  router.post('/:orderId/dispatch',controller.dispatch);
  const errors: ErrorRequestHandler = (error: unknown,_req,res,next) => {
    if (!(error instanceof ZodError)) return next(error);
    res.status(400).json({statusCode:400,code:'VALIDATION_ERROR',message:'Thông tin đơn hàng chưa hợp lệ.',data:null,
      errors:error.issues.map(issue=>({field:issue.path.join('.'),message:issue.message})),timestamp:new Date().toISOString(),traceId:res.locals.traceId});
  };
  router.use(errors); return router;
}
