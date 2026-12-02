import { Router } from 'express';
import { rateLimit } from 'express-rate-limit';
import { ProductTrustController } from './product-trust-controller.js';
import type { AuthService } from '../user/services/auth.service.js';
import type { ProductTrustService } from './product-trust-service.js';

export function productTrustRouter(auth: AuthService, service: ProductTrustService): Router {
  const router = Router();
  const controller = new ProductTrustController(auth, service);
  const readLimit = rateLimit({ windowMs: 60_000, limit: 120, standardHeaders: 'draft-8', legacyHeaders: false });
  const writeLimit = rateLimit({ windowMs: 60_000, limit: 20, standardHeaders: 'draft-8', legacyHeaders: false });
  router.get('/products/:productId/reviews', readLimit, controller.listReviews);
  router.post('/products/:productId/reviews', writeLimit, controller.createReview);
  router.get('/products/:productId/verifications', readLimit, controller.listVerifications);
  router.post('/support/products/:productId/verifications', writeLimit, controller.createVerification);
  router.put('/support/products/:productId/verifications/:verificationId', writeLimit, controller.updateVerification);
  return router;
}
