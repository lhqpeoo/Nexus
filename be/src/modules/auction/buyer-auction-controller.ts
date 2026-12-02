import type { NextFunction, Request, Response } from 'express';
import { AppError } from '../../shared/errors.js';
import { bearer, meta } from '../user/controllers/auth.controller.js';
import type { AuthService } from '../user/services/auth.service.js';
import type { BuyerAuctionRealtimePublisher } from './buyer-auction-websocket.js';
import {
  buyerAuctionIdDto,
  buyerAuctionQueryDto,
  buyerMyAuctionQueryDto,
  buyerBidBodyDto,
  buyerBidHistoryQueryDto,
} from './buyer-auction-dto.js';
import type { BuyerAuctionService } from './buyer-auction-service.js';

export class BuyerAuctionController {
  constructor(
    private readonly auth: AuthService,
    private readonly service: BuyerAuctionService,
    private readonly realtime?: BuyerAuctionRealtimePublisher,
  ) {}

  private async actor(req: Request, permission: string): Promise<string> {
    const { user } = await this.auth.authenticate(bearer(req));
    if (!user.roles.includes('BUYER') || !user.permissions.includes(permission)) {
      throw new AppError(403, 'AUCTION_FORBIDDEN', 'Bạn chưa được cấp quyền thao tác đấu giá Buyer.');
    }
    return user.id;
  }

  private send(res: Response, data: unknown, statusCode = 200, message = 'Success') {
    res.status(statusCode).json({
      statusCode,
      message,
      data,
      timestamp: new Date().toISOString(),
      traceId: String(res.locals.traceId ?? ''),
    });
  }

  list = async (req: Request, res: Response, next: NextFunction) => {
    try {
      const userId = await this.actor(req, 'AUCTION.LIST');
      this.send(res, await this.service.list(userId, buyerAuctionQueryDto.parse(req.query)));
    } catch (error) { next(error); }
  };

  detail = async (req: Request, res: Response, next: NextFunction) => {
    try {
      const userId = await this.actor(req, 'AUCTION.VIEW');
      const auctionId = buyerAuctionIdDto.parse(req.params.auction_id ?? '');
      this.send(res, await this.service.detail(userId, auctionId));
    } catch (error) { next(error); }
  };

  history = async (req: Request, res: Response, next: NextFunction) => {
    try {
      const userId = await this.actor(req, 'AUCTION.VIEW_BID_HISTORY');
      const auctionId = buyerAuctionIdDto.parse(req.params.auction_id ?? '');
      const query = buyerBidHistoryQueryDto.parse(req.query);
      this.send(res, await this.service.bidHistory(userId, auctionId, query.page, query.pageSize));
    } catch (error) { next(error); }
  };

  myAuctions = async (req: Request, res: Response, next: NextFunction) => {
    try {
      const userId = await this.actor(req, 'AUCTION.VIEW');
      this.send(res, await this.service.myAuctions(userId, buyerMyAuctionQueryDto.parse(req.query)));
    } catch (error) { next(error); }
  };

  placeBid = async (req: Request, res: Response, next: NextFunction) => {
    try {
      const userId = await this.actor(req, 'AUCTION.BID');
      const auctionId = buyerAuctionIdDto.parse(req.params.auction_id ?? '');
      const body = buyerBidBodyDto.parse(req.body ?? {});
      const idempotencyKey = req.get('Idempotency-Key')?.trim() ?? '';
      if (!/^[A-Za-z0-9._:-]{8,200}$/.test(idempotencyKey)) {
        throw new AppError(400, 'IDEMPOTENCY_KEY_REQUIRED', 'Thiếu hoặc sai Idempotency-Key.');
      }
      const {
        outbid_user_id: outbidUserId,
        extension_limit_user_ids: extensionLimitUserIds = [],
        ...data
      } = await this.service.placeBid(userId, auctionId, {
        amount: body.amount,
        idempotencyKey,
      }, meta(req, res));
      this.realtime?.publishAuctionUpdate(data.auction_id);
      const notificationRecipients = new Set([
        ...(outbidUserId ? [outbidUserId] : []),
        ...extensionLimitUserIds,
      ]);
      for (const recipientId of notificationRecipients) {
        this.realtime?.refreshNotificationSubscribers?.(recipientId);
      }
      this.send(res, data, 201, 'Đặt giá thành công.');
    } catch (error) { next(error); }
  };
}
