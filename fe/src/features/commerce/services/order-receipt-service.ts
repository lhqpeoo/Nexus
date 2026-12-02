import { request } from '../../../api/client';
import type { OrderReceiptSummary, ReceiptDocument } from '../types/order-receipt-types';
export const orderReceiptService = {
  forOrder(orderId:string,signal?:AbortSignal) {
    return request<OrderReceiptSummary>(`/admin/orders/${encodeURIComponent(orderId)}/receipt`,{signal},true);
  },
  receipt(id:string,signal?:AbortSignal) { return request<ReceiptDocument>(`/receipts/${encodeURIComponent(id)}`,{signal},true); },
};
