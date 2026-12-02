import type { NextFunction, Request, Response } from 'express';
import { AppError } from '../../shared/errors.js';
import { bearer, meta } from '../user/controllers/auth.controller.js';
import type { AuthService } from '../user/services/auth.service.js';
import {
  auctionIdParamDto,
  cancelSellerAuctionDto,
  createSellerAuctionDto,
  sellerAuctionQueryDto,
  updateSellerAuctionDto,
} from './seller-auction-dto.js';
import type { SellerAuctionService } from './seller-auction-service.js';

export class SellerAuctionController {
  constructor(
    private readonly auth: AuthService,
    private readonly service: SellerAuctionService
  ) {}

  private async actor(req: Request, permission: string): Promise<string> {
    const { user } = await this.auth.authenticate(bearer(req));
    if (!user.roles.includes('SELLER') || !user.permissions.includes(permission)) {
      throw new AppError(
        403,
        'AUCTION_FORBIDDEN',
        'Bạn chưa được cấp quyền thao tác phiên đấu giá của Seller.'
      );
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
      const sellerId = await this.actor(req, 'AUCTION.LIST');
      const query = sellerAuctionQueryDto.parse(req.query);
      const data = await this.service.list(sellerId, query);
      this.send(res, data, 200, 'Lấy danh sách phiên đấu giá thành công.');
    } catch (error) {
      next(error);
    }
  };

  createOptions = async (req: Request, res: Response, next: NextFunction) => {
    try {
      const sellerId = await this.actor(req,'AUCTION.CREATE');
      this.send(res, await this.service.createOptions(sellerId,sellerAuctionQueryDto.parse(req.query)));
    } catch (error) { next(error); }
  };

  getDetail = async (req: Request, res: Response, next: NextFunction) => {
    try {
      const sellerId = await this.actor(req, 'AUCTION.VIEW');
      const rawId = req.params.auction_id ?? req.params.auctionId ?? '';
      const auctionId = auctionIdParamDto.parse(rawId);
      const data = await this.service.getDetail(sellerId, auctionId);
      this.send(res, data, 200, 'Lấy chi tiết phiên đấu giá thành công.');
    } catch (error) {
      next(error);
    }
  };

  create = async (req: Request, res: Response, next: NextFunction) => {
    try {
      const sellerId = await this.actor(req, 'AUCTION.CREATE');
      const input = createSellerAuctionDto.parse(req.body ?? {});
      const data = await this.service.create(sellerId, input, meta(req, res));
      this.send(res, data, 201, 'Đã tạo phiên đấu giá thành công.');
    } catch (error) {
      next(error);
    }
  };

  update = async (req: Request, res: Response, next: NextFunction) => {
    try {
      const sellerId = await this.actor(req, 'AUCTION.UPDATE');
      const rawId = req.params.auction_id ?? req.params.auctionId ?? '';
      const auctionId = auctionIdParamDto.parse(rawId);
      const input = updateSellerAuctionDto.parse(req.body ?? {});
      const data = await this.service.update(sellerId, auctionId, input, meta(req, res));
      this.send(res, data, 200, 'Đã cập nhật cấu hình phiên đấu giá thành công.');
    } catch (error) {
      next(error);
    }
  };

  cancel = async (req: Request, res: Response, next: NextFunction) => {
    try {
      const sellerId = await this.actor(req, 'AUCTION.CANCEL');
      const rawId = req.params.auction_id ?? req.params.auctionId ?? '';
      const auctionId = auctionIdParamDto.parse(rawId);
      const { reason } = cancelSellerAuctionDto.parse(req.body ?? {});
      const data = await this.service.cancel(sellerId, auctionId, reason, meta(req, res));
      this.send(res, data, 200, 'Đã hủy phiên đấu giá thành công.');
    } catch (error) {
      next(error);
    }
  };
}
