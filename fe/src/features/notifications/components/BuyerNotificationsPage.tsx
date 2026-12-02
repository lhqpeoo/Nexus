import { useMemo, useState } from 'react';
import { Icon } from '../../../components/common/primitives';
import { navigateToPath } from '../../../components/ui/RouterShim';
import { triggerOpenChat } from '../../chat/utils/chat-trigger';
import { useNotifications } from '../context/NotificationContext';
import type { Notification } from '../types/notification-types';
import { vietnamDateTime } from '../../../utils/date-time';

type NotificationCategory = 'ALL' | 'ORDER' | 'AUCTION' | 'CHAT' | 'SYSTEM';

function classifyNotification(type: string): Exclude<NotificationCategory, 'ALL'> {
  const upper = (type || '').toUpperCase();
  if (upper.includes('CHAT') || upper.includes('MESSAGE')) return 'CHAT';
  if (upper.includes('AUCTION') || upper.includes('BID') || upper.includes('OUTBID')) return 'AUCTION';
  if (
    upper.includes('ORDER') ||
    upper.includes('PAYMENT') ||
    upper.includes('SHIP') ||
    upper.includes('REFUND') ||
    upper.includes('DELIVER')
  ) {
    return 'ORDER';
  }
  return 'SYSTEM';
}

const CATEGORY_META: Record<
  Exclude<NotificationCategory, 'ALL'>,
  { label: string; badgeCls: string; icon: 'bag' | 'gavel' | 'message' | 'bell' }
> = {
  ORDER: {
    label: 'Đơn hàng',
    badgeCls: 'bg-emerald-50 text-emerald-700 border border-emerald-200/70',
    icon: 'bag',
  },
  AUCTION: {
    label: 'Đấu giá',
    badgeCls: 'bg-amber-50 text-amber-800 border border-amber-200/70',
    icon: 'gavel',
  },
  CHAT: {
    label: 'Tin nhắn',
    badgeCls: 'bg-blue-50 text-blue-700 border border-blue-200/70',
    icon: 'message',
  },
  SYSTEM: {
    label: 'Hệ thống',
    badgeCls: 'bg-slate-100 text-slate-700 border border-slate-200/70',
    icon: 'bell',
  },
};

export function BuyerNotificationsPage() {
  const { notifications, unreadCount, loading, error, pendingIds, markAsRead, markAllRead } =
    useNotifications();
  const [searchQuery, setSearchQuery] = useState('');
  const [readFilter, setReadFilter] = useState<'ALL' | 'UNREAD'>('ALL');
  const [categoryFilter, setCategoryFilter] = useState<NotificationCategory>('ALL');
  const [markingAll, setMarkingAll] = useState(false);

  const filteredNotifications = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return notifications.filter((item) => {
      if (readFilter === 'UNREAD' && item.readAt !== null) return false;
      const cat = classifyNotification(item.notificationType);
      if (categoryFilter !== 'ALL' && cat !== categoryFilter) return false;
      if (q) {
        const hay = `${item.title} ${item.content}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [notifications, searchQuery, readFilter, categoryFilter]);

  const handleOpenNotification = async (item: Notification) => {
    if (item.readAt === null) {
      await markAsRead(item.notificationId);
    }
    const cat = classifyNotification(item.notificationType);
    if (cat === 'CHAT') {
      triggerOpenChat();
    } else if (cat === 'ORDER') {
      navigateToPath('/buyer/orders');
    } else if (cat === 'AUCTION') {
      if (item.relatedEntityType === 'AUCTION' && item.relatedEntityId &&
        /^[1-9]\d{0,18}$/.test(item.relatedEntityId)) {
        navigateToPath(`/buyer/auctions/${encodeURIComponent(item.relatedEntityId)}`);
      } else {
        navigateToPath('/buyer/my-auctions');
      }
    }
  };

  const handleMarkAll = async () => {
    if (unreadCount === 0 || markingAll) return;
    setMarkingAll(true);
    try {
      await markAllRead();
    } finally {
      setMarkingAll(false);
    }
  };

  return (
    <main className="mx-auto max-w-[1180px] space-y-6 p-4 pb-16 sm:p-6 lg:p-8">
      {/* Header */}
      <header className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <nav aria-label="Đường dẫn" className="mb-1 flex items-center gap-2 text-xs text-slate-400">
            <button
              type="button"
              onClick={() => navigateToPath('/buyer')}
              className="cursor-pointer transition hover:text-emerald-700"
            >
              Trang chủ
            </button>
            <span>/</span>
            <span className="font-medium text-slate-700">Thông báo</span>
          </nav>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">Thông báo của tôi</h1>
          <p className="mt-1 text-xs text-slate-500">
            Cập nhật trạng thái đơn hàng, phiên đấu giá, tin nhắn và ưu đãi mới nhất dành cho bạn.
          </p>
        </div>

        <button
          type="button"
          disabled={unreadCount === 0 || markingAll}
          onClick={() => void handleMarkAll()}
          className="inline-flex cursor-pointer items-center gap-2 self-start rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-2 text-xs font-semibold text-emerald-800 transition hover:bg-emerald-100 disabled:cursor-not-allowed disabled:opacity-50 sm:self-auto"
        >
          <Icon name="check" size={14} />
          <span>{markingAll ? 'Đang cập nhật...' : `Đánh dấu tất cả đã đọc (${unreadCount})`}</span>
        </button>
      </header>

      {/* Filters Card */}
      <section className="rounded-2xl border border-slate-200/80 bg-white shadow-2xs">
        <div className="flex flex-col gap-3 border-b border-slate-100 p-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="relative flex-1 max-w-md">
            <div className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400">
              <Icon name="search" size={14} />
            </div>
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Tìm theo tiêu đề hoặc nội dung thông báo..."
              className="w-full rounded-xl border border-slate-200 bg-slate-50/60 py-2 pl-9 pr-4 text-xs text-slate-800 placeholder-slate-400 outline-none focus:border-emerald-500 focus:bg-white"
            />
          </div>

          <div className="inline-flex rounded-xl border border-slate-200 bg-slate-50 p-1">
            <button
              type="button"
              onClick={() => setReadFilter('ALL')}
              className={`cursor-pointer rounded-lg px-3.5 py-1.5 text-xs font-semibold transition ${
                readFilter === 'ALL'
                  ? 'bg-emerald-700 text-white shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Tất cả ({notifications.length})
            </button>
            <button
              type="button"
              onClick={() => setReadFilter('UNREAD')}
              className={`cursor-pointer rounded-lg px-3.5 py-1.5 text-xs font-semibold transition ${
                readFilter === 'UNREAD'
                  ? 'bg-emerald-700 text-white shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Chưa đọc ({unreadCount})
            </button>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 px-4 py-3">
          {(
            [
              { key: 'ALL', label: 'Tất cả danh mục' },
              { key: 'ORDER', label: 'Đơn hàng' },
              { key: 'AUCTION', label: 'Đấu giá' },
              { key: 'CHAT', label: 'Tin nhắn' },
              { key: 'SYSTEM', label: 'Hệ thống' },
            ] as const
          ).map((cat) => (
            <button
              key={cat.key}
              type="button"
              onClick={() => setCategoryFilter(cat.key)}
              className={`cursor-pointer rounded-full px-3.5 py-1.5 text-xs font-semibold transition ${
                categoryFilter === cat.key
                  ? 'bg-emerald-50 text-emerald-800 ring-1 ring-emerald-500/40'
                  : 'bg-slate-50 text-slate-600 hover:bg-slate-100'
              }`}
            >
              {cat.label}
            </button>
          ))}
        </div>
      </section>

      {/* Notification List */}
      <section className="overflow-hidden rounded-2xl border border-slate-200/80 bg-white shadow-2xs">
        {error && (
          <div role="alert" className="border-b border-rose-200 bg-rose-50 px-5 py-3.5 text-xs font-medium text-rose-700">
            {error}
          </div>
        )}

        {loading && notifications.length === 0 ? (
          <div role="status" className="p-12 text-center text-xs text-slate-400">
            Đang tải thông báo...
          </div>
        ) : filteredNotifications.length === 0 ? (
          <div className="flex flex-col items-center justify-center gap-2 p-14 text-center">
            <div className="grid h-12 w-12 place-items-center rounded-2xl bg-emerald-50 text-emerald-700">
              <Icon name="bell" size={22} />
            </div>
            <p className="text-sm font-semibold text-slate-800">
              {readFilter === 'UNREAD'
                ? 'Bạn đã đọc hết tất cả thông báo'
                : 'Bạn chưa có thông báo nào'}
            </p>
            <p className="max-w-sm text-xs text-slate-400">
              Mọi cập nhật về đơn hàng, kết quả đấu giá và tin nhắn từ người bán sẽ xuất hiện tại đây.
            </p>
          </div>
        ) : (
          <ul className="divide-y divide-slate-100">
            {filteredNotifications.map((item) => {
              const cat = classifyNotification(item.notificationType);
              const meta = CATEGORY_META[cat];
              const isUnread = item.readAt === null;
              const isPending = pendingIds.includes(item.notificationId);

              return (
                <li
                  key={item.notificationId}
                  className={`flex items-start gap-4 p-4 transition sm:px-5 ${
                    isUnread ? 'bg-emerald-50/35 hover:bg-emerald-50/60' : 'bg-white hover:bg-slate-50/70'
                  }`}
                >
                  <div
                    className={`mt-0.5 grid h-10 w-10 shrink-0 place-items-center rounded-xl ${
                      isUnread
                        ? 'bg-emerald-700 text-white shadow-xs'
                        : 'bg-slate-100 text-slate-500'
                    }`}
                  >
                    <Icon name={meta.icon} size={17} />
                  </div>

                  <div
                    role="button"
                    tabIndex={0}
                    onClick={() => void handleOpenNotification(item)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        void handleOpenNotification(item);
                      }
                    }}
                    className="min-w-0 flex-1 cursor-pointer"
                  >
                    <div className="flex flex-wrap items-center gap-2">
                      <span className={`rounded-full px-2 py-0.5 text-[10.5px] font-semibold ${meta.badgeCls}`}>
                        {meta.label}
                      </span>
                      {isUnread && (
                        <span className="inline-flex items-center gap-1 text-[10.5px] font-bold text-emerald-700">
                          <span className="h-1.5 w-1.5 rounded-full bg-emerald-600" />
                          Mới
                        </span>
                      )}
                      <span className="ml-auto text-[11px] text-slate-400">
                        {vietnamDateTime(item.createdAt)}
                      </span>
                    </div>
                    <h2 className={`mt-1.5 text-sm ${isUnread ? 'font-bold text-slate-900' : 'font-semibold text-slate-700'}`}>
                      {item.title}
                    </h2>
                    <p className="mt-1 text-xs leading-relaxed text-slate-600">{item.content}</p>
                  </div>

                  {isUnread && (
                    <button
                      type="button"
                      disabled={isPending}
                      onClick={() => void markAsRead(item.notificationId)}
                      className="shrink-0 cursor-pointer rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-[11px] font-semibold text-slate-600 transition hover:border-emerald-400 hover:text-emerald-700 disabled:opacity-50"
                    >
                      {isPending ? '...' : 'Đã đọc'}
                    </button>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </section>
    </main>
  );
}
