import { Router } from 'express';
import { rateLimit } from 'express-rate-limit';
import { AppError } from '../../shared/errors.js';
import { bearer } from '../user/controllers/auth.controller.js';
import type { AuthService } from '../user/services/auth.service.js';
import type { BuyerAiService } from './buyer-ai-service.js';
import { buyerAiInput } from './buyer-ai-types.js';

export function buyerAiRouter(auth: AuthService, service: BuyerAiService) {
  const router = Router();
  router.use(async (req, res, next) => {
    const { user } = await auth.authenticate(bearer(req));
    if (!user.roles.includes('BUYER')) throw new AppError(403, 'BUYER_REQUIRED', 'Trợ lý mua sắm dành cho tài khoản Buyer.');
    res.locals.buyerAiUserId = user.id;
    next();
  });
  router.get('/status', (_req, res) => res.json({ available: service.configured }));
  router.post('/messages', rateLimit({
    windowMs: 60_000, limit: 10, standardHeaders: 'draft-8', legacyHeaders: false,
    keyGenerator: (_req, res) => res.locals.buyerAiUserId,
    handler: (_req, _res, next) => next(new AppError(429, 'AI_RATE_LIMITED', 'Bạn gửi quá nhanh. Vui lòng đợi một phút rồi thử lại.')),
  }), async (req, res) => {
    const input = buyerAiInput.parse(req.body);
    const controller = new AbortController();
    const disconnect = () => { if (!res.writableEnded) controller.abort(); };
    res.on('close', disconnect);
    try { const reply = await service.reply(res.locals.buyerAiUserId, input, controller.signal); if (!controller.signal.aborted) res.json(reply); }
    finally { res.off('close', disconnect); }
  });
  return router;
}
