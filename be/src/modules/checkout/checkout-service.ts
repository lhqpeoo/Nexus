import { createHmac, timingSafeEqual } from 'node:crypto';
import { AppError } from '../../shared/errors.js';
import type {
  CalculateShippingFeeInput,
  CreateAddressInput,
  CreateOrderInput,
  PaymentCallbackInput,
  ShippingMethod,
} from './checkout-dto.js';
import type { Address, BuyerOrderPageQuery, CheckoutAddress, CheckoutOrder, CheckoutRepository, CheckoutResult, PricedCheckoutItem } from './checkout-types.js';
import type { GhnClient } from '../shipping/ghn-client.js';

export class CheckoutService {
  constructor(
    private readonly repository: CheckoutRepository,
    private readonly callbackSecret?: string,
    private readonly ghnClient?: GhnClient,
    private readonly ghnFromDistrictId?: number,
  ) {}

  listAddresses(userId: string): Promise<Address[]> {
    return this.repository.listAddresses(userId);
  }

  createAddress(userId: string, input: CreateAddressInput): Promise<Address> {
    return this.repository.createAddress(userId, input);
  }

  async updateAddress(userId: string, addressId: string, input: CreateAddressInput): Promise<Address> {
    const address = await this.repository.updateAddress(userId, addressId, input);
    if (!address) throw new AppError(404, 'ADDRESS_NOT_FOUND', 'Không tìm thấy địa chỉ giao hàng.');
    return address;
  }

  async deleteAddress(userId: string, addressId: string): Promise<{ deleted: true }> {
    if (!(await this.repository.deleteAddress(userId, addressId))) {
      throw new AppError(404, 'ADDRESS_NOT_FOUND', 'Không tìm thấy địa chỉ giao hàng.');
    }
    return { deleted: true };
  }

  async calculateShippingFee(userId: string, input: CalculateShippingFeeInput) {
    const address = await this.repository.getAddress(userId, input.addressId);
    if (!address) throw new AppError(404, 'ADDRESS_NOT_FOUND', 'Không tìm thấy địa chỉ giao hàng.');
    if (input.shippingMethod === 'GHN') this.assertGhnRecipientAddress(address);
    const items = await this.getValidItems(input.items);
    const { fee: shippingFee } = await this.quoteShippingFee(items, address, input.shippingMethod);
    const subtotal = items.reduce((sum, item) => sum + item.unitPrice * item.quantity, 0);
    return { subtotal, shippingFee, totalAmount: subtotal + shippingFee, currency: 'VND', shippingMethod: input.shippingMethod };
  }

  async createOrder(
    userId: string,
    idempotencyKey: string,
    input: CreateOrderInput
  ): Promise<CheckoutResult> {
    const existing = await this.repository.findOrdersByIdempotencyKey(userId, idempotencyKey);
    if (existing) return existing;
    const address = await this.repository.getAddress(userId, input.addressId);
    if (!address) throw new AppError(404, 'ADDRESS_NOT_FOUND', 'Không tìm thấy địa chỉ giao hàng.');
    if (input.shippingMethod === 'GHN') this.assertGhnRecipientAddress(address);
    const items = await this.getValidItems(input.items);
    const { fee: shippingFee } = await this.quoteShippingFee(items, address, input.shippingMethod);
    return this.repository.createOrders(
      userId,
      idempotencyKey,
      input.paymentMethod,
      input.shippingMethod,
      address,
      items,
      shippingFee,
    );
  }

  getOrder(userId: string, orderId: string): Promise<CheckoutOrder | null> {
    return this.repository.getOrder(userId, orderId);
  }

  listOrders(userId: string): Promise<CheckoutOrder[]> {
    return this.repository.listOrders(userId);
  }

  listOrderPage(userId: string, query: BuyerOrderPageQuery) {
    return this.repository.listOrderPage(userId, query);
  }

  confirmReceipt(userId: string, orderId: string) {
    return this.repository.confirmReceipt(userId, orderId);
  }

  hasCompletedPurchase(buyerId: string, orderId: string, productId: string): Promise<boolean> {
    return this.repository.hasCompletedPurchase(buyerId, orderId, productId);
  }

  private assertGhnRecipientAddress(address: CheckoutAddress) {
    if (!Number.isInteger(address.ghnDistrictId) || (address.ghnDistrictId ?? 0) <= 0 ||
      typeof address.ghnWardCode !== 'string' || !address.ghnWardCode.trim()) {
      throw new AppError(
        400,
        'GHN_RECIPIENT_ADDRESS_INCOMPLETE',
        'Địa chỉ nhận chưa có mã GHN quận/huyện hoặc phường/xã. Vui lòng chỉnh sửa địa chỉ, chọn lại đầy đủ tỉnh/thành, quận/huyện và phường/xã rồi đặt hàng.',
      );
    }
  }

  async applyPaymentCallback(input: PaymentCallbackInput, rawBody: Buffer, signature: string | undefined): Promise<void> {
    this.verifyPaymentCallbackSignature(rawBody, signature);
    await this.repository.applyPaymentCallback(input);
  }

  verifyPaymentCallbackSignature(rawBody: Buffer, signature: string | undefined): void {
    if (!this.callbackSecret) {
      throw new AppError(503, 'PAYMENT_CALLBACK_NOT_CONFIGURED', 'Callback thanh toán chưa được cấu hình.');
    }
    const expected = createHmac('sha256', this.callbackSecret).update(rawBody).digest();
    if (!signature || !/^[a-f\d]{64}$/i.test(signature)) {
      throw new AppError(401, 'PAYMENT_SIGNATURE_INVALID', 'Chữ ký callback thanh toán không hợp lệ.');
    }
    const received = Buffer.from(signature, 'hex');
    if (received.length !== expected.length || !timingSafeEqual(received, expected)) {
      throw new AppError(401, 'PAYMENT_SIGNATURE_INVALID', 'Chữ ký callback thanh toán không hợp lệ.');
    }
  }

  applyDevelopmentPayment(input: Omit<PaymentCallbackInput, 'status'>): Promise<void> {
    return this.repository.applyPaymentCallback({ ...input, status: 'SUCCEEDED' });
  }

  applyVerifiedProviderPayment(input: Omit<PaymentCallbackInput, 'status'>): Promise<void> {
    return this.repository.applyPaymentCallback({ ...input, status: 'SUCCEEDED' });
  }

  private async getValidItems(items: CreateOrderInput['items']): Promise<PricedCheckoutItem[]> {
    const pricedItems = await this.repository.getPricedItems(items);
    if (pricedItems.length !== items.length) {
      throw new AppError(400, 'CHECKOUT_ITEM_INVALID', 'Một hoặc nhiều sản phẩm không còn khả dụng.');
    }
    for (const item of pricedItems) {
      if (item.availableQuantity < item.quantity) {
        throw new AppError(409, 'INSUFFICIENT_STOCK', `Sản phẩm ${item.productName} không đủ tồn kho.`);
      }
      if (item.unitPrice < 0) {
        throw new AppError(409, 'CHECKOUT_PRICE_INVALID', 'Giá sản phẩm không hợp lệ.');
      }
    }
    return pricedItems;
  }

  async quoteShippingFee(
    items: PricedCheckoutItem[],
    address: CheckoutAddress,
    shippingMethod: ShippingMethod,
  ): Promise<{ fee: number; estimated: boolean }> {
    if (shippingMethod === 'GHN') this.assertGhnRecipientAddress(address);
    const fallback = { fee: this.repository.calculateShippingFee(items, shippingMethod), estimated: shippingMethod === 'GHN' };
    if (
      shippingMethod !== 'GHN' ||
      !this.ghnClient ||
      !this.ghnFromDistrictId ||
      address.ghnDistrictId == null ||
      !address.ghnWardCode
    ) {
      return fallback;
    }

    try {
      const services = await this.ghnClient.getAvailableServices(this.ghnFromDistrictId, address.ghnDistrictId);
      const service = services.find(candidate => candidate.serviceTypeId === 2) ?? services[0];
      if (!service) {
        console.error('[GHN Fee Fallback]', new Error('GHN returned no available services.'));
        return fallback;
      }
      const weight = items.reduce((total, item) => total + item.weightGrams * item.quantity, 0);
      const fee = await this.ghnClient.calculateShippingFee({
        service_id: service.serviceId,
        to_district_id: address.ghnDistrictId,
        to_ward_code: address.ghnWardCode,
        weight,
        insurance_value: 0,
      });
      return Number.isSafeInteger(fee) && fee >= 0 ? { fee, estimated: false } : fallback;
    } catch (err) {
      console.error('[GHN Fee Fallback]', err);
      return fallback;
    }
  }
}
