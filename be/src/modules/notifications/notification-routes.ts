import { Router } from 'express';
import { rateLimit } from 'express-rate-limit';
import type { AuthService } from '../user/services/auth.service.js';
import type { NotificationService } from './notification-service.js';
import { NotificationController } from './notification-controller.js';

export function notificationRouter(auth: AuthService, service: NotificationService) {
  const router = Router();
  const controller = new NotificationController(auth, service);
  router.use(rateLimit({
    windowMs: 60000,
    limit: 120,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
  }));
  router.get('/', controller.list);
  router.patch('/read-all', controller.markAllRead);
  router.patch('/:id/read', controller.markRead);
  return router;
}
