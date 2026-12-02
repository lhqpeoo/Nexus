import { Router, raw, type ErrorRequestHandler } from 'express';
import { rateLimit } from 'express-rate-limit';
import { AppError } from '../../shared/errors.js';
import type { AuthService } from '../user/services/auth.service.js';
import { ChatController } from './chat-controller.js';
import type { ChatService } from './chat-service.js';

export function chatRouter(auth: AuthService, service: ChatService) {
  const router = Router();
  const controller = new ChatController(auth, service);

  router.use(
    rateLimit({
      windowMs: 60_000,
      limit: 180,
      standardHeaders: 'draft-8',
      legacyHeaders: false,
      handler: (_req, _res, next) =>
        next(
          new AppError(
            429,
            'RATE_LIMITED',
            'Bạn thao tác quá nhanh. Vui lòng thử lại sau giây lát.',
          ),
        ),
    }),
  );

  router.get('/conversations', controller.listConversations);
  router.post('/conversations', controller.openConversation);
  router.get('/conversations/:conversationId', controller.getConversation);
  router.get('/conversations/:conversationId/messages', controller.listMessages);
  router.post('/conversations/:conversationId/messages', controller.sendMessage);
  router.patch('/conversations/:conversationId/read', controller.markRead);
  router.get('/unread-count', controller.getUnreadCount);
  router.get('/context-preview', controller.resolveContextPreview);
  router.get('/sellers/:sellerId/faqs', controller.getPublicSellerFaqs);
  router.get('/seller-settings', controller.getSellerSettings);
  router.put('/seller-settings', controller.updateSellerSettings);

  router.get('/images/:name', controller.readImage);
  router.post(
    '/images',
    controller.authorizeUpload,
    rateLimit({
      windowMs: 60_000,
      limit: 25,
      standardHeaders: 'draft-8',
      legacyHeaders: false,
      handler: (_req, _res, next) =>
        next(
          new AppError(
            429,
            'RATE_LIMITED',
            'Bạn tải ảnh quá nhanh. Vui lòng thử lại sau.',
          ),
        ),
    }),
    raw({ type: ['image/jpeg', 'image/png', 'image/webp'], limit: '5mb' }),
    controller.uploadImage,
  );

  const uploadErrorHandler: ErrorRequestHandler = (error: unknown, _req, _res, next) => {
    if (error && typeof error === 'object' && 'type' in error && error.type === 'entity.too.large') {
      return next(new AppError(413, 'IMAGE_TOO_LARGE', 'Ảnh đính kèm tối đa 5 MB.'));
    }
    return next(error);
  };
  router.use(uploadErrorHandler);

  return router;
}

export function sellerChatSettingsRouter(auth: AuthService, service: ChatService) {
  const router = Router();
  const controller = new ChatController(auth, service);
  router.get('/settings', controller.getSellerSettings);
  router.put('/settings', controller.updateSellerSettings);
  return router;
}
