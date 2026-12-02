import { Router } from 'express';
import { CatalogController } from './catalog-controller.js';
import type { CatalogService } from './catalog-service.js';

export function catalogRouter(service: CatalogService): Router {
  const router = Router();
  const controller = new CatalogController(service);

  router.get('/categories', controller.listCategories);
  router.get('/categories/:categoryId', controller.getCategoryDetail);
  router.get('/products', controller.listProducts);
  router.get('/products/:productId', controller.getProductDetail);

  return router;
}
