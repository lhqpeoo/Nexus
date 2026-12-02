import type { RequestMeta } from '../user/types/auth.js';

export type VerificationResult = 'AUTHENTIC' | 'NOT_AUTHENTIC' | 'INCONCLUSIVE';

export interface ProductReview {
  reviewId: string;
  reviewerName: string;
  rating: number;
  reviewText: string | null;
  createdAt: string;
}

export interface ProductReviewSummary {
  items: ProductReview[];
  totalItems: number;
  averageRating: number;
  page: number;
  pageSize: number;
  totalPages: number;
}

export interface ProductVerification {
  verificationId: string;
  issuingOrganization: string;
  certificateNumber: string;
  result: VerificationResult;
  inspectedAt: string;
  documentUrl: string;
  createdAt: string;
  updatedAt: string;
}

export interface ProductReviewInput {
  productId: string;
  orderId: string;
  buyerId: string;
  rating: number;
  reviewText?: string;
  meta: RequestMeta;
}

export interface ProductVerificationInput {
  productId: string;
  actorId: string;
  issuingOrganization: string;
  certificateNumber: string;
  result: VerificationResult;
  inspectedAt: string;
  documentUrl: string;
  meta: RequestMeta;
}

export interface ProductTrustRepository {
  productExists(productId: string): Promise<boolean>;
  listReviews(productId: string, page: number, pageSize: number): Promise<ProductReviewSummary>;
  createReview(input: ProductReviewInput): Promise<ProductReview>;
  listVerifications(productId: string): Promise<ProductVerification[]>;
  createVerification(input: ProductVerificationInput): Promise<ProductVerification>;
  updateVerification(verificationId: string, input: ProductVerificationInput): Promise<ProductVerification | null>;
}

export interface CompletedPurchaseVerifier {
  hasCompletedPurchase(buyerId: string, orderId: string, productId: string): Promise<boolean>;
}
