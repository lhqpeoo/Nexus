import { Router } from 'express';
import { rateLimit } from 'express-rate-limit';
import type { AuthService } from '../user/services/auth.service.js';
import type { CartService } from './cart-service.js';
import { CartController } from './cart-controller.js';

export function cartRouter(auth: AuthService, cart: CartService) {
  const router = Router();
  const controller = new CartController(auth,cart);
  router.use(rateLimit({ windowMs:60000,limit:120,standardHeaders:'draft-8',legacyHeaders:false,
    handler:(_req,res)=>res.status(429).json({code:'RATE_LIMITED',message:'Quá nhiều yêu cầu giỏ hàng. Vui lòng thử lại sau.',traceId:res.locals.traceId}) }));
  router.get('/',controller.get);
  router.post('/items',controller.add);
  router.put('/items/:itemId',controller.update);
  router.patch('/items/:itemId',controller.update);
  router.delete('/items/:itemId',controller.remove);
  router.post('/validate',controller.validate);
  return router;
}
