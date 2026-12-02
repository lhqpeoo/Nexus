import { request } from '../../../api/client';
import type { ApiEnvelope } from '../../checkout/types/checkout-types';

export const complaintStatusLabels = {
  OPEN: 'Chờ tiếp nhận',
  IN_PROGRESS: 'Đang xử lý',
  WAITING_SELLER: 'Chờ người bán phản hồi',
  SELLER_RESPONDED: 'Người bán đã phản hồi',
  RESOLVED: 'Đã có kết quả',
} as const;

export type ComplaintStatus = keyof typeof complaintStatusLabels;

export interface OrderComplaint {
  id: string;
  code: string;
  orderCode: string;
  subject: string;
  description: string;
  status: ComplaintStatus;
  createdAt: string;
  updatedAt: string;
  requesterName: string;
  sellerName: string;
  assigneeName: string | null;
  assignedToMe: boolean;
  resolution: string | null;
  allowReceiptConfirmation: boolean | null;
  sellerReply: { agrees: boolean; message: string } | null;
  sellerResponseDueAt: string | null;
  sellerAtFault: boolean | null;
  buyerImageIds: string[];
  sellerImageIds: string[];
}

export interface SellerViolation {
  id: string;
  complaintCode: string;
  orderCode: string;
  sellerName: string;
  sellerUsername: string;
  subject: string;
  decisionSource: 'SELLER_ACCEPTED' | 'SUPPORT_REVIEW' | 'SUPPORT_TIMEOUT';
  decidedBy: string;
  monthlyNumber: number;
  penaltyPoints: number;
  scoreBefore: number;
  scoreAfter: number;
  createdAt: string;
  buyerImageIds: string[];
  sellerImageIds: string[];
}

const supportPath = '/support/order-complaints';

function evidenceForm(fields: Record<string, string>, photos: File[]) {
  const form = new FormData();
  for (const [name, value] of Object.entries(fields)) form.set(name, value);
  for (const image of photos) form.append('photos', image);
  return form;
}

export const orderComplaintService = {
  async listForBuyer(signal?: AbortSignal) {
    const response = await request<ApiEnvelope<OrderComplaint[]>>('/buyer/order-complaints', { signal }, true);
    return response.data;
  },
  async create(orderId: string, details: { subject: string; description: string }, photos: File[]) {
    const response = await request<ApiEnvelope<{ id: string; code: string }>>(
      `/buyer/orders/${encodeURIComponent(orderId)}/complaint`,
      { method: 'POST', body: evidenceForm(details, photos) }, true,
    );
    return response.data;
  },
  async listForSupport(page: number, status: ComplaintStatus | '', signal?: AbortSignal, id?: string) {
    const query = new URLSearchParams({ page: String(page) });
    if (status) query.set('status', status);
    if (id) query.set('id', id);
    const response = await request<ApiEnvelope<{ items: OrderComplaint[]; hasNext: boolean }>>(
      `${supportPath}?${query}`, { signal }, true,
    );
    return response.data;
  },
  forward(id: string) {
    return request<void>(`${supportPath}/${id}/forward`, { method: 'POST' }, true);
  },
  async listForSeller(page: number, signal?: AbortSignal, id?: string) {
    const query = new URLSearchParams({ page: String(page) });
    if (id) query.set('id', id);
    const response = await request<ApiEnvelope<{ items: OrderComplaint[]; hasNext: boolean }>>(
      `/seller/order-complaints?${query}`, { signal }, true,
    );
    return response.data;
  },
  respond(id: string, agrees: boolean, message: string, photos: File[]) {
    return request<void>(`/seller/order-complaints/${id}/respond`, {
      method: 'POST', body: evidenceForm({ agrees: String(agrees), message }, photos),
    }, true);
  },
  resolve(id: string, resolution: string, sellerAtFault: boolean, allowReceiptConfirmation: boolean, timeoutReason?: string) {
    return request<void>(`${supportPath}/${id}/resolve`, {
      method: 'POST', body: JSON.stringify({ resolution, sellerAtFault, allowReceiptConfirmation, timeoutReason }),
    }, true);
  },
  async listViolations(month: string, seller: string, page: number, signal?: AbortSignal) {
    const query = new URLSearchParams({ month, seller, page: String(page) });
    const response = await request<ApiEnvelope<{ items: SellerViolation[]; hasNext: boolean }>>(
      `/admin/seller-violations?${query}`, { signal }, true,
    );
    return response.data;
  },
};
