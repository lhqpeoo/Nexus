import { z } from 'zod';
import type {
  CreateSellerAuctionInput,
  SellerAuctionQuery,
  UpdateSellerAuctionInput,
} from './seller-auction-types.js';

const MAX_BIGINT = 9223372036854775807n;
const MAX_VND = 999999999999n;
const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const MIN_DURATION_MS = 60 * 60 * 1000; // SRS: AUCTION_MIN_DURATION_MINUTES = 60
const MAX_DURATION_MS = 168 * 60 * 60 * 1000; // SRS: AUCTION_MAX_DURATION_HOURS = 168 (7 days)

const isEntityIdentifier = (value: string) =>
  UUID_REGEX.test(value) || (/^[1-9]\d{0,18}$/.test(value) && BigInt(value) <= MAX_BIGINT);

const isPositiveVnd = (value: string) =>
  /^[1-9]\d{0,11}$/.test(value) && BigInt(value) <= MAX_VND;

const vndStringDto = z
  .union([z.string(), z.number()])
  .transform((val) => String(val).trim())
  .refine(isPositiveVnd, 'Số tiền phải là số nguyên dương VNĐ hợp lệ.');

const optionalReservePriceDto = z
  .union([z.string(), z.number(), z.null(), z.undefined()])
  .transform((val) => {
    if (val === null || val === undefined) return null;
    const trimmed = String(val).trim();
    return trimmed === '' ? null : trimmed;
  })
  .refine((val) => val === null || isPositiveVnd(val), 'Giá bảo lưu không hợp lệ.');

const isoDateStringDto = z
  .string()
  .trim()
  .pipe(z.iso.datetime({ offset: true, message: 'Thời gian không hợp lệ. Hãy dùng thời gian ISO có múi giờ.' }));

export const auctionIdParamDto = z
  .string()
  .trim()
  .min(1, 'Mã phiên đấu giá là bắt buộc.')
  .refine(isEntityIdentifier, 'Mã phiên đấu giá không hợp lệ.');

const auctionStatusEnum = z.enum([
  'DRAFT',
  'SCHEDULED',
  'ACTIVE',
  'ENDED',
  'SETTLED',
  'CANCELLED',
]);

export const sellerAuctionQueryDto = z
  .object({
    page: z.coerce.number().int().min(1).max(1000).default(1),
    pageSize: z.coerce.number().int().min(1).max(50).optional(),
    limit: z.coerce.number().int().min(1).max(50).optional(),
    status: z
      .string()
      .trim()
      .toUpperCase()
      .optional()
      .transform((val) => (val === '' || val === 'ALL' ? undefined : val))
      .pipe(auctionStatusEnum.optional()),
    q: z
      .string()
      .trim()
      .max(120, 'Từ khóa tìm kiếm tối đa 120 ký tự.')
      .optional()
      .transform((val) => (val && val.length > 0 ? val : undefined)),
  })
  .transform(
    (raw): SellerAuctionQuery => ({
      page: raw.page,
      pageSize: raw.pageSize ?? raw.limit ?? 12,
      status: raw.status,
      q: raw.q,
    })
  );

function validateScheduleDuration(
  startAt: string | undefined,
  endAt: string | undefined,
  ctx: z.RefinementCtx
) {
  if (!startAt) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: ['start_at'],
      message: 'Thời gian bắt đầu là bắt buộc.',
    });
  }
  if (!endAt) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: ['end_at'],
      message: 'Thời gian kết thúc là bắt buộc.',
    });
  }
  if (startAt && endAt) {
    const startMs = new Date(startAt).getTime();
    const endMs = new Date(endAt).getTime();
    if (endMs <= startMs) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['end_at'],
        message: 'Thời gian kết thúc phải lớn hơn thời gian bắt đầu.',
      });
    } else if (endMs - startMs < MIN_DURATION_MS) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['end_at'],
        message: 'Thời lượng phiên đấu giá tối thiểu phải từ 60 phút (1 giờ) trở lên theo quy định SRS.',
      });
    } else if (endMs - startMs > MAX_DURATION_MS) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['end_at'],
        message: 'Thời lượng phiên đấu giá tối đa không vượt quá 168 giờ (7 ngày) theo quy định SRS.',
      });
    }
  }
}

export const createSellerAuctionDto = z
  .object({
    product_id: z.string().trim().optional(),
    productId: z.string().trim().optional(),
    sku_id: z.string().trim().refine(isEntityIdentifier, 'Mã SKU không hợp lệ.').optional(),
    starting_price: vndStringDto.optional(),
    startingPrice: vndStringDto.optional(),
    bid_increment: vndStringDto.optional(),
    bidIncrement: vndStringDto.optional(),
    reserve_price: optionalReservePriceDto.optional(),
    reservePrice: optionalReservePriceDto.optional(),
    start_at: isoDateStringDto.optional(),
    startAt: isoDateStringDto.optional(),
    end_at: isoDateStringDto.optional(),
    endAt: isoDateStringDto.optional(),
    status: z.enum(['DRAFT', 'SCHEDULED']).default('DRAFT'),
  })
  .strict()
  .superRefine((data, ctx) => {
    const productId = data.product_id ?? data.productId ?? '';
    if (!isEntityIdentifier(productId)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['product_id'],
        message: 'Vui lòng chọn sản phẩm hợp lệ để đấu giá.',
      });
    }
    const startingPrice = data.starting_price ?? data.startingPrice;
    if (!startingPrice) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['starting_price'],
        message: 'Giá khởi điểm là bắt buộc.',
      });
    }
    const bidIncrement = data.bid_increment ?? data.bidIncrement;
    if (!bidIncrement) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['bid_increment'],
        message: 'Bước giá là bắt buộc.',
      });
    }
    const reservePrice = data.reserve_price ?? data.reservePrice ?? null;
    if (
      startingPrice &&
      reservePrice &&
      isPositiveVnd(startingPrice) &&
      isPositiveVnd(reservePrice) &&
      BigInt(reservePrice) < BigInt(startingPrice)
    ) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['reserve_price'],
        message: 'Giá bảo lưu phải lớn hơn hoặc bằng giá khởi điểm.',
      });
    }
    const startAt = data.start_at ?? data.startAt;
    const endAt = data.end_at ?? data.endAt;
    validateScheduleDuration(startAt, endAt, ctx);
  })
  .transform(
    (data): CreateSellerAuctionInput => ({
      product_id: (data.product_id ?? data.productId)!,
      sku_id: data.sku_id,
      starting_price: (data.starting_price ?? data.startingPrice)!,
      bid_increment: (data.bid_increment ?? data.bidIncrement)!,
      reserve_price: data.reserve_price ?? data.reservePrice ?? null,
      start_at: new Date((data.start_at ?? data.startAt)!).toISOString(),
      end_at: new Date((data.end_at ?? data.endAt)!).toISOString(),
      status: data.status,
    })
  );

export const updateSellerAuctionDto = z
  .object({
    starting_price: vndStringDto.optional(),
    startingPrice: vndStringDto.optional(),
    bid_increment: vndStringDto.optional(),
    bidIncrement: vndStringDto.optional(),
    reserve_price: optionalReservePriceDto.optional(),
    reservePrice: optionalReservePriceDto.optional(),
    start_at: isoDateStringDto.optional(),
    startAt: isoDateStringDto.optional(),
    end_at: isoDateStringDto.optional(),
    endAt: isoDateStringDto.optional(),
    status: z.enum(['DRAFT', 'SCHEDULED']).optional(),
  })
  .superRefine((data, ctx) => {
    const startingPrice = data.starting_price ?? data.startingPrice;
    if (!startingPrice) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['starting_price'],
        message: 'Giá khởi điểm là bắt buộc.',
      });
    }
    const bidIncrement = data.bid_increment ?? data.bidIncrement;
    if (!bidIncrement) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['bid_increment'],
        message: 'Bước giá là bắt buộc.',
      });
    }
    const reservePrice = data.reserve_price ?? data.reservePrice ?? null;
    if (
      startingPrice &&
      reservePrice &&
      isPositiveVnd(startingPrice) &&
      isPositiveVnd(reservePrice) &&
      BigInt(reservePrice) < BigInt(startingPrice)
    ) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['reserve_price'],
        message: 'Giá bảo lưu phải lớn hơn hoặc bằng giá khởi điểm.',
      });
    }
    const startAt = data.start_at ?? data.startAt;
    const endAt = data.end_at ?? data.endAt;
    validateScheduleDuration(startAt, endAt, ctx);
  })
  .transform(
    (data): UpdateSellerAuctionInput => ({
      starting_price: (data.starting_price ?? data.startingPrice)!,
      bid_increment: (data.bid_increment ?? data.bidIncrement)!,
      reserve_price: data.reserve_price ?? data.reservePrice ?? null,
      start_at: new Date((data.start_at ?? data.startAt)!).toISOString(),
      end_at: new Date((data.end_at ?? data.endAt)!).toISOString(),
      status: data.status,
    })
  );

export const cancelSellerAuctionDto = z
  .object({
    reason: z
      .string()
      .trim()
      .min(3, 'Lý do hủy phiên đấu giá phải có ít nhất 3 ký tự.')
      .max(500, 'Lý do hủy phiên đấu giá tối đa 500 ký tự.')
      .optional(),
    cancellation_reason: z
      .string()
      .trim()
      .min(3, 'Lý do hủy phiên đấu giá phải có ít nhất 3 ký tự.')
      .max(500, 'Lý do hủy phiên đấu giá tối đa 500 ký tự.')
      .optional(),
    cancellationReason: z
      .string()
      .trim()
      .min(3, 'Lý do hủy phiên đấu giá phải có ít nhất 3 ký tự.')
      .max(500, 'Lý do hủy phiên đấu giá tối đa 500 ký tự.')
      .optional(),
  })
  .strict()
  .transform((body) => ({
    reason:
      body.reason ??
      body.cancellation_reason ??
      body.cancellationReason ??
      'Seller chủ động hủy phiên đấu giá.',
  }));
