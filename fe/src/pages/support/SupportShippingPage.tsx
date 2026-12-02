import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import { toast } from 'sonner';
import { useAuth } from '../../context/AuthContext';
import { AdminRowAction } from '../../components/shared/AdminRowAction';
import { AdminSummaryCards } from '../../components/shared/AdminSummaryCards';
import { AdminWorkspaceHeader } from '../../components/shared/AdminWorkspaceHeader';
import { EmptyState } from '../../components/ui/EmptyState';
import { Pagination } from '../../components/ui/Pagination';
import {
  adminService,
  type AdminShipmentItem,
  type AdminShippingQuote,
  type AdminShippingQuoteRequest,
  type AdminShippingStats,
} from '../../services/admin.service';
import type { ShipmentStatus } from '../../services/shipping.service';
import { canonicalShipmentStatus, labels, money, dateTime, transitions } from '../../features/fulfillment-notify/types/shipping-presentation';

const pageSize = 20;
const overrideStatuses: ShipmentStatus[] = [
  'READY_FOR_PICKUP', 'PICKING', 'PICKED_UP', 'IN_TRANSIT', 'DELIVERED', 'FAILED', 'RETURNED', 'CANCELLED',
];
const filterStatusLabels: Record<ShipmentStatus, string> = {
  ...labels,
  PICKING: 'Đang lấy hàng',
  PICKED_UP: 'Đã lấy hàng',
};

function canonicalStatus(status: string): ShipmentStatus | null {
  return canonicalShipmentStatus(status);
}

function shipmentStatus(item: AdminShipmentItem): string {
  const status = canonicalStatus(item.rawStatus);
  return status ? labels[status] : item.status;
}

function shipmentTransitions(item: AdminShipmentItem): ShipmentStatus[] {
  const status = canonicalStatus(item.rawStatus);
  return status ? transitions[status] : [];
}

function errorText(error: unknown): string {
  return error instanceof Error ? error.message : 'Không thể hoàn tất yêu cầu vận chuyển.';
}

function Modal({ title, onClose, children }: { title: string; onClose: () => void; children: React.ReactNode }) {
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4" onMouseDown={event => {
      if (event.target === event.currentTarget) onClose();
    }}>
      <section role="dialog" aria-modal="true" aria-label={title} className="max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-2xl bg-white p-5 shadow-2xl">
        <div className="mb-5 flex items-center justify-between gap-3">
          <h2 className="text-lg font-semibold text-slate-900">{title}</h2>
          <button type="button" aria-label="Đóng" onClick={onClose} className="rounded-lg border border-slate-200 px-3 py-1 text-slate-600">×</button>
        </div>
        {children}
      </section>
    </div>
  );
}

type SupportShippingListParams = {
  search: string;
  statusFilter: string;
  carrierFilter: string;
  page: number;
  pageSize: number;
};

export function buildSupportShippingListParams({
  search,
  statusFilter,
  carrierFilter,
  page,
  pageSize,
}: SupportShippingListParams) {
  return {
    search: search.trim() || undefined,
    status: statusFilter === 'ALL' ? undefined : statusFilter,
    carrier: carrierFilter === 'ALL' ? undefined : carrierFilter,
    page,
    pageSize,
  };
}

type SupportShippingResultsProps = {
  shipments: AdminShipmentItem[];
  loading: boolean;
  loadError: string;
  totalItems: number;
  page: number;
  totalPages: number;
  onPageChange: (page: number) => void;
  onRetry: () => void;
  onSelect: (shipmentId: string) => void;
};

export function SupportShippingResults({
  shipments,
  loading,
  loadError,
  totalItems,
  page,
  totalPages,
  onPageChange,
  onRetry,
  onSelect,
}: SupportShippingResultsProps) {
  return (
    <>
      {loadError && <div role="alert" className="flex items-center justify-between rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-800"><span>{loadError}</span><button type="button" onClick={onRetry} className="font-semibold underline">Thử lại</button></div>}
      <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
        {loading ? <p role="status" className="p-8 text-center text-sm text-slate-500">Đang tải dữ liệu vận chuyển...</p>
          : loadError ? null
            : shipments.length === 0 ? <EmptyState message="No Data" description="Không tìm thấy vận đơn phù hợp với tiêu chí tìm kiếm hoặc bộ lọc." />
              : <div className="overflow-x-auto">
                <table className="w-full min-w-[900px] text-left text-sm">
                  <thead className="bg-slate-50 text-xs uppercase text-slate-500"><tr>
                    <th className="p-3">Mã vận đơn</th><th className="p-3">Đơn hàng</th><th className="p-3">Người gửi</th><th className="p-3">Người nhận</th><th className="p-3">Đơn vị</th><th className="p-3">Trạng thái</th><th className="p-3">Cập nhật</th><th className="p-3">Chi tiết</th>
                  </tr></thead>
                  <tbody>{shipments.map(item => <tr key={item.id} className="border-t border-slate-100 hover:bg-emerald-50/40">
                    <td className="p-3 font-semibold text-slate-900">{item.trackingNumber}</td>
                    <td className="p-3">{item.orderCode}</td>
                    <td className="p-3">{item.senderName}</td>
                    <td className="p-3">{item.recipientName}</td>
                    <td className="p-3">{item.carrierCode}</td>
                    <td className="p-3"><span className="inline-flex rounded-full bg-emerald-50 px-2.5 py-1 text-xs font-semibold text-emerald-800">{shipmentStatus(item)}</span></td>
                    <td className="p-3">{dateTime(item.updatedAt)}</td>
                    <td className="p-3"><AdminRowAction action="view" label="Xem chi tiết vận đơn" onClick={() => onSelect(item.id)} /></td>
                  </tr>)}</tbody>
                </table>
              </div>}
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 p-4 text-xs text-slate-500">
          <span>{totalItems.toLocaleString('vi-VN')} vận đơn</span>
          <Pagination page={page} totalPages={totalPages} onPageChange={onPageChange} disabled={loading} />
        </div>
      </section>
    </>
  );
}

export function SupportShippingPage() {
  const { session } = useAuth();
  const permissions = session?.user.permissions ?? [];
  const canView = permissions.includes('SHIPPING.VIEW_SHIPMENT');
  const canQuote = permissions.includes('SHIPPING.QUOTE');
  const canUpdate = permissions.includes('SHIPPING.UPDATE_STATUS');
  const canOverride = permissions.includes('SHIPPING.MANUAL_OVERRIDE');

  const [shipments, setShipments] = useState<AdminShipmentItem[]>([]);
  const [stats, setStats] = useState<AdminShippingStats | null>(null);
  const [totalItems, setTotalItems] = useState(0);
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState('');
  const [querySearch, setQuerySearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [carrierFilter, setCarrierFilter] = useState('ALL');
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [selectedId, setSelectedId] = useState('');
  const [detail, setDetail] = useState<AdminShipmentItem | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [busy, setBusy] = useState('');
  const [quoteOpen, setQuoteOpen] = useState(false);
  const [quoteOrderId, setQuoteOrderId] = useState('');
  const [quoteDistrictId, setQuoteDistrictId] = useState('');
  const [quoteWardCode, setQuoteWardCode] = useState('');
  const [quoteWeight, setQuoteWeight] = useState('');
  const [quoteValue, setQuoteValue] = useState('');
  const [quoteResult, setQuoteResult] = useState<AdminShippingQuote | null>(null);
  const [overrideStatus, setOverrideStatus] = useState<ShipmentStatus>('DELIVERED');
  const [overrideReason, setOverrideReason] = useState('');
  const listRequest = useRef(0);
  const detailRequest = useRef(0);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setPage(1);
      setQuerySearch(search.trim());
    }, 250);
    return () => window.clearTimeout(timer);
  }, [search]);

  const refresh = useCallback(async () => {
    if (!canView) {
      setLoading(false);
      return;
    }
    const requestId = ++listRequest.current;
    setLoading(true);
    setLoadError('');
    const [statsResult, listResult] = await Promise.allSettled([
      adminService.getShippingStats(),
      adminService.listShipments(buildSupportShippingListParams({
        search: querySearch,
        statusFilter,
        carrierFilter,
        page,
        pageSize,
      })),
    ]);
    if (requestId !== listRequest.current) return;
    if (statsResult.status === 'fulfilled') setStats(statsResult.value);
    else toast.error(errorText(statsResult.reason));
    if (listResult.status === 'fulfilled') {
      setShipments(listResult.value.items);
      setTotalItems(listResult.value.totalItems);
    } else {
      setLoadError(errorText(listResult.reason));
    }
    setLoading(false);
  }, [canView, carrierFilter, page, querySearch, statusFilter]);

  useEffect(() => { void refresh(); }, [refresh]);

  useEffect(() => {
    if (!selectedId) {
      setDetail(null);
      return;
    }
    const requestId = ++detailRequest.current;
    setDetail(null);
    setDetailLoading(true);
    void adminService.getShipmentDetail(selectedId)
      .then(value => { if (requestId === detailRequest.current) setDetail(value); })
      .catch(error => { if (requestId === detailRequest.current) toast.error(errorText(error)); })
      .finally(() => { if (requestId === detailRequest.current) setDetailLoading(false); });
  }, [selectedId]);

  const submitQuote = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const quoteInput: AdminShippingQuoteRequest = quoteOrderId.trim()
      ? {
          orderId: quoteOrderId.trim(),
          ...(quoteDistrictId ? { toDistrictId: Number(quoteDistrictId) } : {}),
          ...(quoteWardCode ? { toWardCode: quoteWardCode.trim() } : {}),
          ...(quoteWeight ? { weightGrams: Number(quoteWeight) } : {}),
          ...(quoteValue ? { declaredValue: Number(quoteValue) } : {}),
        }
      : {
          toDistrictId: Number(quoteDistrictId),
          toWardCode: quoteWardCode.trim(),
          weightGrams: Number(quoteWeight),
          declaredValue: Number(quoteValue),
        };
    setBusy('quote');
    setQuoteResult(null);
    try {
      setQuoteResult(await adminService.quoteShipping(quoteInput));
    } catch (error) {
      toast.error(errorText(error));
    } finally {
      setBusy('');
    }
  };

  const updateStatus = async (status: ShipmentStatus) => {
    if (!detail) return;
    setBusy(`status:${status}`);
    try {
      await adminService.updateShipmentStatus(detail.id, { status, note: `Support cập nhật trạng thái: ${labels[status]}` });
      setDetail(await adminService.getShipmentDetail(detail.id));
      toast.success('Đã cập nhật trạng thái vận đơn.');
      await refresh();
    } catch (error) {
      toast.error(errorText(error));
    } finally {
      setBusy('');
    }
  };

  const submitOverride = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!detail || overrideReason.trim().length < 5) return;
    setBusy('override');
    try {
      const updated = await adminService.manualOverrideShipment(detail.id, {
        status: overrideStatus,
        reason: overrideReason.trim(),
        location: detail.currentLocation || detail.senderLocation,
      });
      setDetail(updated);
      setOverrideReason('');
      toast.success('Đã ghi đè trạng thái và lưu lý do kiểm toán.');
      await refresh();
    } catch (error) {
      toast.error(errorText(error));
    } finally {
      setBusy('');
    }
  };

  const totalPages = Math.max(1, Math.ceil(totalItems / pageSize));

  return (
    <div className="space-y-6">
      <AdminWorkspaceHeader section="Tra cứu" title="Quản lý & Theo dõi vận chuyển" description="Tra cứu vận đơn toàn sàn, theo dõi lịch sử và xử lý sự cố giao nhận.">
        {canQuote && <button type="button" onClick={() => { setQuoteResult(null); setQuoteOpen(true); }} className="rounded-xl border border-emerald-700 px-3 py-2 text-sm font-semibold text-emerald-800">Tra cứu phí ship</button>}
      </AdminWorkspaceHeader>

      {!canView ? (
        <div role="alert" className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">Tài khoản chưa được cấp quyền xem vận đơn (SHIPPING.VIEW_SHIPMENT).</div>
      ) : (
        <>
          <AdminSummaryCards label="Thống kê vận chuyển" items={[
            { key: 'total', label: 'Tổng vận đơn', value: stats?.totalShipments ?? '—' },
            { key: 'pickup', label: 'Chờ lấy', value: stats?.readyForPickupCount ?? '—' },
            { key: 'transit', label: 'Đang vận chuyển', value: stats?.inTransitCount ?? '—' },
            { key: 'delivered', label: 'Đã giao', value: stats?.deliveredCount ?? '—' },
            { key: 'issues', label: 'Thất bại / Hoàn hàng', value: stats?.issuesCount ?? '—' },
          ]} />

          <section aria-label="Bộ lọc vận đơn" className="flex flex-wrap items-end gap-3 rounded-2xl border border-slate-200 bg-white p-4">
            <label className="min-w-[220px] flex-1 text-xs font-medium text-slate-600">Tìm vận đơn, đơn hàng, người gửi hoặc người nhận
              <input value={search} onChange={event => setSearch(event.target.value)} placeholder="Mã GHN, mã đơn, tên..." className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
            </label>
            <label className="text-xs font-medium text-slate-600">Trạng thái
              <select value={statusFilter} onChange={event => { setPage(1); setStatusFilter(event.target.value); }} className="mt-1 block rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm">
                <option value="ALL">Tất cả</option>
                {overrideStatuses.map(status => <option key={status} value={status}>{filterStatusLabels[status]}</option>)}
              </select>
            </label>
            <label className="text-xs font-medium text-slate-600">Đơn vị vận chuyển
              <select value={carrierFilter} onChange={event => { setPage(1); setCarrierFilter(event.target.value); }} className="mt-1 block rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm">
                <option value="ALL">Tất cả</option><option value="GHN">GHN</option><option value="GHTK">GHTK</option>
              </select>
            </label>
            <button type="button" onClick={() => { setSearch(''); setStatusFilter('ALL'); setCarrierFilter('ALL'); setPage(1); }} className="rounded-lg px-3 py-2 text-sm font-semibold text-emerald-800">Xóa lọc</button>
          </section>

          <SupportShippingResults
            shipments={shipments}
            loading={loading}
            loadError={loadError}
            totalItems={totalItems}
            page={page}
            totalPages={totalPages}
            onPageChange={setPage}
            onRetry={() => void refresh()}
            onSelect={setSelectedId}
          />
        </>
      )}

      {selectedId && <div className="fixed inset-0 z-40 flex justify-end bg-slate-950/40" onMouseDown={event => { if (event.target === event.currentTarget) setSelectedId(''); }}>
        <aside role="dialog" aria-modal="true" aria-label="Chi tiết vận đơn" className="h-full w-full max-w-2xl overflow-y-auto bg-white p-5 shadow-2xl sm:p-7">
          <div className="mb-5 flex items-start justify-between gap-3">
            <div><p className="text-xs font-semibold uppercase tracking-wide text-emerald-700">Chi tiết vận chuyển</p><h2 className="mt-1 text-xl font-bold text-slate-900">{detail?.trackingNumber || 'Vận đơn'}</h2></div>
            <button type="button" onClick={() => setSelectedId('')} className="rounded-lg border border-slate-200 px-3 py-1">Đóng</button>
          </div>
          {detailLoading ? <p role="status" className="py-12 text-center text-sm text-slate-500">Đang tải chi tiết vận đơn...</p>
            : !detail ? <EmptyState message="No Data" description="Không tải được chi tiết vận đơn." />
              : <div className="space-y-5">
                <section className="grid gap-3 rounded-xl border border-slate-200 bg-slate-50 p-4 sm:grid-cols-2">
                  <p><span className="block text-xs text-slate-500">Mã vận đơn GHN / tracking</span><strong>{detail.trackingNumber}</strong></p>
                  <p><span className="block text-xs text-slate-500">Mã đơn hàng</span><strong>{detail.orderCode}</strong></p>
                  <p><span className="block text-xs text-slate-500">Người gửi (Seller)</span><strong>{detail.senderName}</strong><small className="block text-slate-500">{detail.senderLocation}</small></p>
                  <p><span className="block text-xs text-slate-500">Người nhận (Buyer)</span><strong>{detail.recipientName} · {detail.recipientPhone}</strong><small className="block text-slate-500">{detail.recipientAddress}</small></p>
                  <p><span className="block text-xs text-slate-500">Kho xuất hàng</span><strong>{detail.currentLocation || detail.senderLocation || 'Chưa có thông tin'}</strong></p>
                  <p><span className="block text-xs text-slate-500">Phí vận chuyển</span><strong>{money(detail.shippingFee)}</strong></p>
                  <p><span className="block text-xs text-slate-500">Đơn vị / dịch vụ</span><strong>{detail.carrierCode} · {detail.serviceType}</strong></p>
                  <p><span className="block text-xs text-slate-500">Trạng thái</span><span className="mt-1 inline-flex rounded-full bg-emerald-50 px-2.5 py-1 text-sm font-semibold text-emerald-800">{shipmentStatus(detail)}</span></p>
                  {detail.failureReason && <p className="sm:col-span-2"><span className="block text-xs text-red-600">Lý do giao thất bại</span><strong className="text-red-700">{detail.failureReason}</strong></p>}
                </section>

                {canUpdate && <section className="rounded-xl border border-slate-200 p-4">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <h3 className="font-semibold text-slate-900">Cập nhật trạng thái</h3>
                  </div>
                  <div className="mt-3 flex flex-wrap gap-2">{shipmentTransitions(detail).map(status => <button key={status} type="button" disabled={Boolean(busy)} onClick={() => void updateStatus(status)} className="rounded-lg bg-emerald-700 px-3 py-2 text-sm font-semibold text-white disabled:opacity-50">{busy === `status:${status}` ? 'Đang cập nhật...' : labels[status]}</button>)}
                    {shipmentTransitions(detail).length === 0 && <p className="text-sm text-slate-500">Không có bước chuyển trạng thái thông thường tiếp theo.</p>}
                  </div>
                </section>}

                {canOverride && <form onSubmit={submitOverride} className="space-y-3 rounded-xl border border-amber-200 bg-amber-50/50 p-4">
                  <h3 className="font-semibold text-slate-900">Can thiệp thủ công</h3>
                  <label className="block text-xs font-medium text-slate-600">Trạng thái đích
                    <select value={overrideStatus} onChange={event => setOverrideStatus(event.target.value as ShipmentStatus)} className="mt-1 block w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm">
                      {overrideStatuses.map(status => <option key={status} value={status}>{filterStatusLabels[status]}</option>)}
                    </select>
                  </label>
                  <label className="block text-xs font-medium text-slate-600">Lý do can thiệp (bắt buộc, tối thiểu 5 ký tự)
                    <textarea required minLength={5} maxLength={500} value={overrideReason} onChange={event => setOverrideReason(event.target.value)} className="mt-1 block min-h-20 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm" />
                  </label>
                  <button type="submit" disabled={Boolean(busy) || overrideReason.trim().length < 5} className="rounded-lg bg-amber-700 px-3 py-2 text-sm font-semibold text-white disabled:opacity-50">{busy === 'override' ? 'Đang ghi nhận...' : 'Ghi đè trạng thái'}</button>
                </form>}

                <section className="rounded-xl border border-slate-200 p-4">
                  <h3 className="mb-4 font-semibold text-slate-900">Timeline lịch sử trạng thái</h3>
                  {!detail.history?.length ? <EmptyState message="No Data" description="Vận đơn chưa có lịch sử trạng thái." /> : <ol className="space-y-4">{detail.history.map((event, index) => <li key={event.historyId || event.id} className="relative border-l-2 border-emerald-600 pl-4">
                    <span className="absolute -left-[5px] top-1 h-2 w-2 rounded-full bg-emerald-700" />
                    <strong>{canonicalStatus(event.status) ? labels[canonicalStatus(event.status)!] : event.status}</strong>
                    <p className="mt-1 text-sm text-slate-600">{event.event}</p>
                    <p className="text-xs text-slate-500">{event.location} · {dateTime(event.occurredAt)}</p>
                    {index === 0 && <span className="mt-1 inline-block text-[10px] font-semibold uppercase text-emerald-700">Mới nhất</span>}
                  </li>)}</ol>}
                </section>
              </div>}
        </aside>
      </div>}

      {quoteOpen && <Modal title="Tra cứu phí ship GHN" onClose={() => setQuoteOpen(false)}>
        <form onSubmit={submitQuote} className="space-y-3">
          <label className="block text-xs font-medium text-slate-600">Mã đơn hàng (tùy chọn; khi có sẽ dùng phí checkout làm fallback)
            <input value={quoteOrderId} onChange={event => setQuoteOrderId(event.target.value)} placeholder="UUID đơn hàng" className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
          </label>
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="text-xs font-medium text-slate-600">GHN District ID<input type="number" min="1" required={!quoteOrderId.trim()} value={quoteDistrictId} onChange={event => setQuoteDistrictId(event.target.value)} className="mt-1 block w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" /></label>
            <label className="text-xs font-medium text-slate-600">GHN Ward Code<input required={!quoteOrderId.trim()} value={quoteWardCode} onChange={event => setQuoteWardCode(event.target.value)} className="mt-1 block w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" /></label>
            <label className="text-xs font-medium text-slate-600">Khối lượng (gram)<input type="number" min="1" required={!quoteOrderId.trim()} value={quoteWeight} onChange={event => setQuoteWeight(event.target.value)} className="mt-1 block w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" /></label>
            <label className="text-xs font-medium text-slate-600">Giá trị hàng (đồng)<input type="number" min="0" required={!quoteOrderId.trim()} value={quoteValue} onChange={event => setQuoteValue(event.target.value)} className="mt-1 block w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" /></label>
          </div>
          <button type="submit" disabled={busy === 'quote' || (!quoteOrderId.trim() && (!quoteDistrictId || !quoteWardCode))} className="rounded-lg bg-emerald-700 px-4 py-2 text-sm font-semibold text-white disabled:opacity-50">{busy === 'quote' ? 'Đang tra cứu...' : 'Tính cước'}</button>
          {quoteResult && <div role="status" className="rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-950">
            <strong>{quoteResult.serviceType}</strong>
            <p className="mt-1">Cước phí: {quoteResult.shippingFee === null ? 'Chưa thể xác định khi GHN chưa cấu hình' : money(quoteResult.shippingFee)}</p>
            <p>Dự kiến: {quoteResult.estimatedDeliveryAt ? dateTime(quoteResult.estimatedDeliveryAt) : `${quoteResult.estimatedDaysMin}-${quoteResult.estimatedDaysMax} ngày`}</p>
            <p className="text-xs">Nguồn báo giá: {quoteResult.feeSource}</p>
          </div>}
        </form>
      </Modal>}

    </div>
  );
}
