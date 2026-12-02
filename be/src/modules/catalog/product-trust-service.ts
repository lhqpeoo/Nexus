import { AppError } from '../../shared/errors.js';
import type { CreateProductReviewInput, CreateProductVerificationInput } from './product-trust-dto.js';
import type {
  CompletedPurchaseVerifier,
  ProductReview,
  ProductReviewSummary,
  ProductTrustRepository,
  ProductVerification,
} from './product-trust-types.js';
import type { RequestMeta } from '../user/types/auth.js';

export class ProductTrustService {
  constructor(
    private readonly repository: ProductTrustRepository,
    private readonly purchaseVerifier: CompletedPurchaseVerifier,
  ) {}

  private async requireProduct(productId: string): Promise<void> {
    if (!(await this.repository.productExists(productId))) {
      throw new AppError(404, 'PRODUCT_NOT_FOUND', 'Không tìm thấy sản phẩm đang hoạt động.');
    }
  }

  async listReviews(productId: string, page: number, pageSize: number): Promise<ProductReviewSummary> {
    await this.requireProduct(productId);
    return this.repository.listReviews(productId, page, pageSize);
  }

  async createReview(
    buyerId: string,
    productId: string,
    input: CreateProductReviewInput,
    meta: RequestMeta,
  ): Promise<ProductReview> {
    await this.requireProduct(productId);
    if (!(await this.purchaseVerifier.hasCompletedPurchase(buyerId, input.orderId, productId))) {
      throw new AppError(403, 'REVIEW_PURCHASE_REQUIRED', 'Chỉ người mua có đơn hoàn tất chứa sản phẩm mới được đánh giá.');
    }
    return this.repository.createReview({
      productId,
      orderId: input.orderId,
      buyerId,
      rating: input.rating,
      reviewText: input.reviewText,
      meta,
    });
  }

  async listVerifications(productId: string): Promise<ProductVerification[]> {
    await this.requireProduct(productId);
    return this.repository.listVerifications(productId);
  }

  createVerification(
    actorId: string,
    productId: string,
    input: CreateProductVerificationInput,
    meta: RequestMeta,
  ): Promise<ProductVerification> {
    return this.repository.createVerification({
      ...input,
      productId,
      actorId,
      meta,
    });
  }

  async updateVerification(
    actorId: string,
    productId: string,
    verificationId: string,
    input: CreateProductVerificationInput,
    meta: RequestMeta,
  ): Promise<ProductVerification> {
    const updated = await this.repository.updateVerification(verificationId, {
      ...input,
      productId,
      actorId,
      meta,
    });
    if (!updated) throw new AppError(404, 'PRODUCT_VERIFICATION_NOT_FOUND', 'Không tìm thấy hồ sơ kiểm định.');
    return updated;
  }
}
