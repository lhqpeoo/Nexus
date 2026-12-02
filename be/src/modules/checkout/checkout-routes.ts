import { Router } from 'express';
import type { AuthService } from '../user/services/auth.service.js';
import type { CheckoutService } from './checkout-service.js';
import { CheckoutController } from './checkout-controller.js';

export function checkoutRouter(auth: AuthService, service: CheckoutService): Router {
  const router = Router();
  const controller = new CheckoutController(service, auth);
  router.get('/addresses', controller.listAddresses);
  router.post('/addresses', controller.createAddress);
  router.put('/addresses/:addressId', controller.updateAddress);
  router.delete('/addresses/:addressId', controller.deleteAddress);
  router.post('/shipping/calculate', controller.calculateShippingFee);
  router.post('/orders/checkout', controller.createOrder);
  router.get('/orders', controller.listOrders);
  router.get('/orders/:orderId', controller.getOrder);
  router.post('/orders/:orderId/confirm-receipt', controller.confirmReceipt);
  router.post('/orders/payment-callback/:provider', controller.paymentCallback);
  return router;
}
