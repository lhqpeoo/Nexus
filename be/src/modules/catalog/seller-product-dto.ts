import { z } from 'zod';

export const sellerEntityId = z.string().refine(
  v => /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v) || (/^[1-9]\d{0,18}$/.test(v) && BigInt(v) <= 9223372036854775807n),
  'Mã không hợp lệ.'
);
export const createSellerProductDto = z.object({
  productName: z.string().trim().min(3, 'Tên sản phẩm cần ít nhất 3 ký tự.').max(255),
  description: z.string().trim().min(1, 'Vui lòng nhập mô tả.').max(5000),
  categoryId: sellerEntityId,
  basePrice: z.string().regex(/^(0|[1-9]\d{0,11})$/, 'Giá phải là số nguyên VND không âm, tối đa 12 chữ số.'),
  quantity: z.number().int().min(0).max(2147483647),
  warehouseId: sellerEntityId,
  conditionType: z.enum(['NEW', 'LIKE_NEW', 'USED', 'REFURBISHED']).default('NEW'),
  status: z.enum(['DRAFT', 'ACTIVE']).default('ACTIVE'),
  brand: z.string().trim().max(120).default(''),
  weightGrams: z.number().int().min(1, 'Khối lượng phải lớn hơn 0.').max(2000000),
  skuCode: z.string().trim().regex(/^[A-Za-z0-9_-]{1,100}$/, 'SKU chỉ gồm chữ, số, dấu gạch ngang hoặc gạch dưới.').optional(),
  images: z.array(z.object({ imageUrl: z.string().max(1000).refine(v => {
    if (/^\/api\/v1\/seller\/products\/images\/[a-f0-9]{32}\.(jpg|png|webp)$/.test(v)) return true;
    try { return new URL(v).protocol === 'https:'; } catch { return false; }
  }, 'Cần URL ảnh HTTPS hoặc ảnh đã upload lên hệ thống.'), altText: z.string().trim().max(255).default('') }).strict()).max(5).default([]),
}).strict().superRefine((input, ctx) => {
  if (input.status === 'ACTIVE' && (input.quantity < 1 || input.basePrice === '0'))
    ctx.addIssue({ code: 'custom', path: [input.quantity < 1 ? 'quantity' : 'basePrice'], message: 'Sản phẩm đang bán cần giá và số lượng lớn hơn 0.' });
});
export const sellerProductQueryDto = z.object({
  page: z.coerce.number().int().min(1).max(100000).default(1),
  pageSize: z.coerce.number().int().min(1).max(50).default(12),
  q: z.string().trim().max(100).default(''),
  status: z.enum(['ALL', 'DRAFT', 'ACTIVE', 'INACTIVE']).default('ALL'),
});
export const productRequestKeyDto = z.uuid();
export const updateSellerProductDto = z.object({
  productName: z.string().trim().min(3, 'Tên sản phẩm cần ít nhất 3 ký tự.').max(255).optional(),
  description: z.string().trim().min(1, 'Vui lòng nhập mô tả.').max(5000).optional(),
  categoryId: sellerEntityId.optional(),
  basePrice: z.string().regex(/^(0|[1-9]\d{0,11})$/, 'Giá phải là số nguyên VND không âm, tối đa 12 chữ số.').optional(),
  conditionType: z.enum(['NEW', 'LIKE_NEW', 'USED', 'REFURBISHED']).optional(),
  status: z.enum(['DRAFT', 'ACTIVE', 'INACTIVE']).optional(),
  brand: z.string().trim().max(120).optional(),
  weightGrams: z.number().int().min(1, 'Khối lượng phải lớn hơn 0.').max(2000000).optional(),
  images: z.array(z.object({
    imageUrl: z.string().max(1000).refine(v => {
      if (/^\/api\/v1\/seller\/products\/images\/[a-f0-9]{32}\.(jpg|png|webp)$/.test(v)) return true;
      try { return new URL(v).protocol === 'https:'; } catch { return false; }
    }, 'Cần URL ảnh HTTPS hoặc ảnh đã upload lên hệ thống.'),
    altText: z.string().trim().max(255).default('')
  }).strict()).max(5).optional(),
}).strict();
export const updateProductStatusDto = z.object({
  status: z.enum(['ACTIVE', 'INACTIVE', 'DRAFT']),
}).strict();
export type CreateSellerProductInput = z.infer<typeof createSellerProductDto>;
export type UpdateSellerProductInput = z.infer<typeof updateSellerProductDto>;
export type UpdateProductStatusInput = z.infer<typeof updateProductStatusDto>;
export type SellerProductQuery = z.infer<typeof sellerProductQueryDto>;

