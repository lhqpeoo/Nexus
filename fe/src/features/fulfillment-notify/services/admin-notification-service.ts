import { request } from '../../../api/client';

export interface AdminNotification {
  id: string;
  title: string;
  status: string | null;
  recipientName: string;
  createdAt: string;
  sentAt: string | null;
  canResend: boolean;
}

export interface AdminNotificationDetail extends AdminNotification {
  content: string;
  recipientEmail: string;
  attempts: { number: number; status: string; at: string | null }[];
}

export interface AdminNotificationPage {
  items: AdminNotification[];
  totalItems: number;
  page: number;
  pageSize: number;
}

export interface AdminAnnouncement {
  audience: 'ALL' | 'SELLERS' | 'USER';
  title: string;
  content: string;
}

export interface AdminNotificationRecipient {
  id: string;
  name: string;
  username: string;
}

const endpoint = '/admin/notifications';

export const adminNotificationService = {
  list(query: { search: string; status: string; page: number }, signal: AbortSignal) {
    const params = new URLSearchParams({ ...query, page: String(query.page) });
    return request<AdminNotificationPage>(`${endpoint}?${params}`, { signal, cache: 'no-store' }, true);
  },
  detail(id: string, signal: AbortSignal) {
    return request<AdminNotificationDetail>(`${endpoint}/${encodeURIComponent(id)}`, { signal, cache: 'no-store' }, true);
  },
  recipients(search: string, signal: AbortSignal) {
    return request<AdminNotificationRecipient[]>(`${endpoint}/recipients?${new URLSearchParams({ search })}`, { signal, cache: 'no-store' }, true);
  },
  broadcast(input: AdminAnnouncement & { recipientId?: string }, requestId: string) {
    return request<{ count: number }>(`${endpoint}/broadcast`, {
      method: 'POST', body: JSON.stringify({ ...input, requestId }),
    }, true);
  },
  resend(id: string, requestId: string) {
    return request<AdminNotificationDetail>(`${endpoint}/${encodeURIComponent(id)}/resend`, {
      method: 'POST', body: JSON.stringify({ requestId }),
    }, true);
  },
};
