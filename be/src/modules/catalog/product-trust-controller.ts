import type { NextFunction, Request, Response } from 'express';
import { AppError } from '../../shared/errors.js';
import { bearer, meta } from '../user/controllers/auth.controller.js';
import type { AuthService } from '../user/services/auth.service.js';
import {
  createProductReviewDto,
  createProductVerificationDto,
  productTrustParamsDto,
  reviewListQueryDto,
  updateProductVerificationDto,
  verificationParamsDto,
} from './product-trust-dto.js';
import type { ProductTrustService } from './product-trust-service.js';

export class ProductTrustController {
  constructor(private readonly auth: AuthService, private readonly service: ProductTrustService) {}

  private async actor(req: Request, permission: string): Promise<{ id: string; roles: string[] }> {
    const { user } = await this.auth.authenticate(bearer(req));
    if (!user.permissions.includes(permission)) {
      throw new AppError(403, 'PRODUCT_TRUST_FORBIDDEN', 'Bạn chưa được cấp quyền thực hiện thao tác này.');
    }
    return { id: user.id, roles: user.roles };
  }

  private send(res: Response, data: unknown, statusCode = 200, message = 'Success'): void {
    res.status(statusCode).json({
      statusCode,
      message,
      data,
      timestamp: new Date().toISOString(),
      traceId: String(res.locals.traceId ?? ''),
    });
  }

  listReviews = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const { productId } = productTrustParamsDto.parse(req.params);
      const { page, pageSize } = reviewListQueryDto.parse(req.query);
      this.send(res, await this.service.listReviews(productId, page, pageSize), 200, 'Lấy đánh giá sản phẩm thành công.');
    } catch (error) {
      next(error);
    }
  };

  createReview = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const actor = await this.actor(req, 'PRODUCT.REVIEW.CREATE');
      if (!actor.roles.includes('BUYER')) {
        throw new AppError(403, 'PRODUCT_REVIEW_FORBIDDEN', 'Chỉ Buyer mới được gửi đánh giá sản phẩm.');
      }
      const { productId } = productTrustParamsDto.parse(req.params);
      const input = createProductReviewDto.parse(req.body ?? {});
      const review = await this.service.createReview(actor.id, productId, input, meta(req, res));
      this.send(res, review, 201, 'Gửi đánh giá sản phẩm thành công.');
    } catch (error) {
      next(error);
    }
  };

  listVerifications = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const { productId } = productTrustParamsDto.parse(req.params);
      this.send(res, await this.service.listVerifications(productId), 200, 'Lấy hồ sơ kiểm định thành công.');
    } catch (error) {
      next(error);
    }
  };

  private async supportActor(req: Request): Promise<string> {
    const actor = await this.actor(req, 'PRODUCT.VERIFICATION.MANAGE');
    if (!actor.roles.some(role => role === 'ADMIN' || role === 'SUPPORT' || role === 'SUPPORT_STAFF')) {
      throw new AppError(403, 'PRODUCT_VERIFICATION_FORBIDDEN', 'Chỉ Admin hoặc Support mới được quản lý hồ sơ kiểm định.');
    }
    return actor.id;
  }

  createVerification = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const actorId = await this.supportActor(req);
      const { productId } = productTrustParamsDto.parse(req.params);
      const input = createProductVerificationDto.parse(req.body ?? {});
      const verification = await this.service.createVerification(actorId, productId, input, meta(req, res));
      this.send(res, verification, 201, 'Tạo hồ sơ kiểm định thành công.');
    } catch (error) {
      next(error);
    }
  };

  updateVerification = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const actorId = await this.supportActor(req);
      const { productId, verificationId } = verificationParamsDto.parse(req.params);
      const input = updateProductVerificationDto.parse(req.body ?? {});
      const verification = await this.service.updateVerification(
        actorId, productId, verificationId, input, meta(req, res),
      );
      this.send(res, verification, 200, 'Cập nhật hồ sơ kiểm định thành công.');
    } catch (error) {
      next(error);
    }
  };
}
