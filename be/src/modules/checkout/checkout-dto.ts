import { z } from 'zod';

export const buyerOrderPageDto = z.object({
  page: z.coerce.number().int().min(1).max(100000).default(1),
  status: z.enum(['ALL', 'PACKING', 'SHIPPING', 'COMPLETED', 'RATING', 'CANCELLED']).default('ALL'),
  search: z.string().trim().max(255).default(''),
  period: z.enum(['ALL', '30_DAYS', '90_DAYS']).default('ALL'),
  sort: z.enum(['NEWEST', 'OLDEST']).default('NEWEST'),
}).strict();

const addressFields = {
  recipientName: z.string().trim().min(1).max(150),
  phone: z.string().trim().min(8).max(20),
  addressLine: z.string().trim().min(1).max(300),
  ward: z.string().trim().max(120).optional().default(''),
  district: z.string().trim().max(120).optional().default(''),
  province: z.string().trim().min(1).max(120),
  postalCode: z.string().trim().max(20).optional().default(''),
  country: z.string().trim().min(2).max(80).default('Vietnam'),
  ghnProvinceId: z.number().int().positive().nullable().optional().default(null),
  ghnDistrictId: z.number().int().positive().nullable().optional().default(null),
  ghnWardCode: z.string().trim().max(32).nullable().optional().default(null),
};

export const createAddressDto = z.object({
  ...addressFields,
  isDefault: z.boolean().optional().default(false),
}).strict();

export const updateAddressDto = createAddressDto;

export const addressIdentifierDto = z.object({
  addressId: z.string().trim().regex(/^\d+$/),
}).strict();

export const orderIdentifierDto = z.object({
  orderId: z.string().trim().regex(/^\d+$/),
}).strict();

export const receiptOrderIdentifierDto = z.object({
  orderId: z.union([z.uuid(), z.string().regex(/^\d{1,19}$/)]),
}).strict();

export const checkoutItemDto = z.object({
  skuId: z.string().trim().regex(/^\d+$/),
  quantity: z.number().int().min(1).max(99),
}).strict();

export const shippingMethodDto = z.enum(['GHN', 'GHTK']);
export const paymentMethodDto = z.enum(['COD', 'VNPAY', 'MOMO', 'STRIPE', 'VIETQR']);

export const calculateShippingFeeDto = z.object({
  addressId: z.string().trim().regex(/^\d+$/),
  items: z.array(checkoutItemDto).min(1).max(30),
  shippingMethod: shippingMethodDto,
}).strict().superRefine((value, context) => {
  const skuIds = value.items.map(item => item.skuId);
  if (new Set(skuIds).size !== skuIds.length) {
    context.addIssue({ code: 'custom', path: ['items'], message: 'Mỗi SKU chỉ được xuất hiện một lần.' });
  }
});

export const createOrderDto = calculateShippingFeeDto.extend({
  paymentMethod: paymentMethodDto,
});

export const paymentCallbackDto = z.object({
  eventId: z.string().trim().min(1).max(200),
  paymentId: z.string().trim().regex(/^\d+$/),
  orderId: z.string().trim().regex(/^\d+$/),
  provider: z.enum(['VNPAY', 'MOMO', 'STRIPE', 'VIETQR']),
  status: z.enum(['SUCCEEDED', 'FAILED']),
  providerReference: z.string().trim().regex(/^[A-Za-z0-9._-]{1,200}$/).optional(),
  errorCode: z.string().trim().regex(/^[A-Za-z0-9._-]{1,100}$/).optional(),
}).strict();

export const paymentCallbackProviderDto = z.enum(['VNPAY', 'MOMO', 'STRIPE', 'VIETQR']);

export type CreateAddressInput = z.infer<typeof createAddressDto>;
export type CheckoutItemInput = z.infer<typeof checkoutItemDto>;
export type ShippingMethod = z.infer<typeof shippingMethodDto>;
export type PaymentMethod = z.infer<typeof paymentMethodDto>;
export type CalculateShippingFeeInput = z.infer<typeof calculateShippingFeeDto>;
export type CreateOrderInput = z.infer<typeof createOrderDto>;
export type PaymentCallbackInput = z.infer<typeof paymentCallbackDto>;
