export type PaymentMethod = 'COD' | 'VNPAY' | 'MOMO' | 'STRIPE' | 'VIETQR';
export type ShippingMethod = 'GHN' | 'GHTK';

export interface Address {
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
  isDefault: boolean;
  createdAt: string;
}

export interface GhnProvince {
  provinceId: number;
  provinceName: string;
}

export interface GhnDistrict {
  districtId: number;
  districtName: string;
}

export interface GhnWard {
  wardCode: string;
  wardName: string;
}

export type CheckoutAddress = Pick<
  Address,
  | 'addressId'
  | 'recipientName'
  | 'phone'
  | 'addressLine'
  | 'ward'
  | 'district'
  | 'province'
  | 'postalCode'
  | 'country'
>;

export interface AddressPayload {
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
  isDefault: boolean;
}

export interface CartLine {
  skuId: string;
  quantity: number;
  productName: string;
  skuCode: string;
  sellerName: string;
  unitPrice: number;
  imageUrl: string | null;
}

export interface CheckoutPayload {
  addressId: string;
  items: Array<Pick<CartLine, 'skuId' | 'quantity'>>;
  paymentMethod: PaymentMethod;
  shippingMethod: ShippingMethod;
}

export interface BuyerOrderItem {
  orderItemId?: string;
  skuId?: string;
  productId?: string | null;
  productName: string;
  quantity: number;
  unitPrice: number;
  lineSubtotal?: number;
  imageUrl?: string | null;
}

export interface Order {
  orderId: string;
  orderCode: string;
  status: string;
  paymentStatus: string;
  paymentId: string;
  paymentMethod: PaymentMethod | 'NOT_SELECTED';
  shippingMethod: ShippingMethod;
  createdAt: string;
  subtotal: number;
  shippingFee: number;
  totalAmount: number;
  sellerName?: string;
  shippingAddress?: CheckoutAddress;
  trackingCode?: string;
  shipmentStatus?: string;
  estimatedDeliveryDate?: string;
  buyerConfirmedAt?: string;
  buyerReceiptBlocked?: boolean;
  buyerRatingScore?: number;
  buyerRatingComment?: string;
  buyerRatingImageIds?: string[];
  items?: BuyerOrderItem[];
}

export interface ApiEnvelope<T> {
  statusCode: number;
  message: string;
  data: T;
  timestamp: string;
  traceId: string;
}

export interface ShippingQuote {
  subtotal: number;
  shippingFee: number;
  totalAmount: number;
  currency: 'VND';
  shippingMethod: ShippingMethod;
}

export interface VietQrPayment {
  orderId: string;
  orderIds: string[];
  paymentId: string;
  amount: number;
  currency: 'VND';
  bankName: string;
  accountNumber: string;
  accountName: string;
  transferContent: string;
  qrCode: string;
  qrUrl: string;
  expiresAt: string | null;
}

export interface VietQrPaymentStatus {
  orderId: string;
  status: 'PENDING' | 'SUCCEEDED' | 'PAID' | 'FAILED' | 'EXPIRED' | 'REVIEW';
  amount: number;
  paidAt: string | null;
  expiresAt: string | null;
}

export interface CheckoutResult {
  orders: Order[];
  status: 'PENDING_PAYMENT';
}
