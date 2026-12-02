import { useEffect, useRef, useState } from 'react';
import { Icon } from '../../components/common/primitives';
import { AdminRowAction } from '../../components/shared/AdminRowAction';
import { AdminWorkspaceHeader } from '../../components/shared/AdminWorkspaceHeader';
import { Pagination } from '../../components/ui/Pagination';
import { Link, navigateToPath } from '../../components/ui/RouterShim';
import { adminNotificationService, type AdminNotificationDetail, type AdminNotificationPage } from '../../features/fulfillment-notify/services/admin-notification-service';
import { useDebounce } from '../../hooks/use-debounce';
import { vietnamDateTime } from '../../utils/date-time';
import { AdminNotificationDetailPage, statusLabel, StatusBadge } from './AdminNotificationDetailPage';

const fieldClass = 'min-h-10 rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-800 outline-none focus:border-emerald-500';

export function AdminNotificationsPage({ detailId }: { detailId?: string }) {
  const [search, setSearch] = useState('');
  const debouncedSearch = useDebounce(search.trim());
  const [status, setStatus] = useState('');
  const [page, setPage] = useState(1);
  const [list, setList] = useState<AdminNotificationPage>();
  const [detail, setDetail] = useState<AdminNotificationDetail>();
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [revision, setRevision] = useState(0);
  const [notice, setNotice] = useState('');
  const [actionError, setActionError] = useState('');
  const [sending, setSending] = useState(false);
  const requestIds = useRef(new Map<string, string>());
  const pending = useRef(false);

  const reload = () => setRevision(value => value + 1);

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setLoadError('');
    const load = async () => {
      try {
        if (detailId !== undefined) {
          if (!detailId) throw new Error('Thiếu mã thông báo.');
          const result = await adminNotificationService.detail(detailId, controller.signal);
          if (!controller.signal.aborted) setDetail(result);
        } else {
          const result = await adminNotificationService.list({ search: debouncedSearch, status, page }, controller.signal);
          if (!controller.signal.aborted) setList(result);
        }
      } catch (error) {
        if (!controller.signal.aborted) setLoadError(error instanceof Error ? error.message : 'Không thể tải thông báo.');
      } finally {
        if (!controller.signal.aborted) setLoading(false);
      }
    };
    void load();
    return () => controller.abort();
  }, [detailId, debouncedSearch, status, page, revision]);

  async function resend(id: string) {
    if (pending.current) return;
    pending.current = true;
    setSending(true);
    setNotice('');
    setActionError('');
    try {
      const requestId = requestIds.current.get(id) ?? crypto.randomUUID();
      requestIds.current.set(id, requestId);
      await adminNotificationService.resend(id, requestId);
      requestIds.current.delete(id);
      setNotice('Đã gửi lại thông báo trong ứng dụng.');
      reload();
    } catch (error) {
      setActionError(error instanceof Error ? error.message : 'Không thể gửi thông báo.');
    } finally {
      pending.current = false;
      setSending(false);
    }
  }

  const feedback = <>
    {notice && <p role="status" className="rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-800">{notice}</p>}
    {actionError && <p role="alert" className="rounded-xl border border-rose-200 bg-rose-50 p-3 text-sm text-rose-800">{actionError}</p>}
  </>;
  const loadState = loading ? <p role="status" className="p-8 text-center text-sm text-slate-500">Đang tải thông báo…</p> : loadError ? (
    <div role="alert" className="flex flex-wrap items-center justify-between gap-3 p-4 text-sm text-rose-800">
      <p>{loadError}</p><button type="button" onClick={reload} className="font-semibold underline">Thử lại</button>
    </div>
  ) : null;

  if (detailId !== undefined) return (
    <AdminNotificationDetailPage
      key={detailId}
      notification={!loadState && detail?.id === detailId ? detail : undefined}
      feedback={<>{feedback}{loadState}</>}
      sending={sending}
      onResend={resend}
    />
  );

  return (
    <div className="space-y-5 pb-16">
      <AdminWorkspaceHeader section="Tín nhiệm & Thông báo" title="Thông báo" description="Xem lịch sử gửi và phát thông báo trong ứng dụng.">
        <Link to="/admin/notifications/create" className="inline-flex min-h-10 items-center gap-2 rounded-xl bg-emerald-700 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-800">
          <span aria-hidden="true">+</span> Tạo thông báo
        </Link>
      </AdminWorkspaceHeader>
      {feedback}

      <section aria-label="Bộ lọc thông báo" className="flex flex-wrap gap-3 rounded-2xl border border-slate-200 bg-white p-3">
        <input type="search" aria-label="Tìm thông báo" placeholder="Tìm theo tiêu đề, người nhận hoặc mã thông báo…" maxLength={150}
          className={`${fieldClass} w-full sm:min-w-56 sm:flex-1`} value={search}
          onChange={event => { setSearch(event.target.value); setPage(1); }} />
        <select aria-label="Trạng thái thông báo" className={fieldClass} value={status} onChange={event => { setStatus(event.target.value); setPage(1); }}>
          <option value="">Tất cả trạng thái</option>
          {['SENT', 'PENDING', 'FAILED'].map(value => <option key={value} value={value}>{statusLabel(value)}</option>)}
        </select>
      </section>

      <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
        <h2 className="border-b border-slate-100 px-5 py-4 text-sm font-semibold">Danh sách thông báo</h2>
        {loadState || (list && (list.items.length ? (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[680px] text-left text-xs">
              <thead className="bg-slate-50 text-slate-600"><tr>
                {['Tiêu đề', 'Người nhận', 'Trạng thái', 'Thời gian tạo', 'Thao tác'].map(label => <th key={label} scope="col" className="px-4 py-3 font-semibold">{label}</th>)}
              </tr></thead>
              <tbody className="divide-y divide-slate-100">
                {list.items.map(item => <tr key={item.id} className="hover:bg-slate-50/60">
                  <td className="max-w-72 break-words px-4 py-3 font-medium">{item.title}</td>
                  <td className="px-4 py-3">{item.recipientName}</td>
                  <td className="px-4 py-3"><StatusBadge status={item.status} /></td>
                  <td className="whitespace-nowrap px-4 py-3 text-slate-500">{vietnamDateTime(item.createdAt)}</td>
                  <td className="px-4 py-3">
                    <div className="flex items-center gap-2 whitespace-nowrap">
                      <AdminRowAction action="view" label={`Xem thông báo ${item.title}`} onClick={() => navigateToPath(`/admin/notifications/detail?id=${encodeURIComponent(item.id)}`)} />
                      {item.canResend && <button type="button" onClick={() => void resend(item.id)} disabled={sending}
                        className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-200 px-2.5 font-medium text-slate-700 hover:bg-emerald-50 disabled:opacity-50">
                        <Icon name="send" size={15} /> Gửi lại
                      </button>}
                    </div>
                  </td>
                </tr>)}
              </tbody>
            </table>
          </div>
        ) : <p className="p-8 text-center text-sm text-slate-500">Không tìm thấy thông báo.</p>))}
        {!loadState && list && (
          <footer className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 bg-slate-50/60 px-5 py-3 text-xs text-slate-500">
            <span>Tổng {list.totalItems.toLocaleString('vi-VN')} thông báo</span>
            <Pagination page={list.page} totalPages={Math.ceil(list.totalItems / list.pageSize)} onPageChange={setPage} />
          </footer>
        )}
      </section>
    </div>
  );
}
