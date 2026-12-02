import { ApiError, request } from '../../../api/client';
import { getAccessToken, refreshSession } from '../../../api/api-client';
import type { Notification, NotificationEnvelope } from '../types/notification-types';

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function invalidResponse(): never {
  throw new ApiError(502, 'INVALID_NOTIFICATION_RESPONSE', 'Dữ liệu thông báo không hợp lệ.');
}

function mapNotification(value: unknown): Notification {
  if (!isRecord(value)) return invalidResponse();
  const { notificationId, title, content, notificationType, relatedEntityType, relatedEntityId, readAt, createdAt } = value;
  if (
    typeof notificationId !== 'string' ||
    !/^[1-9]\d{0,18}$/.test(notificationId) ||
    typeof title !== 'string' ||
    typeof content !== 'string' ||
    typeof notificationType !== 'string' ||
    (relatedEntityType !== null && relatedEntityType !== undefined && typeof relatedEntityType !== 'string') ||
    (relatedEntityId !== null && relatedEntityId !== undefined && typeof relatedEntityId !== 'string') ||
    (readAt !== null && (typeof readAt !== 'string' || !Number.isFinite(Date.parse(readAt)))) ||
    typeof createdAt !== 'string' ||
    !Number.isFinite(Date.parse(createdAt))
  ) return invalidResponse();
  return {
    notificationId, title, content, notificationType,
    relatedEntityType: relatedEntityType ?? null,
    relatedEntityId: relatedEntityId ?? null,
    readAt, createdAt,
  };
}

function mapEnvelope<T>(value: unknown, mapData: (data: unknown) => T): T {
  if (!isRecord(value) || !('data' in value)) return invalidResponse();
  return mapData(value.data);
}

export const notificationService = {
  async list(signal: AbortSignal): Promise<Notification[]> {
    const response = await request<NotificationEnvelope<unknown>>('/notifications', { signal }, true);
    return mapEnvelope(response, data => {
      if (!Array.isArray(data)) return invalidResponse();
      return data.map(mapNotification);
    });
  },

  async markRead(notificationId: string, signal: AbortSignal): Promise<Notification> {
    const response = await request<NotificationEnvelope<unknown>>(
      `/notifications/${encodeURIComponent(notificationId)}/read`,
      { method: 'PATCH', body: '{}' , signal },
      true,
    );
    return mapEnvelope(response, mapNotification);
  },

  async markAllRead(signal: AbortSignal): Promise<number> {
    const response = await request<NotificationEnvelope<unknown>>(
      '/notifications/read-all',
      { method: 'PATCH', body: '{}', signal },
      true,
    );
    return mapEnvelope(response, data => {
      if (!isRecord(data) || typeof data.updatedCount !== 'number' ||
        !Number.isSafeInteger(data.updatedCount) || data.updatedCount < 0) return invalidResponse();
      return data.updatedCount;
    });
  },

  async subscribeRealtime(signal: AbortSignal, onRefresh: () => void): Promise<void> {
    let retryDelay = 1000;
    while (!signal.aborted) {
      try {
        if (!getAccessToken()) await refreshSession();
        await connectNotificationStream(signal, onRefresh);
      } catch (cause) {
        if (signal.aborted) return;
        if (cause instanceof ApiError && cause.status === 401) {
          await refreshSession();
          continue;
        }
        if (cause instanceof ApiError && cause.status >= 400 && cause.status < 500) throw cause;
      }
      await delay(retryDelay, signal);
      retryDelay = Math.min(retryDelay * 2, 10_000);
    }
  },
};

function connectNotificationStream(signal: AbortSignal, onRefresh: () => void): Promise<void> {
  const token = getAccessToken();
  if (!token) return Promise.reject(new ApiError(401, 'AUTH_REQUIRED', 'Vui lòng đăng nhập lại.'));
  const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
  const socket = new WebSocket(`${protocol}//${window.location.host}/api/v1/buyer/auctions/stream`);

  return new Promise((resolve, reject) => {
    let completed = false;
    const cleanup = () => {
      signal.removeEventListener('abort', abort);
      socket.removeEventListener('open', open);
      socket.removeEventListener('message', message);
      socket.removeEventListener('close', close);
      socket.removeEventListener('error', error);
    };
    const finish = (cause?: unknown) => {
      if (completed) return;
      completed = true;
      cleanup();
      socket.close();
      if (cause) reject(cause);
      else resolve();
    };
    const abort = () => finish();
    const open = () => {
      socket.send(JSON.stringify({ type: 'notifications:subscribe', accessToken: token }));
    };
    const message = (event: MessageEvent<string>) => {
      let payload: unknown;
      try {
        payload = JSON.parse(event.data);
      } catch {
        finish(new ApiError(502, 'INVALID_NOTIFICATION_UPDATE', 'Dữ liệu cập nhật thông báo không hợp lệ.'));
        return;
      }
      if (!isRecord(payload)) return;
      if (payload.type === 'error') {
        finish(new ApiError(
          typeof payload.statusCode === 'number' ? payload.statusCode : 503,
          typeof payload.code === 'string' ? payload.code : 'NOTIFICATION_STREAM_FAILED',
          typeof payload.message === 'string' ? payload.message : 'Luồng thông báo không khả dụng.',
        ));
        return;
      }
      if (payload.type === 'notification:refresh') onRefresh();
    };
    const close = () => finish();
    const error = () => finish();

    signal.addEventListener('abort', abort, { once: true });
    socket.addEventListener('open', open);
    socket.addEventListener('message', message);
    socket.addEventListener('close', close);
    socket.addEventListener('error', error);
    if (signal.aborted) abort();
  });
}

function delay(milliseconds: number, signal: AbortSignal): Promise<void> {
  return new Promise(resolve => {
    const finish = () => {
      window.clearTimeout(timeout);
      signal.removeEventListener('abort', finish);
      resolve();
    };
    const timeout = window.setTimeout(finish, milliseconds);
    signal.addEventListener('abort', finish, { once: true });
    if (signal.aborted) finish();
  });
}
