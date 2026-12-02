import { useEffect, useRef, useState, type FormEvent } from 'react';
import { toast } from 'sonner';
import { Icon } from '../../components/common/primitives';
import { Link, navigateToPath } from '../../components/ui/RouterShim';
import { AdminNotificationRecipientPicker } from '../../features/fulfillment-notify/components/AdminNotificationRecipientPicker';
import { adminNotificationService, type AdminAnnouncement, type AdminNotificationRecipient } from '../../features/fulfillment-notify/services/admin-notification-service';

const notificationsPath = '/admin/notifications';
const sendLabels = { USER: 'Gửi cho người đã chọn', SELLERS: 'Gửi cho người bán', ALL: 'Gửi cho tất cả tài khoản' };
const fieldClass = 'min-h-10 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-800 outline-none focus:border-emerald-500';
const outlineButton = 'inline-flex min-h-10 items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50';

export function AdminNotificationCreatePage() {
  const [announcement, setAnnouncement] = useState<AdminAnnouncement>({ audience: 'ALL', title: '', content: '' });
  const [recipient, setRecipient] = useState<AdminNotificationRecipient | null>(null);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState('');
  const requestId = useRef<string | null>(null);
  const pending = useRef(false);
  const mounted = useRef(false);
  const canSend = Boolean(announcement.title.trim() && announcement.content.trim() && (announcement.audience !== 'USER' || recipient));

  useEffect(() => {
    mounted.current = true;
    window.scrollTo(0, 0);
    return () => { mounted.current = false; };
  }, []);

  function updateAnnouncement(update: Partial<AdminAnnouncement>) {
    requestId.current = null;
    setAnnouncement(value => ({ ...value, ...update }));
  }

  function selectRecipient(value: AdminNotificationRecipient | null) {
    requestId.current = null;
    setRecipient(value);
  }

  async function send(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!canSend || pending.current) return;
    pending.current = true;
    setSending(true);
    setError('');
    try {
      requestId.current ??= crypto.randomUUID();
      const input = { ...announcement, recipientId: announcement.audience === 'USER' ? recipient?.id : undefined };
      const { count } = await adminNotificationService.broadcast(input, requestId.current);
      if (!count) toast.info('Nhóm đã chọn không có tài khoản đang hoạt động.');
      else if (announcement.audience === 'USER' && recipient) toast.success(`Đã gửi thông báo cho ${recipient.name}.`);
      else toast.success(`Đã gửi thông báo đến ${count.toLocaleString('vi-VN')} tài khoản.`);
      if (mounted.current) navigateToPath(notificationsPath, { replace: true });
    } catch (error) {
      if (mounted.current) setError(error instanceof Error ? error.message : 'Không thể gửi thông báo.');
    } finally {
      pending.current = false;
      if (mounted.current) setSending(false);
    }
  }

  return (
    <div className="mx-auto max-w-4xl space-y-5 pb-16 text-slate-800">
      <header className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <nav aria-label="Đường dẫn" className="text-xs text-slate-500">
            Tín nhiệm &amp; Thông báo / <Link to={notificationsPath} className="text-emerald-700 hover:underline">Thông báo</Link> / Tạo thông báo
          </nav>
          <h1 className="mt-2 text-2xl font-semibold text-slate-900">Tạo thông báo</h1>
        </div>
        <Link to={notificationsPath} className={outlineButton}>
          <span className="rotate-180"><Icon name="arrow" size={15} /></span> Quay lại danh sách
        </Link>
      </header>

      <form onSubmit={send} className="space-y-5 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6">
        <fieldset disabled={sending} className="grid gap-4 sm:grid-cols-2">
          <label className="grid min-w-0 gap-1.5 text-sm font-medium">Người nhận
            <select className={fieldClass} value={announcement.audience} onChange={event => {
              setRecipient(null);
              updateAnnouncement({ audience: event.target.value as AdminAnnouncement['audience'] });
            }}>
              <option value="ALL">Tất cả tài khoản đang hoạt động</option>
              <option value="USER">Một người nhận</option>
              <option value="SELLERS">Người bán đang hoạt động</option>
            </select>
          </label>
          <label className="grid min-w-0 gap-1.5 text-sm font-medium">
            <span>Tiêu đề <span aria-hidden="true" className="text-rose-600">*</span></span>
            <input className={fieldClass} value={announcement.title} onChange={event => updateAnnouncement({ title: event.target.value })} required maxLength={255} />
          </label>
          {announcement.audience === 'USER' && <AdminNotificationRecipientPicker value={recipient} onChange={selectRecipient} />}
          <label className="grid gap-1.5 text-sm font-medium sm:col-span-2">
            <span>Nội dung <span aria-hidden="true" className="text-rose-600">*</span></span>
            <textarea className={fieldClass} value={announcement.content} onChange={event => updateAnnouncement({ content: event.target.value })} required maxLength={2000} rows={5} />
          </label>
        </fieldset>
        {error && <p role="alert" className="rounded-xl bg-rose-50 p-3 text-sm text-rose-800">{error}</p>}
        <div className="flex flex-wrap justify-end gap-2 border-t border-slate-100 pt-4">
          <Link to={notificationsPath} className={outlineButton}>Hủy bỏ</Link>
          <button type="submit" disabled={sending || !canSend} className="min-h-10 rounded-xl bg-emerald-700 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-800 disabled:opacity-50">
            {sending ? 'Đang gửi…' : sendLabels[announcement.audience]}
          </button>
        </div>
      </form>
    </div>
  );
}
