import { Router, type ErrorRequestHandler } from 'express';
import { rateLimit } from 'express-rate-limit';
import { ZodError } from 'zod';
import { AppError } from '../../shared/errors.js';
import type { AuthService } from '../user/services/auth.service.js';
import { SellerAuctionController } from './seller-auction-controller.js';
import type { SellerAuctionService } from './seller-auction-service.js';

export function sellerAuctionRouter(
  auth: AuthService,
  service: SellerAuctionService
) {
  const router = Router();
  const controller = new SellerAuctionController(auth, service);

  const limiter = rateLimit({
    windowMs: 60_000,
    limit: 120,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    handler: (_req, _res, next) =>
      next(
        new AppError(
          429,
          'RATE_LIMITED',
          'Quá nhiều yêu cầu. Vui lòng thử lại sau.'
        )
      ),
  });

  router.get('/seller/auctions', limiter, controller.list);
  router.get('/seller/auctions/create-options', limiter, controller.createOptions);
  router.post('/seller/auctions', limiter, controller.create);
  router.post('/auctions', limiter, controller.create);
  router.get('/auctions/:auction_id', limiter, controller.getDetail);
  router.get('/seller/auctions/:auction_id', limiter, controller.getDetail);
  router.put('/auctions/:auction_id', limiter, controller.update);
  router.put('/seller/auctions/:auction_id', limiter, controller.update);
  router.put('/auctions/:auction_id/cancel', limiter, controller.cancel);
  router.put('/seller/auctions/:auction_id/cancel', limiter, controller.cancel);

  const errors: ErrorRequestHandler = (error: unknown, _req, res, next) => {
    if (!(error instanceof AppError) && !(error instanceof ZodError)) {
      return next(error);
    }

    const status = error instanceof AppError ? error.status : 400;
    res.status(status).json({
      statusCode: status,
      code: error instanceof AppError ? error.code : 'VALIDATION_ERROR',
      message:
        error instanceof AppError
          ? error.message
          : 'Thông tin yêu cầu phiên đấu giá không hợp lệ. Vui lòng kiểm tra lại.',
      data: null,
      timestamp: new Date().toISOString(),
      traceId: res.locals.traceId,
      ...(error instanceof ZodError
        ? {
            errors: error.issues.map((issue) => ({
              field: issue.path.join('.'),
              message: issue.message,
            })),
          }
        : {}),
    });
  };

  router.use(errors);
  return router;
}
