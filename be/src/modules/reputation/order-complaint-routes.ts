import { raw, Router, type Request, type Response } from 'express';
import { z } from 'zod';
import { AppError } from '../../shared/errors.js';
import { bearer } from '../user/controllers/auth.controller.js';
import type { AuthService } from '../user/services/auth.service.js';
import type { OrderComplaintService } from './order-complaint-service.js';
import { readComplaintEvidence, readComplaintForm } from './order-complaint-evidence.js';
import type { ComplaintRole } from './order-complaint-repository.js';

const orderKey = z.union([z.uuid(), z.string().regex(/^\d{1,19}$/)]);
const details = z.object({
  subject: z.string().trim().min(1).max(120),
  description: z.string().trim().min(1).max(2000),
}).strict();
const pagination = z.object({ page: z.coerce.number().int().min(1).max(100000).default(1), id: z.uuid().optional() }).strict();
const filters = pagination.extend({
  status: z.enum(['OPEN', 'IN_PROGRESS', 'WAITING_SELLER', 'SELLER_RESPONDED', 'RESOLVED']).optional(),
});
const outcome = z.object({
  resolution: z.string().trim().min(1).max(2000),
  sellerAtFault: z.boolean(),
  allowReceiptConfirmation: z.boolean(),
  timeoutReason: z.string().trim().min(1).max(1000).optional(),
}).strict();
const sellerReply = z.object({ agrees: z.enum(['true', 'false']), message: z.string().trim().max(2000) })
  .refine(value => value.agrees === 'true' || value.message.length > 0);
const evidenceUpload = raw({ type: 'multipart/form-data', limit: '16mb' });
const evidenceRole = z.enum(['buyer', 'seller', 'support', 'admin']);
const violationFilters = z.object({
  month: z.string().regex(/^[1-9]\d{3}-(0[1-9]|1[0-2])$/),
  seller: z.string().trim().max(120).default(''),
  page: z.coerce.number().int().min(1).max(100000).default(1),
}).strict();

function send(res: Response, data: unknown, statusCode = 200) {
  res.status(statusCode).json({ statusCode, data, timestamp: new Date().toISOString(), traceId: res.locals.traceId });
}

export function orderComplaintRouter(auth: AuthService, service: OrderComplaintService) {
  const router = Router();
  async function actor(req: Request, role: ComplaintRole, permission: 'ORDER.LIST' | 'ORDER.VIEW' | 'REPUTATION.PENALTY.VIEW') {
    const { user } = await auth.authenticate(bearer(req));
    if (!user.roles.includes(role) || !user.permissions.includes(permission)) {
      throw new AppError(403, 'COMPLAINT_FORBIDDEN', 'Bạn không có quyền thực hiện thao tác khiếu nại này.');
    }
    return user.id;
  }

  router.get('/buyer/order-complaints', async (req, res) => {
    send(res, await service.listForBuyer(await actor(req, 'BUYER', 'ORDER.VIEW')));
  });
  router.post('/buyer/orders/:orderId/complaint', async (req, res, next) => {
    res.locals.complaintActor = await actor(req, 'BUYER', 'ORDER.VIEW');
    next();
  }, evidenceUpload, async (req, res) => {
    const id = orderKey.parse(req.params.orderId);
    const form = await readComplaintForm(req.body, req.get('content-type'));
    const input = details.parse({ subject: form.get('subject'), description: form.get('description') });
    send(res, await service.create(res.locals.complaintActor, id, input, await readComplaintEvidence(form, true)), 201);
  });
  router.get('/support/order-complaints', async (req, res) => {
    const userId = await actor(req, 'SUPPORT', 'ORDER.LIST');
    const { page, status, id } = filters.parse(req.query);
    send(res, await service.listForSupport(userId, page, status, id));
  });
  router.post('/support/order-complaints/:id/forward', async (req, res) => {
    await service.forward(await actor(req, 'SUPPORT', 'ORDER.VIEW'), z.uuid().parse(req.params.id));
    res.sendStatus(204);
  });
  router.get('/seller/order-complaints', async (req, res) => {
    const userId = await actor(req, 'SELLER', 'ORDER.LIST');
    const { page, id } = pagination.parse(req.query);
    send(res, await service.listForSeller(userId, page, id));
  });
  router.post('/seller/order-complaints/:id/respond', async (req, res, next) => {
    res.locals.complaintActor = await actor(req, 'SELLER', 'ORDER.VIEW');
    next();
  }, evidenceUpload, async (req, res) => {
    const id = z.uuid().parse(req.params.id);
    const form = await readComplaintForm(req.body, req.get('content-type'));
    const { agrees, message } = sellerReply.parse({ agrees: form.get('agrees'), message: form.get('message') ?? '' });
    const accepted = agrees === 'true';
    const images = await readComplaintEvidence(form, !accepted);
    await service.respond(res.locals.complaintActor, id, accepted, message || 'Người bán đã xác nhận có lỗi.', images);
    res.sendStatus(204);
  });
  router.post('/support/order-complaints/:id/resolve', async (req, res) => {
    const userId = await actor(req, 'SUPPORT', 'ORDER.VIEW');
    const { resolution, sellerAtFault, allowReceiptConfirmation, timeoutReason } = outcome.parse(req.body);
    await service.resolve(userId, z.uuid().parse(req.params.id), resolution, sellerAtFault, allowReceiptConfirmation, timeoutReason);
    res.sendStatus(204);
  });
  router.get('/admin/seller-violations', async (req, res) => {
    await actor(req, 'ADMIN', 'REPUTATION.PENALTY.VIEW');
    const { month, seller, page } = violationFilters.parse(req.query);
    send(res, await service.listViolations(month, seller, page));
  });
  router.get('/:role/order-complaints/evidence/:id', async (req, res) => {
    const role = evidenceRole.parse(req.params.role).toUpperCase() as ComplaintRole;
    const userId = await actor(req, role, role === 'ADMIN' ? 'REPUTATION.PENALTY.VIEW' : role === 'SUPPORT' ? 'ORDER.LIST' : 'ORDER.VIEW');
    const image = await service.evidence(userId, role, z.uuid().parse(req.params.id));
    res.set('Cache-Control', 'private, no-store').type(image.contentType).send(image.bytes);
  });
  return router;
}
