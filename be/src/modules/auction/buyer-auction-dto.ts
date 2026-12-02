import { z } from 'zod';
import type { BuyerAuctionQuery, BuyerAuctionStatus } from './buyer-auction-types.js';

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const identifier = (value: string) => uuid.test(value) || (/^[1-9]\d{0,18}$/.test(value) && BigInt(value) <= 9223372036854775807n);
const amount = (value: string) => /^[1-9]\d{0,11}$/.test(value) && BigInt(value) <= 999999999999n;

export const buyerAuctionIdDto = z.string().trim().min(1).refine(identifier, 'Mã phiên đấu giá không hợp lệ.');

const statusDto = z.enum(['SCHEDULED', 'ACTIVE', 'ENDED', 'SETTLED', 'CANCELLED']);

export const buyerAuctionQueryDto = z.object({
  page: z.coerce.number().int().min(1).max(1000).default(1),
  pageSize: z.coerce.number().int().min(1).max(50).default(12),
  status: z.string().trim().toUpperCase().optional()
    .transform(value => value === '' || value === 'ALL' ? undefined : value)
    .pipe(statusDto.optional()),
  q: z.string().trim().max(120).optional().transform(value => value || undefined),
  productId: z.string().trim().refine(
    value => identifier(value),
    'Mã sản phẩm không hợp lệ.',
  ).optional(),
}).transform((value): BuyerAuctionQuery => ({
  page: value.page,
  pageSize: value.pageSize,
  status: value.status as BuyerAuctionStatus | undefined,
  q: value.q,
  productId: value.productId,
}));

export const buyerBidHistoryQueryDto = z.object({
  page: z.coerce.number().int().min(1).max(1000).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
}).strict();

export const buyerMyAuctionQueryDto = buyerAuctionQueryDto.and(z.object({
  result: z.enum(['ALL', 'WON', 'LOST', 'PENDING_PAYMENT']).optional(),
}));

export const buyerBidBodyDto = z.object({
  amount: z.union([z.string(), z.number()]).transform(value => String(value).trim()).refine(amount, 'Giá đặt phải là số nguyên dương VNĐ hợp lệ.'),
}).strict();
