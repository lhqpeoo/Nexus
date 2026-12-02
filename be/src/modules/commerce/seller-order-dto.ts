import { z } from 'zod';
export const sellerOrderIdDto = z.uuid();
export const sellerOrderQueryDto = z.object({
  page: z.coerce.number().int().min(1).max(100000).default(1),
  pageSize: z.coerce.number().int().min(1).max(50).default(10),
  q: z.string().trim().max(100).default(''),
  status: z.enum(['PENDING_PAYMENT','PAID','PROCESSING','SHIPPING','DELIVERING','COMPLETED','CANCELLED','PAYMENT_FAILED','PAYMENT_REVIEW','REFUNDED','REFUND_PENDING']).optional(),
  paymentStatus: z.enum(['PENDING','SUCCEEDED','FAILED','CANCELLED','EXPIRED','REFUNDED']).optional(),
  from: z.iso.date().optional(), to: z.iso.date().optional(),
}).strict().refine(value => !value.from || !value.to || value.from <= value.to, { path: ['to'], message: 'Ngày kết thúc phải từ ngày bắt đầu trở đi.' });
export const sellerOrderCancelDto = z.object({ reason: z.string().trim().min(5).max(350), version: z.string().regex(/^[a-f\d]{32}$/) }).strict();
export const sellerOrderDispatchDto = z.object({ note: z.string().trim().min(5).max(350), version: z.string().regex(/^[a-f\d]{32}$/) }).strict();
