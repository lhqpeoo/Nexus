import type { PaymentMethod, ShippingMethod } from './checkout-types';

export interface AuctionCheckoutOptions {
  auctionId: string;
  auctionCode: string;
  productName: string;
  finalPrice: string;
  deadline: string;
  existingOrderId: string | null;
  shippingFees: { GHN: number; GHTK: number };
  ghnFeeEstimated: boolean;
}
export interface AuctionCheckoutInput {
  addressId?: string;
  shippingMethod: ShippingMethod;
  expectedShippingFee?: number;
  paymentMethod: Exclude<PaymentMethod, 'COD'>;
}
