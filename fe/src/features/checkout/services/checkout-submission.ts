import { ApiError } from '../../../api/client';
import type { CheckoutPayload, CheckoutResult } from '../types/checkout-types';
import { checkoutService } from './checkout-service';

export class CheckoutSubmission {
  private attempt?: { body: string; key: string };
  private flight?: Promise<CheckoutResult>;
  private confirmed?: CheckoutResult;
  submit(payload: CheckoutPayload, signal?: AbortSignal): Promise<CheckoutResult> {
    const body = JSON.stringify(payload);
    if (this.attempt && this.attempt.body !== body) {
      return Promise.reject(new Error('Yêu cầu trước chưa xác định kết quả. Hãy giữ nguyên thông tin để thử lại hoặc kiểm tra Đơn hàng của tôi.'));
    }
    if (this.confirmed) return Promise.resolve(this.confirmed);
    if (this.flight) return this.flight;
    this.attempt ??= { body, key: crypto.randomUUID() };
    this.flight = checkoutService.createOrder(payload, this.attempt.key, signal).then(result => {
      if (!Array.isArray(result?.orders) || !result.orders.length || result.orders.some(order => !order.orderId || !order.orderCode || !order.paymentId))
        throw new Error('Chưa nhận được xác nhận tạo đơn hợp lệ từ máy chủ. Vui lòng thử lại cùng yêu cầu.');
      this.confirmed = result;
      return result;
    }).catch(cause => {
      if (cause instanceof ApiError && cause.status >= 400 && cause.status < 500 && ![408,425,429].includes(cause.status)) this.attempt = undefined;
      throw cause;
    }).finally(() => { this.flight = undefined; });
    return this.flight;
  }
}
