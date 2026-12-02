import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { ApiError } from '../../../api/client';
import { useAuth } from '../../../context/AuthContext';
import { toast } from 'sonner';
import { notificationService } from '../services/notification-service';
import type { Notification } from '../types/notification-types';

type NotificationToastType = 'success' | 'info' | 'error';

function showNotificationToast(
  title: string,
  content: string,
  type: NotificationToastType,
  notificationId?: string,
): void {
  const message = (
    <div className="max-w-[280px]">
      <p className="font-semibold">{title}</p>
      <p className="mt-1 text-sm opacity-80">{content}</p>
    </div>
  );
  const options = {
    duration: 5000,
    position: 'top-right' as const,
    ...(notificationId ? { id: `notification-${notificationId}` } : {}),
  };
  if (type === 'success') toast.success(message, options);
  else if (type === 'error') toast.error(message, options);
  else toast.info(message, options);
}

function toastTypeFor(notificationType: string): NotificationToastType {
  const type = notificationType.toUpperCase();
  if (/ERROR|FAILED|REJECT|CANCEL/.test(type)) return 'error';
  if (/SUCCESS|COMPLETED|APPROVED|PAID/.test(type)) return 'success';
  return 'info';
}

export interface NotificationContextValue {
  notifications: Notification[];
  unreadCount: number;
  loading: boolean;
  error: string;
  pendingIds: string[];
  addLocalNotification: (input: Pick<Notification, 'title' | 'content' | 'notificationType'>) => void;
  markAsRead: (notificationId: string) => Promise<boolean>;
  markRead: (notificationId: string) => Promise<boolean>;
  markAllRead: () => Promise<boolean>;
  clearNotifications: () => void;
}

const NotificationContext = createContext<NotificationContextValue | null>(null);

function localStorageKey(userId: string): string {
  return `nexus.notifications.local:${encodeURIComponent(userId)}`;
}

function isLocalNotification(value: unknown): value is Notification {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const notification = value as Partial<Notification>;
  return typeof notification.notificationId === 'string'
    && notification.notificationId.startsWith('local-')
    && typeof notification.title === 'string'
    && typeof notification.content === 'string'
    && typeof notification.notificationType === 'string'
    && (notification.readAt === null || (typeof notification.readAt === 'string' && Number.isFinite(Date.parse(notification.readAt))))
    && typeof notification.createdAt === 'string'
    && Number.isFinite(Date.parse(notification.createdAt));
}

function readLocalNotifications(userId: string): Notification[] {
  const raw = window.localStorage.getItem(localStorageKey(userId));
  if (raw === null) return [];
  const parsed: unknown = JSON.parse(raw);
  if (!Array.isArray(parsed) || !parsed.every(isLocalNotification)) {
    throw new Error('Dữ liệu thông báo cục bộ không hợp lệ.');
  }
  return parsed;
}

function saveLocalNotifications(userId: string, notifications: Notification[]): void {
  window.localStorage.setItem(localStorageKey(userId), JSON.stringify(
    notifications.filter(notification => notification.notificationId.startsWith('local-')),
  ));
}

function errorMessage(error: unknown): string {
  if (error instanceof ApiError) return error.message;
  return error instanceof Error ? error.message : 'Không tải được thông báo.';
}

function NotificationSession({
  userId,
  realtimeEnabled,
  children,
}: {
  userId: string | null;
  realtimeEnabled: boolean;
  children: ReactNode;
}) {
  const [notifications, setNotifications] = useState<Notification[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [pendingIds, setPendingIds] = useState<string[]>([]);
  const activeRequest = useRef<AbortController | null>(null);
  const requests = useRef(new Map<string, AbortController>());
  const knownNotificationIds = useRef(new Set<string>());
  const hasLoadedNotifications = useRef(false);
  const sessionCleared = useRef(false);

  const reload = useCallback(async () => {
    if (!userId || sessionCleared.current) {
      setNotifications([]);
      setLoading(false);
      setError('');
      return;
    }
    activeRequest.current?.abort();
    const controller = new AbortController();
    activeRequest.current = controller;
    setLoading(true);
    setError('');
    try {
      const result = await notificationService.list(controller.signal);
      if (!controller.signal.aborted) {
        const local = readLocalNotifications(userId);
        const nextNotifications = [...local, ...result];
        if (hasLoadedNotifications.current) {
          for (const notification of nextNotifications) {
            if (!knownNotificationIds.current.has(notification.notificationId) && notification.readAt === null) {
              showNotificationToast(
                notification.title,
                notification.content,
                toastTypeFor(notification.notificationType),
                notification.notificationId,
              );
            }
          }
        }
        knownNotificationIds.current = new Set(nextNotifications.map(notification => notification.notificationId));
        hasLoadedNotifications.current = true;
        setNotifications(nextNotifications);
      }
    } catch (reason) {
      if (!controller.signal.aborted) {
        const message = errorMessage(reason);
        setError(message);
        toast.error(message);
      }
    } finally {
      if (!controller.signal.aborted) setLoading(false);
    }
  }, [userId]);

  const clearNotifications = useCallback(() => {
    sessionCleared.current = true;
    activeRequest.current?.abort();
    for (const request of requests.current.values()) request.abort();
    requests.current.clear();
    if (userId) {
      try {
        window.localStorage.removeItem(localStorageKey(userId));
      } catch (reason) {
        console.error('Could not clear local notification cache during logout:', reason);
      }
    }
    setNotifications([]);
    setPendingIds([]);
    setLoading(false);
    setError('');
    knownNotificationIds.current.clear();
    hasLoadedNotifications.current = false;
  }, [userId]);

  useEffect(() => {
    sessionCleared.current = false;
    setNotifications([]);
    setPendingIds([]);
    setError('');
    if (userId) void reload();
    else setLoading(false);

    window.addEventListener('nexus:logout', clearNotifications);
    return () => {
      window.removeEventListener('nexus:logout', clearNotifications);
      activeRequest.current?.abort();
      for (const request of requests.current.values()) request.abort();
      requests.current.clear();
    };
  }, [userId, reload, clearNotifications]);

  useEffect(() => {
    if (!userId || !realtimeEnabled) return;
    const controller = new AbortController();
    void notificationService.subscribeRealtime(controller.signal, () => void reload())
      .catch(reason => {
        if (!controller.signal.aborted) {
          const message = errorMessage(reason);
          setError(message);
          toast.error(message);
        }
      });
    return () => controller.abort();
  }, [userId, realtimeEnabled, reload]);

  const markRead = useCallback(async (notificationId: string): Promise<boolean> => {
    if (!userId || requests.current.has(notificationId)) return false;
    const notification = notifications.find(item => item.notificationId === notificationId);
    if (!notification || notification.readAt !== null) return Boolean(notification);
    const optimisticReadAt = new Date().toISOString();
    const optimisticNotifications = notifications.map(item =>
      item.notificationId === notificationId ? { ...item, readAt: optimisticReadAt } : item,
    );
    setNotifications(optimisticNotifications);
    if (notificationId.startsWith('local-')) {
      try {
        saveLocalNotifications(userId, optimisticNotifications);
      } catch (reason) {
        const message = errorMessage(reason);
        setNotifications(notifications);
        setError(message);
        toast.error(message);
        return false;
      }
      showNotificationToast('Đã cập nhật thông báo', notification.title, 'success');
      return true;
    }
    const controller = new AbortController();
    requests.current.set(notificationId, controller);
    setPendingIds(current => [...current, notificationId]);
    setError('');
    try {
      const updated = await notificationService.markRead(notificationId, controller.signal);
      if (controller.signal.aborted) return false;
      setNotifications(current => current.map(item =>
        item.notificationId === updated.notificationId ? updated : item,
      ));
      showNotificationToast('Đã cập nhật thông báo', notification.title, 'success');
      return true;
    } catch (reason) {
      if (!controller.signal.aborted) {
        const message = errorMessage(reason);
        setNotifications(current => current.map(item =>
          item.notificationId === notificationId && item.readAt === optimisticReadAt
            ? notification
            : item,
        ));
        setError(message);
        toast.error(message);
      }
      return false;
    } finally {
      if (requests.current.get(notificationId) === controller) {
        requests.current.delete(notificationId);
        setPendingIds(current => current.filter(id => id !== notificationId));
      }
    }
  }, [userId, notifications]);

  const addLocalNotification = useCallback((input: Pick<Notification, 'title' | 'content' | 'notificationType'>) => {
    if (!userId) return;
    const notification: Notification = {
      ...input,
      notificationId: `local-${Date.now()}-${Math.random().toString(36).slice(2)}`,
      readAt: null,
      createdAt: new Date().toISOString(),
    };
    try {
      saveLocalNotifications(userId, [notification, ...notifications]);
      setNotifications(current => [notification, ...current]);
      knownNotificationIds.current.add(notification.notificationId);
      showNotificationToast(notification.title, notification.content, toastTypeFor(notification.notificationType));
      setError('');
    } catch (reason) {
      const message = errorMessage(reason);
      setError(message);
      toast.error(message);
    }
  }, [userId, notifications]);

  const markAllRead = useCallback(async (): Promise<boolean> => {
    if (!userId || loading || pendingIds.length > 0) return false;
    const controller = new AbortController();
    activeRequest.current?.abort();
    activeRequest.current = controller;
    setLoading(true);
    setError('');
    try {
      await notificationService.markAllRead(controller.signal);
      if (controller.signal.aborted) return false;
      const readAt = new Date().toISOString();
      const updated = notifications.map(item => item.readAt ? item : { ...item, readAt });
      saveLocalNotifications(userId, updated);
      setNotifications(updated);
      return true;
    } catch (reason) {
      if (!controller.signal.aborted) {
        const message = errorMessage(reason);
        setError(message);
        toast.error(message);
      }
      return false;
    } finally {
      if (!controller.signal.aborted) setLoading(false);
    }
  }, [userId, loading, pendingIds.length, notifications]);

  const unreadCount = notifications.reduce((count, item) => count + (item.readAt === null ? 1 : 0), 0);
  const value = useMemo(() => ({
    notifications,
    unreadCount,
    loading,
    error,
    pendingIds,
    addLocalNotification,
    markAsRead: markRead,
    markRead,
    markAllRead,
    clearNotifications,
  }), [notifications, unreadCount, loading, error, pendingIds, addLocalNotification, markRead, markAllRead, clearNotifications]);

  return <NotificationContext.Provider value={value}>{children}</NotificationContext.Provider>;
}

export function NotificationProvider({ children }: { children: ReactNode }) {
  const { session } = useAuth();
  const userId = session?.user.id ?? null;
  const realtimeEnabled = session?.user.roles.some(role => role === 'BUYER' || role === 'SELLER' || role === 'SUPPORT') ?? false;
  return <NotificationSession
    key={userId ?? 'anonymous'}
    userId={userId}
    realtimeEnabled={realtimeEnabled}
  >{children}</NotificationSession>;
}

export function useNotification(): NotificationContextValue {
  const value = useContext(NotificationContext);
  if (!value) throw new Error('NotificationProvider required');
  return value;
}

export const useNotifications = useNotification;
