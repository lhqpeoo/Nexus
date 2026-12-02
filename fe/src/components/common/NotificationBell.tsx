import { useEffect, useRef, useState } from 'react';
import { useNotification } from '../../features/notifications/context/NotificationContext';
import { tailwindClasses } from '../../styles/tailwind-variants';
import { Icon } from './primitives';
import { navigateToPath } from '../ui/RouterShim';
import { complaintNotificationPath } from '../../features/reputation/services/complaint-notification-path';

const timeFormatter = new Intl.DateTimeFormat('vi-VN', {
  day: '2-digit',
  month: '2-digit',
  year: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
});

function formatTime(value: string): string {
  return timeFormatter.format(new Date(value));
}

export function NotificationBell({ active = false }: { active?: boolean }) {
  const { notifications, unreadCount, loading, error, pendingIds, markAsRead, markAllRead } = useNotification();
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (event: PointerEvent) => {
      if (event.target instanceof Node && !root.current?.contains(event.target)) setOpen(false);
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpen(false);
    };
    document.addEventListener('pointerdown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [open]);

  return (
    <div ref={root} className="relative">
      <button
        type="button"
        onClick={() => {
          const nextOpen = !open;
          setOpen(nextOpen);
        }}
        className={`relative grid h-10 w-10 place-items-center rounded-lg transition focus-visible:outline-2 focus-visible:outline-emerald-600 ${
          active ? 'bg-emerald-50 text-emerald-700' : 'text-slate-600 hover:bg-slate-100'
        }`}
        aria-label={unreadCount ? `Thông báo, ${unreadCount} chưa đọc` : 'Thông báo'}
        aria-expanded={open}
        aria-controls="notifications-dropdown"
      >
        <Icon name="bell" size={18} />
        {unreadCount > 0 && (
          <span className={tailwindClasses('header-count-badge')} aria-hidden="true">
            {unreadCount > 99 ? '99+' : unreadCount}
          </span>
        )}
      </button>
      {open && (
        <section
          id="notifications-dropdown"
          aria-label="Danh sách thông báo"
          className="absolute right-0 top-full z-[60] mt-3 w-[min(360px,calc(100vw-24px))] overflow-hidden rounded-xl border border-slate-200 bg-white shadow-xl"
        >
          <header className="flex items-center justify-between border-b border-slate-100 px-4 py-3">
            <div>
              <h2 className="text-sm font-bold text-slate-900">Thông báo</h2>
              <p className="text-xs text-slate-500">{unreadCount} chưa đọc</p>
            </div>
            <button
              type="button"
              onClick={() => void markAllRead()}
              disabled={unreadCount === 0 || loading}
              className="text-xs font-semibold text-emerald-700 hover:text-emerald-900 disabled:cursor-not-allowed disabled:opacity-50"
            >
              Đọc tất cả
            </button>
          </header>
          {error && <p role="alert" className="px-4 py-3 text-xs text-red-700">{error}</p>}
          {loading && notifications.length === 0 ? (
            <div role="status" aria-label="Đang tải thông báo" className="space-y-3 px-4 py-6">
              <span className="mx-auto block h-5 w-5 animate-spin rounded-full border-2 border-emerald-600 border-t-transparent" />
              <p className="text-center text-sm text-slate-500">Đang tải thông báo…</p>
            </div>
          ) : notifications.length === 0 ? (
            <p className="px-4 py-8 text-center text-sm text-slate-500">Không có thông báo nào</p>
          ) : (
            <ul className="max-h-[min(65vh,440px)] divide-y divide-slate-100 overflow-y-auto">
              {notifications.map(notification => {
                const pending = pendingIds.includes(notification.notificationId);
                const receiptLink = notification.notificationType === 'INVOICE'
                  ? notification.content.match(/\/receipts\/[a-f\d]{8}(?:-[a-f\d]{4}){3}-[a-f\d]{12}(?![a-f\d-])/i)?.[0]
                  : undefined;
                return (
                  <li key={notification.notificationId}>
                    <button
                      type="button"
                      disabled={pending}
                      onClick={() => {
                        if (!notification.readAt) void markAsRead(notification.notificationId);
                        const complaintPath = complaintNotificationPath(notification);
                        if (complaintPath) {
                          navigateToPath(complaintPath);
                          setOpen(false);
                          return;
                        }
                        if (
                          notification.notificationType === 'ChatMessageReceived' ||
                          notification.relatedEntityType === 'CHAT_CONVERSATION'
                        ) {
                          window.dispatchEvent(new CustomEvent('nexus:open-chat'));
                          setOpen(false);
                          return;
                        }
                        if (
                          notification.relatedEntityType === 'AUCTION' &&
                          notification.relatedEntityId &&
                          /^[1-9]\d{0,18}$/.test(notification.relatedEntityId)
                        ) {
                          window.location.hash = `#/buyer/auctions/${encodeURIComponent(notification.relatedEntityId)}`;
                          setOpen(false);
                        }
                      }}
                      className={`w-full px-4 py-3 text-left transition hover:bg-slate-50 disabled:opacity-60 ${
                        notification.readAt ? '' : 'bg-emerald-50/60'
                      }`}
                    >
                      <span className="flex items-start gap-2">
                        {!notification.readAt && <span className="mt-1.5 h-2 w-2 shrink-0 rounded-full bg-red-500" aria-hidden="true" />}
                        <span className="min-w-0 flex-1">
                          <span className="block truncate text-sm font-semibold text-slate-900">{notification.title}</span>
                          <span className="mt-1 block line-clamp-2 text-xs leading-5 text-slate-600">{notification.content}</span>
                          <time dateTime={notification.createdAt} className="mt-1.5 block text-[10px] text-slate-400">
                            {formatTime(notification.createdAt)}
                          </time>
                        </span>
                        {pending && <span role="status" className="text-[10px] text-slate-400">Đang cập nhật…</span>}
                      </span>
                    </button>
                    {receiptLink && (
                      <a
                        href={receiptLink}
                        onClick={() => {
                          if (!notification.readAt) void markAsRead(notification.notificationId);
                        }}
                        className="block px-4 pb-3 text-xs font-semibold text-emerald-700 underline"
                      >
                        Xem / in biên nhận →
                      </a>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
        </section>
      )}
    </div>
  );
}
