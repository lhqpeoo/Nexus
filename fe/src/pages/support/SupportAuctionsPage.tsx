import { AdminRowAction } from '../../components/shared/AdminRowAction';
import { Pagination } from '../../components/ui/Pagination';
import { AdminWorkspaceHeader } from '../../components/shared/AdminWorkspaceHeader';
import { useCallback, useEffect, useRef, useState } from 'react';
import { toast } from 'sonner';
import { Icon } from '../../components/common/primitives';
import { useAuth } from '../../context/AuthContext';
import {
  adminService,
  subscribeAdminRealtime,
  type AdminAuctionBidHistoryResponseDto,
  type AdminAuctionDetailDto,
  type AdminAuctionOverviewItemDto,
} from '../../services/admin.service';
import { vietnamDateTime } from '../../utils/date-time';

const pageSize = 20;
const bidPageSize = 20;

const statusLabels: Record<string, string> = {
  DRAFT: 'Bản nháp',
  SCHEDULED: 'Đã lên lịch',
  ACTIVE: 'Đang diễn ra',
  ENDED: 'Đã kết thúc',
  SETTLED: 'Đã quyết toán',
  CANCELLED: 'Đã hủy',
};

const statusClasses: Record<string, string> = {
  ACTIVE: 'bg-emerald-100 text-emerald-800',
  DRAFT: 'bg-gray-100 text-gray-700',
  SCHEDULED: 'bg-blue-100 text-blue-800',
  ENDED: 'bg-amber-100 text-amber-800',
  SETTLED: 'bg-violet-100 text-violet-800',
  CANCELLED: 'bg-rose-100 text-rose-800',
};

function formatMoney(value: string | null): string {
  return value === null ? '—' : `${new Intl.NumberFormat('vi-VN').format(BigInt(value))} đ`;
}

function AuctionStatus({ status }: { status: string }) {
  return (
    <span className={`inline-block rounded-full px-2.5 py-0.5 text-[11px] font-medium ${statusClasses[status] ?? 'bg-gray-100 text-gray-700'}`}>
      {statusLabels[status] ?? status}
    </span>
  );
}

export function SupportAuctionsPage() {
  const { session } = useAuth();
  const roles = session?.user.roles ?? [];
  const permissions = session?.user.permissions ?? [];
  const isSupport = roles.includes('SUPPORT');
  const canList = isSupport && permissions.includes('AUCTION.LIST');
  const canView = isSupport && permissions.includes('AUCTION.VIEW');
  const canViewBidHistory = isSupport && permissions.includes('AUCTION.VIEW_BID_HISTORY');

  const [auctions, setAuctions] = useState<AdminAuctionOverviewItemDto[]>([]);
  const [totalItems, setTotalItems] = useState(0);
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [status, setStatus] = useState('ALL');
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [selectedAuction, setSelectedAuction] = useState<AdminAuctionOverviewItemDto | null>(null);
  const [detail, setDetail] = useState<AdminAuctionDetailDto | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [detailError, setDetailError] = useState('');
  const [bidHistory, setBidHistory] = useState<AdminAuctionBidHistoryResponseDto | null>(null);
  const [bidPage, setBidPage] = useState(1);
  const [bidLoading, setBidLoading] = useState(false);
  const [bidError, setBidError] = useState('');
  const listRequest = useRef(0);
  const detailRequest = useRef(0);
  const bidRequest = useRef(0);

  useEffect(() => {
    const timer = window.setTimeout(() => setDebouncedSearch(search.trim()), 280);
    return () => window.clearTimeout(timer);
  }, [search]);

  useEffect(() => {
    setPage(1);
  }, [debouncedSearch, status]);

  const fetchAuctions = useCallback(async (silent = false) => {
    if (!canList) return;
    const requestId = ++listRequest.current;
    if (!silent) setLoading(true);
    setLoadError('');
    try {
      const result = await adminService.getAuctions({
        search: debouncedSearch,
        status,
        page,
        pageSize,
      });
      if (requestId !== listRequest.current) return;
      setAuctions(result.items);
      setTotalItems(result.totalItems);
    } catch (error) {
      if (requestId !== listRequest.current) return;
      const message = error instanceof Error ? error.message : 'Không thể tải danh sách phiên đấu giá.';
      setLoadError(message);
      if (!silent) toast.error(message);
    } finally {
      if (requestId === listRequest.current) setLoading(false);
    }
  }, [canList, debouncedSearch, page, status]);

  useEffect(() => {
    void fetchAuctions();
    return () => { listRequest.current += 1; };
  }, [fetchAuctions]);

  const fetchDetail = useCallback(async (auctionId: string, silent = false) => {
    if (!canView) return;
    const requestId = ++detailRequest.current;
    if (!silent) setDetailLoading(true);
    setDetailError('');
    try {
      const result = await adminService.getAuctionDetail(auctionId);
      if (requestId === detailRequest.current) setDetail(result);
    } catch (error) {
      if (requestId !== detailRequest.current) return;
      const message = error instanceof Error ? error.message : 'Không thể tải chi tiết phiên đấu giá.';
      setDetailError(message);
      if (!silent) toast.error(message);
    } finally {
      if (requestId === detailRequest.current) setDetailLoading(false);
    }
  }, [canView]);

  const fetchBidHistory = useCallback(async (auctionId: string, requestedPage: number, silent = false) => {
    if (!canViewBidHistory) return;
    const requestId = ++bidRequest.current;
    if (!silent) setBidLoading(true);
    setBidError('');
    try {
      const result = await adminService.getAuctionBidHistory(auctionId, {
        page: requestedPage,
        pageSize: bidPageSize,
      });
      if (requestId === bidRequest.current) setBidHistory(result);
    } catch (error) {
      if (requestId !== bidRequest.current) return;
      const message = error instanceof Error ? error.message : 'Không thể tải lịch sử đặt giá.';
      setBidError(message);
      if (!silent) toast.error(message);
    } finally {
      if (requestId === bidRequest.current) setBidLoading(false);
    }
  }, [canViewBidHistory]);

  useEffect(() => {
    if (!selectedAuction || !canView) return;
    void fetchDetail(selectedAuction.auctionId);
    return () => { detailRequest.current += 1; };
  }, [canView, fetchDetail, selectedAuction]);

  useEffect(() => {
    if (!selectedAuction || !canViewBidHistory) return;
    void fetchBidHistory(selectedAuction.auctionId, bidPage);
    return () => { bidRequest.current += 1; };
  }, [bidPage, canViewBidHistory, fetchBidHistory, selectedAuction]);

  const refreshVisibleData = useCallback(() => {
    void fetchAuctions(true);
    if (!selectedAuction) return;
    if (canView) void fetchDetail(selectedAuction.auctionId, true);
    if (canViewBidHistory) {
      void fetchBidHistory(selectedAuction.auctionId, bidPage, true);
    }
  }, [bidPage, canView, canViewBidHistory, fetchAuctions, fetchBidHistory, fetchDetail, selectedAuction]);

  useEffect(() => {
    if (!canList) return;
    return subscribeAdminRealtime(
      ['auctions'],
      refreshVisibleData,
      connectionStatus => {
        if (connectionStatus === 'CONNECTED') refreshVisibleData();
      },
    );
  }, [canList, refreshVisibleData]);

  const openDetail = (auction: AdminAuctionOverviewItemDto) => {
    if (!canView) return;
    detailRequest.current += 1;
    bidRequest.current += 1;
    setSelectedAuction(auction);
    setDetail(null);
    setDetailError('');
    setBidHistory(null);
    setBidError('');
    setBidPage(1);
  };

  const closeDetail = () => {
    detailRequest.current += 1;
    bidRequest.current += 1;
    setSelectedAuction(null);
    setDetail(null);
    setBidHistory(null);
  };

  const totalPages = Math.ceil(totalItems / pageSize);

  if (!canList) {
    return (
      <div role="alert" className="rounded-xl border border-amber-200 bg-amber-50 p-5 text-sm text-amber-900">
        Bạn cần vai trò Support và quyền AUCTION.LIST để tra cứu phiên đấu giá.
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <AdminWorkspaceHeader section="Tra cứu" title="Phiên đấu giá" description="Theo dõi phiên đấu giá, lịch sử đặt giá và kết quả chốt phiên." />

      <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
        <div className="flex flex-col gap-3 border-b border-gray-100 p-3.5 sm:flex-row">
          <label className="relative flex min-w-0 flex-1 items-center sm:max-w-md">
            <span className="pointer-events-none absolute left-3 text-gray-400"><Icon name="search" size={14} /></span>
            <input
              value={search}
              onChange={event => setSearch(event.target.value)}
              placeholder="Tìm mã phiên, sản phẩm hoặc người bán..."
              aria-label="Tìm phiên đấu giá"
              className="w-full rounded-lg border border-gray-200 bg-white py-2 pl-8 pr-3 text-xs text-gray-800 placeholder-gray-400 focus:outline-none focus:ring-1 focus:ring-[#0d684b]"
            />
          </label>
          <select
            value={status}
            onChange={event => setStatus(event.target.value)}
            aria-label="Lọc trạng thái phiên đấu giá"
            className="rounded-lg border border-gray-200 bg-white px-3 py-2 text-xs text-gray-700 focus:outline-none focus:ring-1 focus:ring-[#0d684b]"
          >
            <option value="ALL">Tất cả trạng thái</option>
            {Object.entries(statusLabels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
          </select>
        </div>

        {loadError && (
          <div role="alert" className="flex items-center justify-between gap-3 border-b border-rose-100 bg-rose-50 px-4 py-3 text-xs text-rose-800">
            <span>{loadError}</span>
            <button type="button" onClick={() => void fetchAuctions()} className="font-semibold underline">Thử lại</button>
          </div>
        )}

        <div className="overflow-x-auto">
          <table className="w-full min-w-[820px] text-left text-xs">
            <thead className="border-b border-gray-100 bg-slate-50 text-xs font-medium text-slate-600">
              <tr>
                <th className="whitespace-nowrap px-3 py-3.5">Mã phiên</th>
                <th className="whitespace-nowrap px-3 py-3.5">Sản phẩm</th>
                <th className="whitespace-nowrap px-3 py-3.5">Người bán</th>
                <th className="whitespace-nowrap px-3 py-3.5">Giá khởi điểm</th>
                <th className="whitespace-nowrap px-3 py-3.5">Giá hiện tại</th>
                <th className="whitespace-nowrap px-3 py-3.5">Lượt đặt</th>
                <th className="whitespace-nowrap px-3 py-3.5">Thời gian</th>
                <th className="whitespace-nowrap px-3 py-3.5">Trạng thái</th>
                {canView && <th className="whitespace-nowrap px-3 py-3.5">Thao tác</th>}
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100 text-gray-700">
              {loading ? (
                <tr><td colSpan={canView ? 9 : 8} className="px-5 py-10 text-center text-gray-500">Đang tải dữ liệu phiên đấu giá...</td></tr>
              ) : auctions.length === 0 ? (
                <tr><td colSpan={canView ? 9 : 8} className="px-5 py-10 text-center text-gray-500">Không tìm thấy phiên đấu giá phù hợp.</td></tr>
              ) : auctions.map(auction => (
                <tr key={auction.auctionId} className="transition-colors hover:bg-emerald-50/20">
                  <td className="max-w-[140px] break-all px-3 py-3.5 font-bold text-gray-900">{auction.auctionCode}</td>
                  <td className="max-w-[175px] px-3 py-3.5 font-semibold text-gray-900">{auction.productName}</td>
                  <td className="whitespace-nowrap px-3 py-3.5 text-gray-600">{auction.sellerName}</td>
                  <td className="whitespace-nowrap px-3 py-3.5">{formatMoney(auction.startingPrice)}</td>
                  <td className="whitespace-nowrap px-3 py-3.5 font-extrabold text-[#0d684b]">{formatMoney(auction.currentPrice)}</td>
                  <td className="whitespace-nowrap px-3 py-3.5 font-semibold">{auction.bidCount}</td>
                  <td className="whitespace-nowrap px-3 py-3.5 text-[11px] text-gray-600">
                    <div><span className="text-gray-400">Bắt đầu:</span> {vietnamDateTime(auction.startAt)}</div>
                    <div className="mt-1"><span className="text-gray-400">Kết thúc:</span> {vietnamDateTime(auction.endAt)}</div>
                  </td>
                  <td className="whitespace-nowrap px-3 py-3.5"><AuctionStatus status={auction.status} /></td>
                  {canView && (
                    <td className="whitespace-nowrap px-3 py-3.5">
                      <AdminRowAction action="view" label={"Xem chi tiết " + auction.auctionCode} onClick={() => openDetail(auction)} />
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <div className="flex flex-col gap-3 border-t border-gray-100 px-4 py-3 text-xs text-gray-500 sm:flex-row sm:items-center sm:justify-between">
          <span>{totalItems.toLocaleString('vi-VN')} phiên đấu giá</span>
          <div className="flex items-center justify-end gap-2">
            <Pagination page={page} totalPages={totalPages} onPageChange={setPage} disabled={loading} />
          </div>
        </div>
      </div>

      {selectedAuction && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-gray-950/40 p-3 sm:p-6" onMouseDown={event => {
          if (event.target === event.currentTarget) closeDetail();
        }}>
          <section role="dialog" aria-modal="true" aria-labelledby="support-auction-detail-title" className="max-h-[90vh] w-full max-w-3xl overflow-hidden rounded-2xl bg-white shadow-2xl">
            <header className="flex items-start justify-between border-b border-gray-100 px-5 py-4">
              <div>
                <h2 id="support-auction-detail-title" className="font-bold text-gray-900">Chi tiết phiên {selectedAuction.auctionCode}</h2>
                <p className="mt-1 text-xs text-gray-500">{detail?.product_name ?? selectedAuction.productName}</p>
              </div>
              <button type="button" onClick={closeDetail} aria-label="Đóng chi tiết" className="rounded-lg px-3 py-2 text-gray-500 hover:bg-gray-100">✕</button>
            </header>
            <div className="max-h-[calc(90vh-65px)] space-y-6 overflow-y-auto p-5 text-sm">
              {detailLoading && <p className="text-center text-xs text-gray-500">Đang tải chi tiết phiên...</p>}
              {detailError && (
                <div role="alert" className="flex items-center justify-between gap-3 rounded-lg border border-rose-100 bg-rose-50 px-3 py-2 text-xs text-rose-800">
                  <span>{detailError}</span>
                  <button type="button" onClick={() => void fetchDetail(selectedAuction.auctionId)} className="font-semibold underline">Thử lại</button>
                </div>
              )}
              {detail && (
                <>
                  {detail.image_url && <img src={detail.image_url} alt={detail.product_name} className="max-h-64 w-full rounded-xl bg-gray-50 object-contain" />}
                  <dl className="grid gap-4 sm:grid-cols-2">
                    <div><dt className="text-xs text-gray-500">Sản phẩm</dt><dd className="mt-1 font-semibold">{detail.product_name}</dd></div>
                    <div><dt className="text-xs text-gray-500">Người bán</dt><dd className="mt-1">{detail.seller_name}</dd></div>
                    <div><dt className="text-xs text-gray-500">Trạng thái</dt><dd className="mt-1"><AuctionStatus status={detail.status} /></dd></div>
                    <div><dt className="text-xs text-gray-500">Người thắng</dt><dd className="mt-1">{detail.winner_name ?? 'Chưa xác định'}</dd></div>
                    <div><dt className="text-xs text-gray-500">Giá khởi điểm</dt><dd className="mt-1">{formatMoney(detail.starting_price)}</dd></div>
                    <div><dt className="text-xs text-gray-500">Giá hiện tại</dt><dd className="mt-1 font-semibold">{formatMoney(detail.current_price)}</dd></div>
                    <div><dt className="text-xs text-gray-500">Giá cuối</dt><dd className="mt-1">{formatMoney(detail.final_price)}</dd></div>
                    <div><dt className="text-xs text-gray-500">Bước giá</dt><dd className="mt-1">{formatMoney(detail.bid_increment)}</dd></div>
                    <div><dt className="text-xs text-gray-500">Thời gian bắt đầu</dt><dd className="mt-1"><time dateTime={detail.start_at}>{vietnamDateTime(detail.start_at)}</time></dd></div>
                    <div><dt className="text-xs text-gray-500">Thời gian kết thúc</dt><dd className="mt-1"><time dateTime={detail.end_at}>{vietnamDateTime(detail.end_at)}</time></dd></div>
                    <div><dt className="text-xs text-gray-500">Số lượt đặt giá hợp lệ</dt><dd className="mt-1">{detail.bid_count}</dd></div>
                    {detail.cancellation_reason && <div><dt className="text-xs text-gray-500">Lý do hủy</dt><dd className="mt-1">{detail.cancellation_reason}</dd></div>}
                  </dl>

                  {detail.settlement && (
                    <section className="rounded-xl border border-gray-200 p-4">
                      <h3 className="font-semibold text-gray-800">Thanh toán & settlement</h3>
                      <dl className="mt-3 grid gap-3 text-xs sm:grid-cols-2">
                        <div><dt className="text-gray-500">Trạng thái settlement</dt><dd className="mt-1 font-medium">{detail.settlement.status}</dd></div>
                        <div><dt className="text-gray-500">Giá settlement</dt><dd className="mt-1">{formatMoney(detail.settlement.final_price)}</dd></div>
                        <div><dt className="text-gray-500">Mã đơn hàng</dt><dd className="mt-1">{detail.settlement.order_code ?? '—'}</dd></div>
                        <div><dt className="text-gray-500">Trạng thái đơn hàng</dt><dd className="mt-1">{detail.settlement.order_status ?? '—'}</dd></div>
                        <div><dt className="text-gray-500">Trạng thái thanh toán</dt><dd className="mt-1">{detail.settlement.payment_status ?? '—'}</dd></div>
                        <div><dt className="text-gray-500">Hạn thanh toán</dt><dd className="mt-1">{detail.settlement.payment_deadline_at ? vietnamDateTime(detail.settlement.payment_deadline_at) : '—'}</dd></div>
                      </dl>
                    </section>
                  )}

                  <section>
                    <div className="flex items-center justify-between gap-2">
                      <h3 className="font-semibold text-gray-800">Lịch sử đặt giá</h3>
                      {canViewBidHistory && bidHistory && <span className="text-xs text-gray-500">{bidHistory.totalItems} lượt</span>}
                    </div>
                    {!canViewBidHistory ? (
                      <p className="mt-2 text-xs text-gray-500">Tài khoản chưa được cấp quyền AUCTION.VIEW_BID_HISTORY.</p>
                    ) : (
                      <>
                        {bidError && (
                          <div role="alert" className="mt-2 flex items-center justify-between gap-3 rounded-lg border border-rose-100 bg-rose-50 px-3 py-2 text-xs text-rose-800">
                            <span>{bidError}</span>
                            <button type="button" onClick={() => void fetchBidHistory(selectedAuction.auctionId, bidPage)} className="font-semibold underline">Thử lại</button>
                          </div>
                        )}
                        {bidLoading ? <p className="mt-2 text-xs text-gray-500">Đang tải lịch sử đặt giá...</p> : bidHistory?.items.length ? (
                          <ul className="mt-2 divide-y divide-gray-100 rounded-lg border border-gray-200">
                            {bidHistory.items.map(bid => (
                              <li key={bid.bid_id} className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 text-xs">
                                <span><strong>{bid.bidder_name}</strong> · <time dateTime={bid.placed_at}>{vietnamDateTime(bid.placed_at)}</time> · {bid.status}</span>
                                <strong>{formatMoney(bid.bid_amount)}</strong>
                              </li>
                            ))}
                          </ul>
                        ) : !bidLoading && <p className="mt-2 text-xs text-gray-500">Chưa có lượt đặt giá.</p>}
                        {bidHistory && bidHistory.totalPages > 1 && (
                          <div className="mt-2 flex items-center justify-end gap-2 text-xs text-gray-500">
                            <button type="button" disabled={bidPage <= 1 || bidLoading} onClick={() => setBidPage(current => current - 1)} className="rounded border border-gray-200 px-2.5 py-1 disabled:opacity-40">Trước</button>
                            <span>Trang {bidPage} / {bidHistory.totalPages}</span>
                            <button type="button" disabled={bidPage >= bidHistory.totalPages || bidLoading} onClick={() => setBidPage(current => current + 1)} className="rounded border border-gray-200 px-2.5 py-1 disabled:opacity-40">Sau</button>
                          </div>
                        )}
                      </>
                    )}
                  </section>

                  <section>
                    <h3 className="font-semibold text-gray-800">Lịch sử trạng thái</h3>
                    {detail.status_history.length ? (
                      <ul className="mt-2 divide-y divide-gray-100 rounded-lg border border-gray-200">
                        {detail.status_history.map((item, index) => (
                          <li key={`${item.created_at}-${index}`} className="flex flex-wrap justify-between gap-2 px-3 py-2 text-xs">
                            <span>{item.old_status ? `${statusLabels[item.old_status] ?? item.old_status} → ` : ''}{statusLabels[item.new_status] ?? item.new_status}{item.reason ? ` · ${item.reason}` : ''}</span>
                            <time dateTime={item.created_at} className="text-gray-500">{vietnamDateTime(item.created_at)}</time>
                          </li>
                        ))}
                      </ul>
                    ) : <p className="mt-2 text-xs text-gray-500">Chưa có lịch sử thay đổi trạng thái.</p>}
                  </section>
                </>
              )}
            </div>
          </section>
        </div>
      )}
    </div>
  );
}
