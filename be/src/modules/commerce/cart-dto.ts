import { z } from 'zod';
export const cartIdDto = z.string().regex(/^[1-9]\d{0,18}$/).refine(value => /^[1-9]\d{0,18}$/.test(value) && BigInt(value) <= 9223372036854775807n);
export const quantityDto = z.number().int().min(1).max(2147483647);
export const addCartItemDto = z.object({ skuId: cartIdDto, quantity: quantityDto }).strict();
export const updateCartItemDto = z.object({ quantity: quantityDto }).strict();
export const emptyCartDto = z.object({}).strict();
