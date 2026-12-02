import { apiClient } from '../../../api/api-client';
import type {
  ProductReviewSummary,
  ProductTrustEnvelope,
  ProductVerification,
} from '../types/product-trust-types';

export async function getProductReviews(productId: string, page = 1, signal?: AbortSignal): Promise<ProductReviewSummary> {
  const response = await apiClient.get<ProductTrustEnvelope<ProductReviewSummary>>(
    `/products/${encodeURIComponent(productId)}/reviews`,
    { params: { page, pageSize: 10 }, signal },
  );
  return response.data.data;
}

export async function getProductVerifications(productId: string, signal?: AbortSignal): Promise<ProductVerification[]> {
  const response = await apiClient.get<ProductTrustEnvelope<ProductVerification[]>>(
    `/products/${encodeURIComponent(productId)}/verifications`,
    { signal },
  );
  return response.data.data;
}
