import { AdminSummaryCards } from '../../../components/shared/AdminSummaryCards';
import { Pagination } from '../../../components/ui/Pagination';
import { AdminWorkspaceHeader } from '../../../components/shared/AdminWorkspaceHeader';
import { useSellerNotifications } from '../hooks/use-seller-notifications';
import { EmptyState } from '../../../components/ui/EmptyState';
import { groupLabels, notificationGroups, type NotificationQuery } from '../types/seller-notification-types';
import { SellerNotificationDetail } from './SellerNotificationDetail';
import { SellerNotificationPreferences } from './SellerNotificationPreferences';
import { SellerNotificationItem } from './SellerNotificationItem';
export interface SellerNotificationsPageProps { version?: string; connected: boolean; connectionError?: string; onChanged: () => void }
export function SellerNotificationsPage({ version, connected, connectionError, onChanged }: SellerNotificationsPageProps) {
  const state = useSellerNotifications(version, onChanged);
  const { query, data } = state;
  const filter = (changes: Partial<NotificationQuery>) => state.setQuery(current => ({ ...current, ...changes, page: 1 }));
  const button = 'rounded-lg border border-slate-200 bg-white px-4 py-2.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50';
  return <div className="space-y-6 text-slate-800">
    <AdminWorkspaceHeader section="Tài khoản" title="Thông báo của tôi" description="Theo dõi các cập nhật dành cho gian hàng của bạn.">
        <button type="button" className={button} disabled={state.busy || !data?.unreadCount} onClick={() => void state.markAll()}>Đánh dấu tất cả đã đọc</button>
        <button type="button" className="rounded-lg bg-emerald-700 px-4 py-2.5 text-xs font-semibold text-white hover:bg-emerald-800 disabled:opacity-50" disabled={state.busy} onClick={() => void state.openSettings()}>Tùy chọn nhận thông báo</button>
    </AdminWorkspaceHeader>
    <AdminSummaryCards columns={3} items={[
      { key: "total", label: "Tổng thông báo", value: data?.totalItems ?? "—" },
      { key: "unread", label: "Chưa đọc", value: data?.unreadCount ?? "—" },
      { key: "connection", label: "Cập nhật trong ứng dụng", value: <span className="text-base">{connected ? "Đã kết nối" : connectionError ? "Kết nối đã dừng" : "Đang kết nối lại…"}</span> },
    ]} />
    {connectionError && <p role="alert" className="rounded-lg bg-amber-50 p-3 text-sm text-amber-800">{connectionError}</p>}
    {state.notice && <p role="status" className="rounded-lg bg-emerald-50 p-3 text-sm text-emerald-800">{state.notice}</p>}
    {state.actionError && !state.settingsOpen && <p role="alert" className="rounded-lg bg-rose-50 p-3 text-sm text-rose-700">{state.actionError}</p>}
    <section aria-label="Danh sách thông báo" className="overflow-hidden rounded-xl border border-emerald-900/10 bg-white">
      <div className="flex flex-wrap gap-3 border-b border-slate-100 p-4">
        <label className="min-w-48 flex-1"><span className="sr-only">Tìm thông báo</span><input type="search" placeholder="Tìm theo tiêu đề hoặc nội dung…" maxLength={120} value={query.q} onChange={event => filter({ q: event.target.value })} className="w-full rounded-lg border border-slate-200 px-3 py-2.5 text-sm outline-emerald-600" /></label>
        <label><span className="sr-only">Nhóm thông báo</span><select value={query.group} onChange={event => filter({ group: event.target.value as NotificationQuery['group'] })} className="rounded-lg border border-slate-200 px-3 py-2.5 text-sm"><option value="ALL">Tất cả nhóm</option>{notificationGroups.map(group => <option key={group} value={group}>{groupLabels[group]}</option>)}</select></label>
        <label><span className="sr-only">Trạng thái đọc</span><select value={query.read} onChange={event => filter({ read: event.target.value as NotificationQuery['read'] })} className="rounded-lg border border-slate-200 px-3 py-2.5 text-sm"><option value="ALL">Tất cả trạng thái</option><option value="UNREAD">Chưa đọc</option><option value="READ">Đã đọc</option></select></label>
      </div>
      {state.loading ? <p role="status" className="p-12 text-center text-sm text-slate-500">Đang tải thông báo…</p>
        : state.error ? <div role="alert" className="space-y-4 p-10 text-center text-sm text-rose-700"><p>{state.error}</p><button type="button" className={button} onClick={state.refresh}>Thử lại</button></div>
        : !data?.items.length ? <EmptyState message="No Data" description="Chưa có thông báo phù hợp. Các cập nhật mới của gian hàng sẽ xuất hiện tại đây." />
        : <ul className="divide-y divide-slate-100">{data.items.map(item => <SellerNotificationItem key={item.notificationId} item={item} busy={state.busy} onOpen={id => void state.open(id)} />)}</ul>}
      {data && !state.loading && !state.error && data.filteredItems > 0 && <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 px-5 py-4 text-xs text-slate-500">
        <span>{data.filteredItems} thông báo</span>
        <Pagination page={data.page} totalPages={data.totalPages} onPageChange={page => state.setQuery(current => ({ ...current, page }))} />
      </div>}
    </section>
    {state.selected && <SellerNotificationDetail item={state.selected} onClose={() => state.setSelected(undefined)} />}
    {state.settingsOpen && state.settings && <SellerNotificationPreferences settings={state.settings} busy={state.busy} error={state.actionError} onSave={values => void state.saveSettings(values)} onClose={() => state.setSettingsOpen(false)} />}
  </div>;
}
