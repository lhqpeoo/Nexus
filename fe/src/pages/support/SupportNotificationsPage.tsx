import { AdminWorkspaceHeader } from '../../components/shared/AdminWorkspaceHeader';
import { Icon } from '../../components/common/primitives';
import { navigateToPath } from '../../components/ui/RouterShim';
import { useNotifications } from '../../features/notifications/context/NotificationContext';
import type { Notification } from '../../features/notifications/types/notification-types';
import { complaintNotificationPath } from '../../features/reputation/services/complaint-notification-path';
import { vietnamDateTime } from '../../utils/date-time';

export function SupportNotificationsPage() {
  const { notifications, unreadCount, loading, error, pendingIds, markAsRead, markAllRead } = useNotifications();

  function open(item: Notification) {
    if (!item.readAt) void markAsRead(item.notificationId);
    const path = complaintNotificationPath(item);
    if (path) navigateToPath(path);
  }

  return (
    <section className="mx-auto max-w-[1500px] space-y-5">
      <AdminWorkspaceHeader section="Tài khoản" title="Trung tâm thông báo" description="Xem các cập nhật dành cho bộ phận hỗ trợ.">
        <button type="button" disabled={!unreadCount || loading} onClick={() => void markAllRead()}
          className="rounded-lg bg-emerald-700 px-4 py-2 text-xs font-semibold text-white disabled:opacity-50">
          Đánh dấu tất cả đã đọc
        </button>
      </AdminWorkspaceHeader>
      {error && <p role="alert" className="text-sm text-rose-700">{error}</p>}
      <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
        {loading && !notifications.length ? <p role="status" className="p-6 text-sm text-slate-500">Đang tải thông báo…</p>
          : notifications.length === 0 ? <p className="p-6 text-sm text-slate-500">Chưa có thông báo.</p>
          : <ul className="divide-y divide-slate-100">
            {notifications.map(item => (
              <li key={item.notificationId}>
                <button type="button" disabled={pendingIds.includes(item.notificationId)} onClick={() => open(item)}
                  className={`flex w-full items-start gap-3 p-4 text-left transition-colors hover:bg-slate-50 ${item.readAt ? '' : 'bg-emerald-50/60'}`}>
                  <span className="grid size-9 shrink-0 place-items-center rounded-lg bg-emerald-100 text-emerald-800">
                    <Icon name={item.relatedEntityType === 'ORDER_COMPLAINT' ? 'alert' : 'bell'} size={17} />
                  </span>
                  <span className="min-w-0">
                    <strong className="block text-sm text-slate-900">{item.title}</strong>
                    <span className="mt-1 block break-words text-xs text-slate-600">{item.content}</span>
                    <time dateTime={item.createdAt} className="mt-1 block text-xs text-slate-500">{vietnamDateTime(item.createdAt)}</time>
                  </span>
                </button>
              </li>
            ))}
          </ul>}
      </div>
    </section>
  );
}
