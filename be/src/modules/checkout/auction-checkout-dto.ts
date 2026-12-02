import { z } from 'zod';
import { paymentMethodDto, shippingMethodDto } from './checkout-dto.js';
const auctionPaymentMethodDto = paymentMethodDto.exclude(['COD']);
export const auctionAddressIdDto = z.string().regex(/^\d{1,19}$/);
export const inputDto = z.object({
  addressId: auctionAddressIdDto.optional(),
  shippingMethod: shippingMethodDto,
  expectedShippingFee: z.number().int().nonnegative().optional(),
  paymentMethod: auctionPaymentMethodDto,
}).strict();
