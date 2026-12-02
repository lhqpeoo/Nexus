import { useMemo, useState } from 'react';
import { Icon } from '../../components/common/primitives';
import { navigateToPath } from '../../components/ui/RouterShim';
import { useNotifications } from '../../features/notifications/context/NotificationContext';
import type { Notification } from '../../features/notifications/types/notification-types';
import { complaintNotificationPath } from '../../features/reputation/services/complaint-notification-path';
import { vietnamDateTime } from '../../utils/date-time';

type CategoryFilter = 'ALL' | 'ORDER' | 'AUCTION' | 'CHAT' | 'SYSTEM';

function classifyNotification(item: Notification): Exclude<CategoryFilter, 'ALL'> {
  const type = (item.notificationType || '').toUpperCase();
  if (type.includes('CHAT') || type.includes('MESSAGE')) return 'CHAT';
  if (type.includes('AUCTION') || type.includes('BID') || type.includes('OUTBID')) return 'AUCTION';
  if (
    type.includes('ORDER') ||
    type.includes('PAYMENT') ||
    type.includes('SHIP') ||
    type.includes('DELIVER') ||
    type.includes('REFUND')
  ) {
    return 'ORDER';
  }
  return 'SYSTEM';
}

const CATEGORY_META: Record<
  Exclude<CategoryFilter, 'ALL'>,
  { label: string; badgeCls: string; iconBg: string }
> = {
  ORDER: {
    label: 'Đơn hàng',
    badgeCls: 'bg-emerald-50 text-emerald-700 border-emerald-200/70',
    iconBg: 'bg-emerald-50 text-emerald-700',
  },
  AUCTION: {
    label: 'Đấu giá',
    badgeCls: 'bg-amber-50 text-amber-800 border-amber-200/70',
    iconBg: 'bg-amber-50 text-amber-700',
  },
  CHAT: {
    label: 'Tin nhắn',
    badgeCls: 'bg-blue-50 text-blue-700 border-blue-200/70',
    iconBg: 'bg-blue-50 text-blue-700',
  },
  SYSTEM: {
    label: 'Hệ thống',
    badgeCls: 'bg-slate-100 text-slate-600 border-slate-200/70',
    iconBg: 'bg-slate-100 text-slate-600',
  },
};

export function BuyerNotificationsPage() {
  const { notifications, unreadCount, loading, error, pendingIds, markAsRead, markAllRead } =
    useNotifications();
  const [readFilter, setReadFilter] = useState<'ALL' | 'UNREAD'>('ALL');
  const [categoryFilter, setCategoryFilter] = useState<CategoryFilter>('ALL');
  const [searchQuery, setSearchQuery] = useState('');
  const [markingAll, setMarkingAll] = useState(false);

  const filtered = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return notifications.filter((item) => {
      if (readFilter === 'UNREAD' && item.readAt !== null) return false;
      if (categoryFilter !== 'ALL' && classifyNotification(item) !== categoryFilter) return false;
      if (q) {
        const haystack = `${item.title} ${item.content}`.toLowerCase();
        if (!haystack.includes(q)) return false;
      }
      return true;
    });
  }, [notifications, readFilter, categoryFilter, searchQuery]);

  const handleOpenNotification = async (item: Notification) => {
    if (item.readAt === null) {
      await markAsRead(item.notificationId);
    }
    const complaintPath = complaintNotificationPath(item);
    if (complaintPath) {
      navigateToPath(complaintPath);
      return;
    }
    const cat = classifyNotification(item);
    if (cat === 'CHAT') {
      window.dispatchEvent(new CustomEvent('nexus:open-chat', { detail: {} }));
      return;
    }
    if (cat === 'AUCTION') {
      navigateToPath(item.notificationType === 'AUCTION_WON'
        ? '/buyer/auctions?tab=ended&result=WON'
        : '/buyer/auctions?tab=following');
      return;
    }
    if (cat === 'ORDER') {
      navigateToPath('/buyer/orders');
    }
  };

  const handleMarkAll = async () => {
    if (markingAll || unreadCount === 0) return;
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
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <div className="flex items-center gap-2 text-xs text-slate-400 mb-1">
            <button
              type="button"
              onClick={() => navigateToPath('/buyer')}
              className="hover:text-emerald-700 cursor-pointer"
            >
              Trang chủ
            </button>
            <span>/</span>
            <span className="font-medium text-slate-700">Thông báo</span>
          </div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">Thông báo của tôi</h1>
          <p className="mt-1 text-xs text-slate-500">
            Cập nhật trạng thái đơn hàng, phiên đấu giá, tin nhắn và thông tin tài khoản.
          </p>
        </div>

        <button
          type="button"
          disabled={unreadCount === 0 || markingAll}
          onClick={() => void handleMarkAll()}
          className="inline-flex items-center gap-2 self-start rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-2 text-xs font-semibold text-emerald-800 transition-colors hover:bg-emerald-100 disabled:opacity-45 cursor-pointer sm:self-auto"
        >
          <Icon name="check" size={14} />
          <span>{markingAll ? 'Đang cập nhật...' : 'Đánh dấu tất cả đã đọc'}</span>
        </button>
      </div>

      {/* Filter & Search Card */}
      <div className="rounded-2xl border border-slate-200/80 bg-white shadow-2xs">
        <div className="flex flex-col gap-3 border-b border-slate-100 p-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="relative flex-1 max-w-md">
            <div className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400">
              <Icon name="search" size={14} />
            </div>
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Tìm theo nội dung thông báo..."
              className="w-full rounded-xl border border-slate-200 bg-slate-50/60 py-2 pl-9 pr-3 text-xs text-slate-800 placeholder-slate-400 focus:border-emerald-500 focus:bg-white focus:outline-none"
            />
          </div>

          <div className="inline-flex rounded-xl border border-slate-200/80 bg-slate-50 p-1 text-xs">
            <button
              type="button"
              onClick={() => setReadFilter('ALL')}
              className={`rounded-lg px-3 py-1.5 font-semibold transition-colors cursor-pointer ${
                readFilter === 'ALL'
                  ? 'bg-white text-emerald-700 shadow-2xs'
                  : 'text-slate-500 hover:text-slate-800'
              }`}
            >
              Tất cả ({notifications.length})
            </button>
            <button
              type="button"
              onClick={() => setReadFilter('UNREAD')}
              className={`rounded-lg px-3 py-1.5 font-semibold transition-colors cursor-pointer ${
                readFilter === 'UNREAD'
                  ? 'bg-white text-emerald-700 shadow-2xs'
                  : 'text-slate-500 hover:text-slate-800'
              }`}
            >
              Chưa đọc ({unreadCount})
            </button>
          </div>
        </div>

        {/* Category Pills */}
        <div className="flex flex-wrap items-center gap-2 px-4 py-3 text-xs">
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
              className={`rounded-full px-3 py-1.5 font-medium transition-colors cursor-pointer ${
                categoryFilter === cat.key
                  ? 'bg-emerald-700 text-white'
                  : 'bg-slate-100 text-slate-600 hover:bg-slate-200/70'
              }`}
            >
              {cat.label}
            </button>
          ))}
        </div>
      </div>

      {/* Notification List */}
      <div className="overflow-hidden rounded-2xl border border-slate-200/80 bg-white shadow-2xs">
        {error && (
          <div className="border-b border-rose-200 bg-rose-50 px-5 py-3.5 text-xs font-medium text-rose-700">
            {error}
          </div>
        )}

        {loading && notifications.length === 0 ? (
          <div className="py-16 text-center text-xs text-slate-400">Đang tải thông báo...</div>
        ) : filtered.length === 0 ? (
          <div className="flex flex-col items-center justify-center gap-2 py-16 text-center text-slate-400">
            <div className="flex h-12 w-12 items-center justify-center rounded-full bg-slate-100 text-slate-400">
              <Icon name="bell" size={22} />
            </div>
            <p className="text-sm font-semibold text-slate-700">Bạn chưa có thông báo nào</p>
            <p className="text-xs text-slate-400">
              Khi có cập nhật mới về đơn hàng, đấu giá hoặc tin nhắn, thông báo sẽ hiển thị tại đây.
            </p>
          </div>
        ) : (
          <ul className="divide-y divide-slate-100">
            {filtered.map((item) => {
              const cat = classifyNotification(item);
              const meta = CATEGORY_META[cat];
              const isUnread = item.readAt === null;
              const isBusy = pendingIds.includes(item.notificationId);

              return (
                <li
                  key={item.notificationId}
                  onClick={() => void handleOpenNotification(item)}
                  className={`flex cursor-pointer items-start gap-4 px-5 py-4 transition-colors hover:bg-slate-50/80 ${
                    isUnread ? 'bg-emerald-50/30' : 'bg-white'
                  }`}
                >
                  <div
                    className={`mt-0.5 flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${meta.iconBg}`}
                  >
                    <Icon
                      name={
                        cat === 'ORDER'
                          ? 'bag'
                          : cat === 'AUCTION'
                            ? 'gavel'
                            : cat === 'CHAT'
                              ? 'message'
                              : 'bell'
                      }
                      size={18}
                    />
                  </div>

                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span
                        className={`rounded-full border px-2 py-0.5 text-[10.5px] font-semibold ${meta.badgeCls}`}
                      >
                        {meta.label}
                      </span>
                      <span className="text-[11px] text-slate-400">
                        {vietnamDateTime(item.createdAt)}
                      </span>
                      {isUnread && (
                        <span className="inline-flex items-center gap-1 text-[10.5px] font-semibold text-emerald-700">
                          <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
                          Mới
                        </span>
                      )}
                    </div>
                    <h3
                      className={`text-sm ${
                        isUnread ? 'font-bold text-slate-900' : 'font-semibold text-slate-700'
                      }`}
                    >
                      {item.title}
                    </h3>
                    <p className="text-xs leading-relaxed text-slate-600">{item.content}</p>
                  </div>

                  <div className="shrink-0 self-center" onClick={(e) => e.stopPropagation()}>
                    {isUnread ? (
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => void markAsRead(item.notificationId)}
                        className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-[11px] font-semibold text-slate-600 hover:border-emerald-300 hover:text-emerald-700 disabled:opacity-45 cursor-pointer"
                      >
                        {isBusy ? 'Đang lưu...' : 'Đánh dấu đã đọc'}
                      </button>
                    ) : (
                      <span className="text-[11px] text-slate-400">Đã đọc</span>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </main>
  );
}
