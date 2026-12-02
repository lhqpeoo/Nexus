import { z } from 'zod';

export const adminOrderIdDto = z.uuid();
export const adminOrderQueryDto = z.object({
  search: z.string().trim().max(150).optional(),
  status: z.enum(['ALL', 'PACKING', 'PENDING_PAYMENT', 'PAID', 'PROCESSING', 'CONFIRMED',
    'SHIPPING', 'DELIVERING', 'DELIVERED', 'COMPLETED', 'CANCELLED', 'REFUNDED',
    'PAYMENT_FAILED', 'PAYMENT_REVIEW', 'RETURNED', 'DELIVERY_FAILED', 'REFUND_PENDING']).default('ALL'),
  from: z.iso.date().optional(),
  to: z.iso.date().optional(),
  page: z.coerce.number().int().min(1).max(100000).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
}).strict().refine(value => !value.from || !value.to || value.from <= value.to, {
  path: ['to'], message: 'Ngày kết thúc phải từ ngày bắt đầu trở đi.',
});

export const adminOrderCancelDto = z.object({
  reason: z.string().trim().min(5, 'Lý do cần ít nhất 5 ký tự.').max(350),
  version: z.string().regex(/^[a-f\d]{32}$/),
}).strict();
