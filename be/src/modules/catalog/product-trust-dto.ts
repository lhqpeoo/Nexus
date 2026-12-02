import { z } from 'zod';

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const bigintIdentifier = z.string().trim().refine(
  value => /^[1-9]\d{0,18}$/.test(value) && BigInt(value) <= 9223372036854775807n,
  'Mã không hợp lệ.',
);
const productIdentifier = z.string().trim().refine(
  value => uuid.test(value) || /^[1-9]\d{0,18}$/.test(value) || /^[a-z0-9]+(?:-[a-z0-9]+)*$/i.test(value),
  'Mã sản phẩm không hợp lệ.',
);

export const productTrustParamsDto = z.object({
  productId: productIdentifier,
}).strict();

export const verificationParamsDto = z.object({
  productId: productIdentifier,
  verificationId: bigintIdentifier,
}).strict();

export const reviewListQueryDto = z.object({
  page: z.coerce.number().int().min(1).max(1000).default(1),
  pageSize: z.coerce.number().int().min(1).max(50).default(10),
}).strict();

export const createProductReviewDto = z.object({
  orderId: bigintIdentifier,
  rating: z.number().int().min(1).max(5),
  reviewText: z.string().trim().max(2000).optional(),
}).strict();

const verificationFields = {
  issuingOrganization: z.string().trim().min(1).max(200),
  certificateNumber: z.string().trim().min(1).max(120),
  result: z.enum(['AUTHENTIC', 'NOT_AUTHENTIC', 'INCONCLUSIVE']),
  inspectedAt: z.string().datetime({ offset: true }),
  documentUrl: z.string().url().max(2048).refine(value => new URL(value).protocol === 'https:', 'URL tài liệu phải sử dụng HTTPS.'),
};

export const createProductVerificationDto = z.object(verificationFields).strict();
export const updateProductVerificationDto = createProductVerificationDto;

export type CreateProductReviewInput = z.infer<typeof createProductReviewDto>;
export type CreateProductVerificationInput = z.infer<typeof createProductVerificationDto>;
