import { request } from '../../../api/client';
import type { AdminOrderDetail, AdminOrderPage, AdminOrderQuery } from '../types/admin-order-types';

export const adminOrderService = {
  list(query: AdminOrderQuery, signal?: AbortSignal) {
    const params = new URLSearchParams();
    Object.entries(query).forEach(([key, value]) => { if (value !== '') params.set(key, String(value)); });
    return request<AdminOrderPage>(`/admin/orders?${params}`, { signal }, true);
  },
  detail(orderId: string, signal?: AbortSignal) {
    return request<AdminOrderDetail>(`/admin/orders/${encodeURIComponent(orderId)}`, { signal }, true);
  },
  cancel(orderId: string, input: { reason: string; version: string }, key: string, signal?: AbortSignal) {
    return request<{ orderId: string; status: string }>(`/admin/orders/${encodeURIComponent(orderId)}/cancel`, {
      method: 'POST', body: JSON.stringify(input), headers: { 'Idempotency-Key': key }, signal,
    }, true);
  },
};
