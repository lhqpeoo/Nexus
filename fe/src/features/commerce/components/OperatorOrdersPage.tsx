import { AdminSummaryCards } from '../../../components/shared/AdminSummaryCards';
import { Icon } from '../../../components/common/primitives';
import { Pagination } from '../../../components/ui/Pagination';
import { AdminOrderDetail } from './AdminOrderDetail';
import { AdminOrderTable } from './AdminOrderTable';
import { useAdminOrders } from '../hooks/use-admin-orders';
import { adminOrderStatuses } from '../types/admin-order-types';
import { formatVnd } from '../../../utils/currency';
import type { OrderPortal } from '../hooks/use-operator-order-updates';

export function OperatorOrdersPage({ portal = 'admin' }: { portal?: OrderPortal }) {
  const support = portal === 'support';
  const state = useAdminOrders(portal);
  const { query, page, detail, loading, error } = state;
  const totalPages = page ? Math.max(1, Math.ceil(page.totalItems / page.pageSize)) : 1;
  const resetFilters = () => { state.setSearch(''); state.filter({ search: '', status: 'ALL', from: '', to: '' }); };
  const activeStatus = adminOrderStatuses.find(([value]) => value === query.status)?.[1] ?? 'Tất cả';
  return <div className={`space-y-5 text-slate-900 ${support ? '' : 'pb-16'}`}>
    {(support || !state.selectedId) && <header className="flex flex-wrap items-start justify-between gap-4">
      {!state.selectedId && <div><h1 className="text-2xl font-semibold">{support ? 'Hỗ trợ đơn hàng' : 'Quản lý đơn hàng toàn sàn'}</h1>
        <p className="mt-2 text-sm text-slate-500">{support ? 'Tra cứu giao dịch, xem lịch sử và hỗ trợ hủy đơn theo quyền được cấp.' : 'Theo dõi giao dịch của Buyer và Seller, xem lịch sử và xử lý đơn đủ điều kiện.'}</p></div>}
      {support && <div className="flex flex-wrap items-center gap-3"><p className="text-xs text-slate-500">Tự làm mới mỗi 30 giây khi trang đang mở</p>
      </div>}
    </header>}
    {error && <div role="alert" className="rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-800">
      <p>{error}</p><button onClick={state.refresh} className="mt-2 font-semibold underline">Thử lại</button>
      {state.selectedId && <button onClick={state.back} className="ml-4 underline">Về danh sách</button>}
    </div>}
    {state.selectedId ? <>
      {!error && detail?.orderId === state.selectedId && <AdminOrderDetail key={detail.orderId} portal={portal} order={detail} onBack={state.back} onChanged={state.refresh} />}
      {detail?.orderId !== state.selectedId && loading && <p role="status" className="p-12 text-center text-sm text-slate-500">Đang tải chi tiết đơn…</p>}
    </> : <>
      {support && <p className="text-xs leading-5 text-slate-500">Tổng quan theo từ khóa và ngày đặt, gồm tất cả trạng thái. Chọn trạng thái bên dưới để lọc danh sách.</p>}
      {page && <AdminSummaryCards animateOnHover={!support} items={[['Tổng đơn', page.summary.totalOrders], ['Cần xử lý', page.summary.pendingCount], ['Đang vận chuyển', page.summary.shippingCount], ['Hoàn thành', page.summary.completedCount]].map(([label,value])=>({key:String(label),label:String(label),value}))}/>}

      {page && <p className="text-sm leading-6 text-slate-500">
        {support ? 'Giá trị đơn theo từ khóa và ngày đặt, gồm tất cả trạng thái, trừ đơn đã hủy/hoàn tiền' : 'Giá trị đơn theo từ khóa (trừ đơn đã hủy hoặc hoàn tiền)'}{' '}
        <strong className="font-semibold text-slate-800">{formatVnd(page.summary.gmvTotal)}</strong>
      </p>}
      {support ? <section aria-label="Bộ lọc đơn hàng" className="space-y-4 rounded-2xl border border-slate-200 bg-white p-4">
        <div className="flex flex-wrap gap-2">{adminOrderStatuses.map(([value, label, count]) =>
          <button key={value} onClick={() => state.filter({ status: value })} aria-pressed={query.status === value}
            className={`rounded-xl px-3 py-2 text-xs font-medium ${query.status === value ? 'bg-emerald-700 text-white' : 'bg-slate-100 text-slate-600'}`}>
            {label} {page && <span className="ml-1">({page.summary[count] ?? 0})</span>}</button>)}</div>
        <div className="flex flex-wrap items-end gap-3">
          <label className="w-full min-w-0 sm:min-w-52 sm:flex-1 text-xs text-slate-500">Tìm đơn hàng
            <input value={state.search} maxLength={150} onChange={event => state.setSearch(event.target.value)} placeholder="Mã đơn, tên Buyer hoặc Seller"
              className="mt-1.5 w-full rounded-xl border border-slate-200 p-2.5 text-sm text-slate-900" /></label>
          <label className="min-w-0 flex-1 sm:flex-none text-xs text-slate-500">Từ ngày<input type="date" value={query.from} max={query.to || undefined} onChange={event => state.filter({ from: event.target.value })} className="mt-1.5 block w-full min-w-0 rounded-xl border border-slate-200 p-2.5 text-sm text-slate-900" /></label>
          <label className="min-w-0 flex-1 sm:flex-none text-xs text-slate-500">Đến ngày<input type="date" value={query.to} min={query.from || undefined} onChange={event => state.filter({ to: event.target.value })} className="mt-1.5 block w-full min-w-0 rounded-xl border border-slate-200 p-2.5 text-sm text-slate-900" /></label>
          <button onClick={resetFilters} className="w-full px-3 py-2.5 text-sm text-emerald-800 sm:w-auto">Xóa bộ lọc</button>
        </div>
        <p className="text-xs leading-5 text-slate-500">Ngày đặt theo giờ Việt Nam. “Cần xử lý” gồm đơn chờ thanh toán, đã thanh toán, đang chuẩn bị và cần kiểm tra thanh toán.</p>
      </section> : (
        <section aria-label="Bộ lọc đơn hàng" className="flex flex-wrap items-center gap-3 rounded-2xl border border-slate-200 bg-white p-3 shadow-sm">
          <label className="flex min-h-10 w-full items-center gap-2 rounded-xl border border-slate-200 bg-slate-50/60 px-3 text-slate-400 focus-within:border-emerald-500 sm:min-w-52 sm:flex-1">
            <Icon name="search" size={15} />
            <input type="search" aria-label="Tìm đơn hàng" value={state.search} maxLength={150} onChange={event => state.setSearch(event.target.value)}
              placeholder="Tìm theo mã đơn, tên người mua hoặc người bán…"
              className="min-w-0 flex-1 bg-transparent py-2 text-sm text-slate-900 outline-none" />
          </label>
          <select aria-label="Trạng thái đơn hàng" value={query.status} onChange={event => state.filter({ status: event.target.value })}
            className="min-h-10 rounded-xl border border-slate-200 bg-slate-50/60 px-3 text-sm text-slate-700 outline-none focus:border-emerald-500">
            {adminOrderStatuses.map(([value, label]) => (
              <option key={value} value={value}>{value === 'ALL' ? 'Tất cả trạng thái' : label}</option>
            ))}
          </select>
          {(state.search || query.status !== 'ALL') && (
            <button type="button" onClick={resetFilters} className="rounded-lg px-3 py-2 text-xs font-semibold text-emerald-700 hover:bg-emerald-50">Xóa bộ lọc</button>
          )}
        </section>
      )}
      {loading ? <p role="status" className="p-12 text-center text-sm text-slate-500">Đang tải danh sách đơn…</p>
        : !error && page && <>
          <p role="status" className="text-sm font-medium text-slate-700">Kết quả: {page.totalItems} đơn · {activeStatus}</p>
          <section aria-label="Danh sách đơn hàng" className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
            <AdminOrderTable orders={page.items} onOpen={state.open} onReset={resetFilters} />
            {!support && <footer className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 bg-slate-50/60 px-5 py-3.5 text-xs text-slate-500">
              <p>Tổng <strong>{page.totalItems.toLocaleString('vi-VN')}</strong> đơn hàng</p>
              <Pagination page={page.page} totalPages={totalPages} onPageChange={state.setPage} />
            </footer>}
          </section>
          {support && <footer className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white px-5 py-3.5 text-xs text-slate-500">
            <p>{page.totalItems} đơn hàng</p>
            <div className="flex flex-wrap items-center gap-3">
              <label>Số đơn/trang <select value={query.pageSize} onChange={event => state.filter({ pageSize: Number(event.target.value) })} className="rounded-lg border border-slate-200 bg-white p-2">
                {[10, 20, 50].map(size => <option key={size} value={size}>{size}</option>)}</select></label>
              <Pagination page={page.page} totalPages={totalPages} onPageChange={state.setPage} />
            </div>
          </footer>}
        </>}
    </>}
  </div>;
}
