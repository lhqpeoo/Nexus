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

export interface ProductTrustEnvelope<T> {
  statusCode: number;
  message: string;
  data: T;
  timestamp: string;
  traceId: string;
}
