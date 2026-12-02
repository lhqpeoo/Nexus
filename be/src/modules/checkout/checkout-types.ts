import type { z } from 'zod';
import type { buyerOrderPageDto, CreateAddressInput, CheckoutItemInput, ShippingMethod } from './checkout-dto.js';

export interface Address extends CreateAddressInput {
  addressId: string;
  isDefault: boolean;
  createdAt: string;
}

export interface CheckoutAddress {
  addressId: string;
  recipientName: string;
  phone: string;
  addressLine: string;
  ward: string;
  district: string;
  province: string;
  postalCode: string;
  country: string;
  ghnProvinceId: number | null;
  ghnDistrictId: number | null;
  ghnWardCode: string | null;
}

export interface PricedCheckoutItem extends CheckoutItemInput {
  productId: string;
  sellerId: string;
  productName: string;
  skuCode: string;
  attributes: Record<string, unknown> | null;
  unitPrice: number;
  availableQuantity: number;
  weightGrams: number;
}

export interface BuyerOrderItem {
  orderItemId: string;
  productId: string | null;
  productName: string;
  quantity: number;
  unitPrice: number;
  lineSubtotal: number;
  imageUrl: string | null;
}

export interface CheckoutOrder {
  shipmentStatus?: string;
  trackingCode?: string;
  estimatedDeliveryDate?: string;
  buyerConfirmedAt?: string;
  buyerReceiptBlocked?: boolean;
  buyerRatingScore?: number;
  buyerRatingComment?: string;
  buyerRatingImageIds?: string[];
  orderId: string;
  orderCode: string;
  status: string;
  paymentStatus: string;
  paymentId: string;
  paymentMethod: string;
  shippingMethod: ShippingMethod;
  createdAt: string;
  subtotal: number;
  shippingFee: number;
  totalAmount: number;
  shippingAddress?: CheckoutAddress;
  items?: BuyerOrderItem[];
}

export interface CheckoutResult {
  orders: CheckoutOrder[];
  status: 'PENDING_PAYMENT';
}

export type BuyerOrderPageQuery = z.infer<typeof buyerOrderPageDto>;

export interface BuyerOrderPage {
  items: CheckoutOrder[];
  counts: Record<BuyerOrderPageQuery['status'], number>;
  total: number;
  page: number;
  pageSize: number;
}

export interface CheckoutRepository {
  listAddresses(userId: string): Promise<Address[]>;
  createAddress(userId: string, input: CreateAddressInput): Promise<Address>;
  updateAddress(userId: string, addressId: string, input: CreateAddressInput): Promise<Address | null>;
  deleteAddress(userId: string, addressId: string): Promise<boolean>;
  getPricedItems(items: CheckoutItemInput[]): Promise<PricedCheckoutItem[]>;
  getAddress(userId: string, addressId: string): Promise<CheckoutAddress | null>;
  calculateShippingFee(items: PricedCheckoutItem[], shippingMethod: ShippingMethod): number;
  findOrdersByIdempotencyKey(userId: string, idempotencyKey: string): Promise<CheckoutResult | null>;
  createOrders(
    userId: string,
    idempotencyKey: string,
    paymentMethod: string,
    shippingMethod: ShippingMethod,
    address: CheckoutAddress,
    items: PricedCheckoutItem[],
    shippingFee?: number
  ): Promise<CheckoutResult>;
  getOrder(userId: string, orderId: string): Promise<CheckoutOrder | null>;
  listOrders(userId: string): Promise<CheckoutOrder[]>;
  listOrderPage(userId: string, query: BuyerOrderPageQuery): Promise<BuyerOrderPage>;
  confirmReceipt(userId: string, orderId: string): Promise<{ buyerConfirmedAt: string }>;
  hasCompletedPurchase(buyerId: string, orderId: string, productId: string): Promise<boolean>;
  applyPaymentCallback(
    input: {
      eventId: string;
      paymentId: string;
      orderId: string;
      provider: string;
      status: 'SUCCEEDED' | 'FAILED';
      providerReference?: string;
      errorCode?: string;
    }
  ): Promise<void>;
}
