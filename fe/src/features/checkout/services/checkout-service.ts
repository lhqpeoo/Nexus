import { request } from '../../../api/client';
import type { OrderDateFilter, OrderSort, OrderStatusFilter } from '../types/buyer-order-presentation';
import type {
  Address,
  AddressPayload,
  ApiEnvelope,
  CheckoutPayload,
  CheckoutResult,
  GhnDistrict,
  GhnProvince,
  GhnWard,
  Order,
  ShippingQuote,
  VietQrPayment,
  VietQrPaymentStatus,
} from '../types/checkout-types';

export const checkoutService = {
  async getGhnProvinces(signal?: AbortSignal): Promise<GhnProvince[]> {
    const response = await request<ApiEnvelope<GhnProvince[]>>('/shipping/ghn/provinces', { method: 'GET', signal });
    return response.data;
  },

  async getGhnDistricts(provinceId: number, signal?: AbortSignal): Promise<GhnDistrict[]> {
    const response = await request<ApiEnvelope<GhnDistrict[]>>(
      `/shipping/ghn/districts?provinceId=${encodeURIComponent(provinceId)}`,
      { method: 'GET', signal },
    );
    return response.data;
  },

  async getGhnWards(districtId: number, signal?: AbortSignal): Promise<GhnWard[]> {
    const response = await request<ApiEnvelope<GhnWard[]>>(
      `/shipping/ghn/wards?districtId=${encodeURIComponent(districtId)}`,
      { method: 'GET', signal },
    );
    return response.data;
  },

  async cancelOrder(orderId: string, reason: string, signal?: AbortSignal): Promise<void> {
    await request(`/orders/${encodeURIComponent(orderId)}/cancel`, { method: 'POST', body: JSON.stringify({ reason }), signal }, true);
  },
  async listAddresses(signal?: AbortSignal): Promise<Address[]> {
    const response = await request<ApiEnvelope<Address[]>>('/addresses', { method: 'GET', signal }, true);
    return response.data;
  },

  async createAddress(payload: AddressPayload): Promise<Address> {
    const response = await request<ApiEnvelope<Address>>('/addresses', {
      method: 'POST',
      body: JSON.stringify(payload),
    }, true);
    return response.data;
  },

  async updateAddress(addressId: string, payload: AddressPayload): Promise<Address> {
    const response = await request<ApiEnvelope<Address>>(`/addresses/${encodeURIComponent(addressId)}`, {
      method: 'PUT',
      body: JSON.stringify(payload),
    }, true);
    return response.data;
  },

  async deleteAddress(addressId: string): Promise<void> {
    await request<ApiEnvelope<{ deleted: true }>>(`/addresses/${encodeURIComponent(addressId)}`, {
      method: 'DELETE',
      body: '{}',
    }, true);
  },

  async calculateShipping(payload: Pick<CheckoutPayload, 'addressId' | 'items' | 'shippingMethod'>, signal?: AbortSignal): Promise<ShippingQuote> {
    const response = await request<ApiEnvelope<ShippingQuote>>('/shipping/calculate', {
      method: 'POST',
      body: JSON.stringify(payload),
      signal,
    }, true);
    return response.data;
  },

  async createOrder(payload: CheckoutPayload, idempotencyKey: string, signal?: AbortSignal): Promise<CheckoutResult> {
    const response = await request<ApiEnvelope<CheckoutResult>>('/orders/checkout', {
      method: 'POST',
      headers: { 'Idempotency-Key': idempotencyKey },
      body: JSON.stringify(payload),
      signal,
    }, true);
    return response.data;
  },

  async getOrder(orderId: string, signal?: AbortSignal): Promise<Order> {
    const response = await request<ApiEnvelope<Order>>(`/orders/${encodeURIComponent(orderId)}`, {
      method: 'GET',
      signal,
    }, true);
    return response.data;
  },

  async listOrders(query: { page: number; status: OrderStatusFilter; search: string; period: OrderDateFilter; sort: OrderSort }, signal?: AbortSignal) {
    const params = new URLSearchParams({ ...query, page: String(query.page) });
    const response = await request<ApiEnvelope<{
      items: Order[]; counts: Record<OrderStatusFilter, number>; total: number; page: number; pageSize: number;
    }>>(`/orders?${params}`, { method: 'GET', signal }, true);
    return response.data;
  },

  async confirmReceipt(orderId: string): Promise<{ buyerConfirmedAt: string }> {
    const response = await request<ApiEnvelope<{ buyerConfirmedAt: string }>>(
      `/orders/${encodeURIComponent(orderId)}/confirm-receipt`, { method: 'POST' }, true,
    );
    return response.data;
  },

  async createVietQrPayment(orderIds: string[], signal?: AbortSignal): Promise<VietQrPayment> {
    const response = await request<ApiEnvelope<VietQrPayment>>('/payments/create-qr', {
      method: 'POST',
      body: JSON.stringify({ orderIds }),
      signal,
    }, true);
    return response.data;
  },

  async checkVietQrPayment(orderId: string, signal?: AbortSignal): Promise<VietQrPaymentStatus> {
    const response = await request<ApiEnvelope<VietQrPaymentStatus>>(
      `/payments/check-status/${encodeURIComponent(orderId)}`,
      { method: 'GET', signal },
      true,
    );
    return response.data;
  },

  async mockVietQrSuccess(orderId: string, signal?: AbortSignal): Promise<void> {
    await request<ApiEnvelope<{ accepted: true }>>('/payments/mock-success', {
      method: 'POST',
      body: JSON.stringify({ orderId }),
      signal,
    }, true);
  },
};
