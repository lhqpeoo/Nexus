import { useEffect, type ReactNode } from 'react';
import { Icon } from '../../components/common/primitives';
import { Link } from '../../components/ui/RouterShim';
import type { AdminNotificationDetail } from '../../features/fulfillment-notify/services/admin-notification-service';
import { vietnamDateTime } from '../../utils/date-time';

interface AdminNotificationDetailPageProps {
  notification?: AdminNotificationDetail;
  feedback: ReactNode;
  sending: boolean;
  onResend: (id: string) => void;
}

const statuses = new Map([['SENT', 'Đã gửi'], ['PENDING', 'Chờ gửi'], ['FAILED', 'Gửi thất bại']]);
const panel = 'rounded-2xl border border-slate-200 bg-white p-5 shadow-sm';

export const statusLabel = (status: string | null) => statuses.get(status ?? '') ?? (status || 'Chưa xác định');

export function StatusBadge({ status }: { status: string | null }) {
  const tone = status === 'SENT' ? 'bg-emerald-50 text-emerald-800' : status === 'FAILED' ? 'bg-rose-50 text-rose-800' : 'bg-slate-100 text-slate-700';
  return <span className={`inline-flex shrink-0 whitespace-nowrap rounded-full px-2.5 py-1 text-xs font-medium ${tone}`}>{statusLabel(status)}</span>;
}

export function AdminNotificationDetailPage({ notification, feedback, sending, onResend }: AdminNotificationDetailPageProps) {
  useEffect(() => { window.scrollTo(0, 0); }, []);

  return (
    <div className="mx-auto max-w-6xl space-y-5 pb-16 text-slate-800">
      <header className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <nav aria-label="Đường dẫn" className="text-xs text-slate-500">
            Tín nhiệm &amp; Thông báo / <Link to="/admin/notifications" className="text-emerald-700 hover:underline">Thông báo</Link>
          </nav>
          <h1 className="mt-2 text-2xl font-semibold">Chi tiết thông báo</h1>
        </div>
        <Link to="/admin/notifications" className="inline-flex min-h-10 items-center gap-2 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-medium hover:bg-slate-50">
          <span className="rotate-180"><Icon name="arrow" size={15} /></span> Quay lại danh sách
        </Link>
      </header>
      {feedback}
      {notification && <>
        <section className={panel}>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <StatusBadge status={notification.status} />
            {notification.canResend && <button type="button" disabled={sending} onClick={() => onResend(notification.id)}
              className="inline-flex min-h-10 items-center gap-2 rounded-xl bg-emerald-700 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-800 disabled:opacity-50">
              <Icon name="send" size={15} /> {sending ? 'Đang gửi…' : 'Gửi lại'}
            </button>}
          </div>
          <dl className="mt-4 grid gap-4 text-sm sm:grid-cols-2">
            <div><dt className="text-xs text-slate-500">Người nhận</dt><dd className="mt-1 break-words">{notification.recipientName}</dd></div>
            <div><dt className="text-xs text-slate-500">Email</dt><dd className="mt-1 break-words">{notification.recipientEmail}</dd></div>
            <div><dt className="text-xs text-slate-500">Thời gian tạo</dt><dd className="mt-1">{vietnamDateTime(notification.createdAt)}</dd></div>
            <div><dt className="text-xs text-slate-500">Lần gửi gần nhất</dt><dd className="mt-1">{notification.sentAt ? vietnamDateTime(notification.sentAt) : 'Chưa gửi'}</dd></div>
          </dl>
        </section>
        <section className={panel}>
          <h2 className="break-words text-base font-semibold">{notification.title}</h2>
          <p className="mt-3 whitespace-pre-wrap break-words text-sm leading-6 text-slate-600">{notification.content}</p>
        </section>
        <section className={panel}>
          <h2 className="text-sm font-semibold">Lịch sử gửi</h2>
          {notification.attempts.length ? (
            <ul className="mt-2 divide-y divide-slate-100">
              {notification.attempts.map(attempt => <li key={attempt.number} className="flex flex-wrap items-center justify-between gap-3 py-3 text-sm">
                <span>Lần {attempt.number} · {attempt.at ? vietnamDateTime(attempt.at) : 'Chưa ghi nhận thời gian'}</span>
                <StatusBadge status={attempt.status} />
              </li>)}
            </ul>
          ) : <p className="mt-2 text-sm text-slate-500">Chưa có bản ghi lần gửi.</p>}
        </section>
      </>}
    </div>
  );
}
