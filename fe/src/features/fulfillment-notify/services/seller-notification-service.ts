import { apiClient, ApiError, getAccessToken, refreshSession } from '../../../api/api-client';
import type { NotificationPage, NotificationPreference, NotificationQuery, NotificationSettings, NotificationSummary, SellerNotification } from '../types/seller-notification-types';
interface Envelope<T> { data: T }
const base = '/seller/notifications';
export const sellerNotificationService = {
  async list(params: NotificationQuery, signal?: AbortSignal) {
    return (await apiClient.get<Envelope<NotificationPage>>(base, { params, signal })).data.data;
  },
  async detail(id: string, signal?: AbortSignal) {
    return (await apiClient.get<Envelope<SellerNotification>>(`${base}/${encodeURIComponent(id)}`, { signal })).data.data;
  },
  async summary(signal?: AbortSignal) { return (await apiClient.get<Envelope<NotificationSummary>>(`${base}/summary`, { signal })).data.data; },
  async read(id?: string) {
    return (await apiClient.patch<Envelope<NotificationSummary>>(id ? `${base}/${encodeURIComponent(id)}/read` : `${base}/read-all`, {})).data.data;
  },
  async settings(signal?: AbortSignal) { return (await apiClient.get<Envelope<NotificationSettings>>(`${base}/preferences`, { signal })).data.data; },
  async saveSettings(preferences: NotificationPreference[]) {
    return (await apiClient.put<Envelope<NotificationSettings>>(`${base}/preferences`, { preferences })).data.data;
  },
};

function wait(ms: number, signal: AbortSignal) {
  return new Promise<void>(resolve => {
    if (signal.aborted) return resolve();
    const finish = () => { clearTimeout(timer); signal.removeEventListener('abort', finish); resolve(); };
    const timer = setTimeout(finish, ms);
    signal.addEventListener('abort', finish, { once: true });
  });
}
export async function streamSellerNotifications(signal: AbortSignal, onUpdate: (value: NotificationSummary) => void, onConnected: (connected: boolean) => void) {
  let retry = 1000, refreshed = false;
  while (!signal.aborted) {
    try {
      const token = getAccessToken();
      const response = await fetch(`/api/v1${base}/events`, { signal, credentials: 'same-origin',
        headers: { Accept: 'text/event-stream', 'X-Nexus-Request': '1', ...(token ? { Authorization: `Bearer ${token}` } : {}) } });
      if (response.status === 401) {
        if (refreshed) throw new ApiError(401, 'NOTIFICATION_SESSION_INVALID', 'Phiên đăng nhập không còn hợp lệ. Vui lòng đăng nhập lại.');
        refreshed = true; await refreshSession(); continue;
      }
      if (response.status === 403) throw new ApiError(403, 'NOTIFICATION_FORBIDDEN', 'Bạn chưa được cấp quyền xem thông báo Seller.');
      if (!response.ok || !response.body || !response.headers.get('Content-Type')?.toLowerCase().includes('text/event-stream')) throw new Error('Kết nối thông báo bị gián đoạn.');
      const reader = response.body.getReader(), decoder = new TextDecoder();
      let buffer = '';
      onConnected(true); retry = 1000; refreshed = false;
      try {
        while (!signal.aborted) {
          const { done, value } = await reader.read();
          if (done) break;
          buffer += decoder.decode(value, { stream: true });
          if (buffer.length > 65536) throw new Error('Invalid stream');
          const messages = buffer.split(/\r?\n\r?\n/); buffer = messages.pop() ?? '';
          for (const message of messages) {
            if (!/^event: notifications:update$/m.test(message)) continue;
            const raw = message.match(/^data:\s*(.+)$/m)?.[1];
            const data = raw ? JSON.parse(raw) as Partial<NotificationSummary> : {};
            if (data && typeof data.version === 'string' && Number.isInteger(data.unreadCount) && Number.isInteger(data.totalItems)
              && data.unreadCount! >= 0 && data.totalItems! >= data.unreadCount!) onUpdate(data as NotificationSummary);
          }
        }
      } finally { await reader.cancel().catch(() => undefined); reader.releaseLock(); }
    } catch (error) {
      if (signal.aborted) return;
      if (error instanceof ApiError && (error.status === 401 || error.status === 403)) { onConnected(false); throw error; }
    }
    if (!signal.aborted) onConnected(false);
    await wait(retry, signal); retry = Math.min(retry * 2, 30_000);
  }
}
