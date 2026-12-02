import { Router } from 'express';
import type { AuthService } from '../user/services/auth.service.js';
import { z } from 'zod';
import type { ShippingService } from './shipping-service.js';
import { ShippingController } from './shipping-controller.js';
import type { GhnClient } from './ghn-client.js';

const provinceQueryDto = z.object({
  provinceId: z.coerce.number().int().positive(),
}).strict();

const districtQueryDto = z.object({
  districtId: z.coerce.number().int().positive(),
}).strict();

function envelope<T>(res: import('express').Response, data: T) {
  return {
    statusCode: 200,
    message: 'Success',
    data,
    timestamp: new Date().toISOString(),
    traceId: String(res.locals.traceId ?? ''),
  };
}

export function ghnMasterDataRouter(client: GhnClient): Router {
  const router = Router();
  router.get('/provinces', async (_req, res) => {
    res.json(envelope(res, await client.getProvinces()));
  });
  router.get('/districts', async (req, res) => {
    const { provinceId } = provinceQueryDto.parse(req.query);
    res.json(envelope(res, await client.getDistricts(provinceId)));
  });
  router.get('/wards', async (req, res) => {
    const { districtId } = districtQueryDto.parse(req.query);
    res.json(envelope(res, await client.getWards(districtId)));
  });
  return router;
}

export function shippingRouter(auth: AuthService, service: ShippingService): Router {
  const router = Router();
  const controller = new ShippingController(auth, service);
  router.get('/shipments', controller.list);
  router.get('/orders/eligible', controller.eligibleOrders);
  router.post('/quotes', controller.quote);
  router.post('/shipments', controller.create);
  router.get('/shipments/:shipmentId', controller.detail);
  router.patch('/shipments/:shipmentId/status', controller.updateStatus);
  router.post('/shipments/:shipmentId/sync-ghn', controller.syncGhn);
  return router;
}

export function shippingOrderStatusRouter(
  auth: AuthService,
  service: ShippingService,
  ghnWebhookSecret?: string,
): Router {
  const router = Router();
  const controller = new ShippingController(auth, service, ghnWebhookSecret);
  router.patch('/orders/:orderId/status', controller.updateOrderStatus);
  router.post('/shipments/:shipmentId/sync-ghn', controller.syncGhn);
  router.post('/ghn/webhook', controller.ghnWebhook);
  return router;
}