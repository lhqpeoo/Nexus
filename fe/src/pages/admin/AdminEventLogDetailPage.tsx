import { useEffect, useState } from 'react';
import { Icon } from '../../components/common/primitives';
import { Link } from '../../components/ui/RouterShim';
import { getNotificationEventLabel } from '../../features/fulfillment-notify/types/seller-notification-presentation';
import { adminService, type EventLogCategory, type EventLogItem, type EventLogSeverity } from '../../services/admin.service';
import { vietnamDateTime } from '../../utils/date-time';

const eventLabels = new Map([
  ['NotificationCreated', 'Tạo thông báo'],
  ['NotificationSent', 'Gửi thông báo'],
  ['NotificationFailed', 'Gửi thông báo thất bại'],
  ['AdminNotificationBroadcast', 'Phát thông báo trong ứng dụng'],
  ['AdminNotificationResent', 'Gửi lại thông báo trong ứng dụng'],
  ['OrderCreated', 'Tạo đơn hàng'],
  ['AuctionWon', 'Phiên đấu giá có người thắng'],
  ['AuctionFailed', 'Phiên đấu giá không có người thắng'],
  ['AuctionCancelled', 'Hủy phiên đấu giá'],
  ['AuctionUpdated', 'Cập nhật phiên đấu giá'],
  ['UserRegistered', 'Đăng ký tài khoản'],
  ['UserLoggedIn', 'Đăng nhập'],
  ['UserLoggedOut', 'Đăng xuất'],
  ['UserUpdated', 'Cập nhật tài khoản'],
  ['UserDeleted', 'Xóa tài khoản'],
  ['UserRoleSwitched', 'Chuyển vai trò'],
  ['UserEmailVerified', 'Xác minh email'],
  ['RoleCreated', 'Tạo vai trò'],
  ['RoleUpdated', 'Cập nhật vai trò'],
  ['RoleDeleted', 'Xóa vai trò'],
  ['CategoryCreated', 'Tạo danh mục'],
  ['CategoryUpdated', 'Cập nhật danh mục'],
  ['CategoryDeleted', 'Xóa danh mục'],
  ['CartItemAdded', 'Thêm sản phẩm vào giỏ hàng'],
  ['CartItemRemoved', 'Xóa sản phẩm khỏi giỏ hàng'],
  ['CartItemUpdated', 'Cập nhật giỏ hàng'],
  ['ShipmentOverrideApplied', 'Ghi đè trạng thái vận đơn'],
  ['ReputationAdjusted', 'Điều chỉnh điểm uy tín'],
  ['SystemHealthCheckFailed', 'Kiểm tra hệ thống thất bại'],
  ['PaymentCallbackRejected', 'Từ chối phản hồi thanh toán'],
  ['ProductPublished', 'Đăng bán sản phẩm'],
]);

const automaticOperatorLabels: Partial<Record<EventLogCategory, string>> = {
  Notification: 'Hệ thống thông báo',
  Auction: 'Hệ thống đấu giá',
  Order: 'Hệ thống đơn hàng',
  Cart: 'Hệ thống giỏ hàng',
  Product: 'Hệ thống sản phẩm',
  Shipping: 'Hệ thống vận chuyển',
  User: 'Hệ thống tài khoản',
};

export function formatEventName(action: string) {
  return eventLabels.get(action) ?? getNotificationEventLabel(action) ?? action;
}

export function formatEventOperator(event: EventLogItem) {
  const operator = event.operator?.trim();
  if (!operator || ['System', 'System Worker', 'System Automated'].includes(operator)) {
    return automaticOperatorLabels[event.type] ?? 'Hệ thống tự động';
  }
  return operator.replace(/^User #(?=\d+$)/, 'Tài khoản #');
}

const severityStyles: Record<EventLogSeverity, string> = {
  INFO: 'border-emerald-200 bg-emerald-50 text-emerald-700',
  WARNING: 'border-amber-200 bg-amber-50 text-amber-800',
  ERROR: 'border-rose-200 bg-rose-50 text-rose-700',
  CRITICAL: 'border-rose-700 bg-rose-600 text-white',
};

const severityLabels: Record<EventLogSeverity, string> = {
  INFO: 'Thông tin',
  WARNING: 'Cảnh báo',
  ERROR: 'Lỗi',
  CRITICAL: 'Nghiêm trọng',
};

const subjectLabels: Partial<Record<EventLogCategory, string>> = {
  Notification: 'Thông báo',
  Order: 'Đơn hàng',
  Auction: 'Phiên đấu giá',
  Product: 'Sản phẩm',
  Shipping: 'Vận chuyển',
  User: 'Tài khoản',
  Cart: 'Giỏ hàng',
};

export function EventSeverityBadge({ severity, label = severity }: { severity: EventLogSeverity; label?: string }) {
  return (
    <span className={`inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full border px-2.5 py-1 text-[11px] font-medium ${severityStyles[severity]}`}>
      <span aria-hidden="true" className="size-1.5 rounded-full bg-current" />{label}
    </span>
  );
}

interface AdminEventLogDetailPageProps {
  eventId: string;
}

const panel = 'min-w-0 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm';

export function AdminEventLogDetailPage({ eventId }: AdminEventLogDetailPageProps) {
  const [event, setEvent] = useState<EventLogItem>();
  const [error, setError] = useState('');
  const [attempt, setAttempt] = useState(0);

  useEffect(() => { window.scrollTo(0, 0); }, []);

  useEffect(() => {
    if (!eventId) return;
    const controller = new AbortController();
    setError('');
    void adminService.getEventLogDetail(eventId, controller.signal).then(result => {
      if (!controller.signal.aborted) setEvent(result);
    }).catch(reason => {
      if (!controller.signal.aborted) setError(reason instanceof Error ? reason.message : 'Không thể tải chi tiết sự kiện.');
    });
    return () => controller.abort();
  }, [eventId, attempt]);

  const title = event ? formatEventName(event.action) : 'Chi tiết sự kiện';
  const details = event ? [
    { label: 'Thời gian ghi nhận', value: vietnamDateTime(event.timestampIso, event.time) },
    { label: 'Người thực hiện', value: formatEventOperator(event) },
    { label: subjectLabels[event.type] ?? 'Thông tin liên quan', value: event.targetName },
    { label: event.type === 'Notification' ? 'Mã thông báo' : 'Mã tham chiếu', value: event.targetCode },
  ].filter(field => field.value) : [];
  const message = event?.message.trim();
  const showMessage = event && message
    && message.replace(/^Admin đã /i, '').replace(/\.$/, '').toLowerCase() !== title.toLowerCase()
    && message !== `${event.action} (${event.aggregateId})`;

  return (
    <div className="mx-auto max-w-6xl space-y-5 pb-16 text-slate-800">
      <header className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <nav aria-label="Đường dẫn" className="text-xs text-slate-500">
            Giám sát / <Link to="/admin/event-logs" className="text-emerald-700 hover:underline">Nhật ký sự kiện</Link>
            {eventId && <> / {eventId}</>}
          </nav>
          <h1 className="mt-2 text-2xl font-semibold text-slate-900">{title}</h1>
        </div>
        <Link to="/admin/event-logs" className="inline-flex min-h-10 items-center gap-2 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-medium hover:bg-slate-50">
          <span className="rotate-180"><Icon name="arrow" size={15} /></span> Quay lại danh sách
        </Link>
      </header>

      {!eventId ? <p role="alert" className={panel}>Thiếu mã nhật ký sự kiện.</p> : error ? (
        <div role="alert" className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-rose-50 p-4 text-sm text-rose-800">
          <p>{error}</p>
          <button type="button" onClick={() => setAttempt(value => value + 1)} className="font-semibold underline">Thử lại</button>
        </div>
      ) : !event ? <p role="status" className={panel}>Đang tải chi tiết sự kiện…</p> : (
        <section className={`${panel} space-y-4`}>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="text-sm font-semibold">Thông tin sự kiện</h2>
            <EventSeverityBadge severity={event.severity} label={severityLabels[event.severity]} />
          </div>
          <dl className="grid gap-5 sm:grid-cols-2">
            {details.map(({ label, value }) => <div key={label} className="min-w-0">
              <dt className="text-xs text-slate-500">{label}</dt>
              <dd className="mt-1 break-words text-sm">{value}</dd>
            </div>)}
          </dl>
          {showMessage && <p className="break-words border-t border-slate-100 pt-4 text-sm text-slate-600">{message}</p>}
        </section>
      )}
    </div>
  );
}
