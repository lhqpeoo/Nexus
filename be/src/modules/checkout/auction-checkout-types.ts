import type { PaymentMethod, ShippingMethod } from './checkout-dto.js';

export interface AuctionCheckoutContext {
  auctionId: string; auctionCode: string; productName: string; skuCode: string; finalPrice: string;
  deadline: Date; now: Date; settlementStatus: string; auctionStatus: string; existingOrderId: string | null;
  internalAuctionId: string; sellerId: string; internalProductId: string; internalSkuId: string; attributes: string | null;
  weightGrams: number;
}
export interface AuctionCheckoutInput {
  addressId?: string;
  shippingMethod: ShippingMethod;
  expectedShippingFee?: number;
  paymentMethod: Exclude<PaymentMethod, 'COD'>;
}
