import { Router } from 'express';
import type { Request } from 'express';
import { z } from 'zod';
import { AppError } from '../../shared/errors.js';
import { bearer } from '../user/controllers/auth.controller.js';
import type { AuthService } from '../user/services/auth.service.js';
import type { PgAdminNotificationStore } from './admin-notification-repository.js';

const listDto = z.object({
  search: z.string().trim().max(150).default(''),
  channel: z.enum(['', 'EMAIL', 'PUSH', 'IN_APP', 'SMS']).default(''),
  status: z.enum(['', 'SENT', 'PENDING', 'FAILED']).default(''),
  page: z.coerce.number().int().min(1).max(1000000).default(1),
});
const requestDto = z.object({ requestId: z.uuid() });
const announcementDto = requestDto.extend({
  title: z.string().trim().min(1).max(255),
  content: z.string().trim().min(1).max(2000),
});
const idDto = z.uuid();
const broadcastDto = z.discriminatedUnion('audience', [
  announcementDto.extend({ audience: z.enum(['ALL', 'SELLERS']), recipientId: z.never().optional() }),
  announcementDto.extend({ audience: z.literal('USER'), recipientId: idDto }),
]);
const recipientQueryDto = z.string().trim().min(2).max(150);

export function adminNotificationRouter(auth: AuthService, store: Pick<PgAdminNotificationStore, 'list' | 'recipients' | 'detail' | 'broadcast' | 'resend'>) {
  const router = Router();
  async function actor(req: Request) {
    const { user } = await auth.authenticate(bearer(req));
    if (!user.roles.includes('ADMIN') || !user.permissions.includes('NOTIFICATION.VIEW')) {
      throw new AppError(403, 'PERMISSION_DENIED', 'Bạn chưa được cấp quyền quản lý thông báo.');
    }
    return user.id;
  }

  router.get('/', async (req, res) => {
    await actor(req);
    res.json(await store.list(listDto.parse(req.query)));
  });
  router.get('/recipients', async (req, res) => {
    await actor(req);
    res.json(await store.recipients(recipientQueryDto.parse(req.query.search)));
  });
  router.get('/:id', async (req, res) => {
    await actor(req);
    res.json(await store.detail(idDto.parse(req.params.id)));
  });
  router.post('/broadcast', async (req, res) => {
    const userId = await actor(req);
    res.status(201).json(await store.broadcast(userId, broadcastDto.parse(req.body)));
  });
  router.post('/:id/resend', async (req, res) => {
    const userId = await actor(req);
    res.json(await store.resend(userId, idDto.parse(req.params.id), requestDto.parse(req.body).requestId));
  });
  return router;
}
