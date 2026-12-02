import type { Address, AddressPayload, PaymentMethod, ShippingMethod } from './checkout-types';

export const emptyAddress: AddressPayload = {
  recipientName: '',
  phone: '',
  addressLine: '',
  ward: '',
  district: '',
  province: '',
  postalCode: '',
  country: 'Vietnam',
  ghnProvinceId: null,
  ghnDistrictId: null,
  ghnWardCode: null,
  isDefault: false,
};

export const methods: { value: PaymentMethod; label: string; detail: string }[] = [
  { value: 'COD', label: 'Thanh toán khi nhận hàng', detail: 'Thanh toán trực tiếp cho đơn vị giao hàng.' },
  { value: 'VNPAY', label: 'VNPAY', detail: 'Tích hợp cổng đang chờ cấu hình merchant.' },
  { value: 'MOMO', label: 'MoMo', detail: 'Tích hợp cổng đang chờ cấu hình merchant.' },
  { value: 'STRIPE', label: 'Thẻ / Stripe', detail: 'Tích hợp cổng đang chờ cấu hình merchant.' },
  { value: 'VIETQR', label: 'Chuyển khoản VietQR', detail: 'Quét mã QR để chuyển khoản; đơn hàng được xác nhận sau khi nhận webhook thanh toán.' },
];

export const shippingMethods: { value: ShippingMethod; label: string; fee: number; detail: string }[] = [
  { value: 'GHN', label: 'Giao Hàng Nhanh (GHN)', fee: 30000, detail: 'Dự kiến giao nhanh toàn quốc.' },
  { value: 'GHTK', label: 'Giao Hàng Tiết Kiệm (GHTK)', fee: 0, detail: 'Lựa chọn tiết kiệm cho đơn hàng.' },
];

export function validateCheckoutData(input: {
  addressId: string;
  addresses: Address[];
  items: Array<{ skuId: string; quantity: number }>;
  paymentMethod: PaymentMethod;
  shippingMethod: ShippingMethod;
}): string | null {
  if (!input.addresses.some(address => address.addressId === input.addressId)) return 'Vui lòng chọn địa chỉ giao hàng hợp lệ.';
  if (!methods.some(method => method.value === input.paymentMethod)) return 'Vui lòng chọn phương thức thanh toán hợp lệ.';
  if (!shippingMethods.some(method => method.value === input.shippingMethod)) return 'Vui lòng chọn đơn vị vận chuyển hợp lệ.';
  if (input.items.length === 0 || input.items.some(item => !item.skuId.trim() || !Number.isInteger(item.quantity) || item.quantity < 1 || item.quantity > 99)) {
    return 'Thông tin sản phẩm trong giỏ hàng không hợp lệ. Vui lòng tải lại giỏ hàng.';
  }
  return null;
}
