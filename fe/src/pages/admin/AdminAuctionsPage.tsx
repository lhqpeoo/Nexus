import { Pagination } from '../../components/ui/Pagination';
import { AdminSummaryCards } from '../../components/shared/AdminSummaryCards';
import { AdminRowAction } from '../../components/shared/AdminRowAction';
import { useState, useEffect, useCallback, useRef } from 'react';
import { Icon } from '../../components/common/primitives';
import { useAuth } from '../../context/AuthContext';
import { useNotifications } from '../../features/notifications/context/NotificationContext';
import { toast } from 'sonner';
import { vietnamDateTime } from '../../utils/date-time';
import {
  adminService,
  subscribeAdminRealtime,
  type AdminAuctionDetailDto,
  type AdminAuctionOverviewItemDto,
  type AdminAuctionListResponseDto,
} from '../../services/admin.service';

const auctionStatusLabels: Record<string, string> = {
  DRAFT: 'Bản nháp',
  SCHEDULED: 'Đã lên lịch',
  ACTIVE: 'Đang diễn ra',
  ENDED: 'Đã kết thúc',
  SETTLED: 'Đã quyết toán',
  CANCELLED: 'Đã hủy',
};

function formatAuctionMoney(value: string): string {
  return `${new Intl.NumberFormat('vi-VN').format(BigInt(value))} đ`;
}

const auctionHistoryDescriptions: Record<string, string> = {
  'Scheduled auction started': 'Phiên đấu giá đã bắt đầu theo lịch.',
  'Auction ended and winner determined': 'Phiên đấu giá kết thúc và đã xác định người thắng.',
  'Admin ended auction early for demo': 'Quản trị viên đã kết thúc phiên trước thời hạn.',
  'Auction ended without valid bids': 'Phiên đấu giá kết thúc mà không có lượt đặt giá hợp lệ.',
};

function StatusBadge({ status }: { status: string }) {
  const configs: Record<string, { label: string; cls: string; dot: string }> = {
    ACTIVE: {
      label: 'Đang diễn ra',
      cls: 'bg-emerald-50 text-emerald-700 border-emerald-200',
      dot: 'bg-emerald-500 animate-pulse',
    },
    DRAFT: {
      label: 'Bản nháp',
      cls: 'bg-gray-100 text-gray-700 border-gray-200',
      dot: 'bg-gray-500',
    },
    SCHEDULED: {
      label: 'Đã lên lịch',
      cls: 'bg-blue-50 text-blue-700 border-blue-200',
      dot: 'bg-blue-500',
    },
    ENDED: {
      label: 'Đã kết thúc',
      cls: 'bg-orange-50 text-orange-700 border-orange-200',
      dot: 'bg-orange-500',
    },
    SETTLED: {
      label: 'Đã quyết toán',
      cls: 'bg-violet-50 text-violet-700 border-violet-200',
      dot: 'bg-violet-500',
    },
    CANCELLED: {
      label: 'Đã hủy',
      cls: 'bg-rose-50 text-rose-700 border-rose-200',
      dot: 'bg-rose-500',
    },
  };
  const c = configs[status] ?? {
    label: status,
    cls: 'bg-gray-100 text-gray-700 border-gray-200',
    dot: 'bg-gray-500',
  };
  return (
    <span className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-semibold border ${c.cls}`}>
      <span className={`w-1.5 h-1.5 rounded-full ${c.dot}`} />
      {c.label}
    </span>
  );
}

export function AdminAuctionsPage() {
  const { session } = useAuth();
  const isAdmin = session?.user.roles.includes('ADMIN') ?? false;
  const permissions = session?.user.permissions ?? [];
  const canList = isAdmin && permissions.includes('AUCTION.LIST');
  const canView = isAdmin && permissions.includes('AUCTION.VIEW');
  const canCancel = isAdmin && permissions.includes('AUCTION.ADMIN_CANCEL');
  const { notifications, loading: notificationsLoading } = useNotifications();
  const [auctions, setAuctions] = useState<AdminAuctionOverviewItemDto[]>([]);
  const [summary, setSummary] = useState<AdminAuctionListResponseDto['summary']>({
    totalAuctions: 0,
    activeCount: 0,
    scheduledCount: 0,
    settledCount: 0,
    cancelledCount: 0,
    totalBids: 0,
  });
  const [pagination, setPagination] = useState({ totalItems: 0, pageSize: 20 });
  const [searchQuery, setSearchQuery] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [filterStatus, setFilterStatus] = useState('ALL');
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [toastMsg, setToastMsg] = useState('');
  const [toastIsError, setToastIsError] = useState(false);
  const [loadError, setLoadError] = useState('');
  const [detailTarget, setDetailTarget] = useState<AdminAuctionOverviewItemDto | null>(null);
  const [detail, setDetail] = useState<AdminAuctionDetailDto | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [detailError, setDetailError] = useState('');
  const [confirmEarlyEnd, setConfirmEarlyEnd] = useState(false);
  const [submittingEarlyEnd, setSubmittingEarlyEnd] = useState(false);
  const [earlyEndError, setEarlyEndError] = useState('');
  const [imageUnavailable, setImageUnavailable] = useState(false);
  const [cancelTarget, setCancelTarget] = useState<AdminAuctionOverviewItemDto | null>(null);
  const [submittingCancel, setSubmittingCancel] = useState(false);
  const mountedRef = useRef(true);
  const seenNotificationIds = useRef<Set<string> | null>(null);

  useEffect(() => {
    const timer = window.setTimeout(() => setDebouncedSearch(searchQuery.trim()), 280);
    return () => window.clearTimeout(timer);
  }, [searchQuery]);

  const fetchAuctions = useCallback(
    async (silent = false) => {
      if (!canList) return;
      if (!silent) setLoading(true);
      setLoadError('');
      try {
        const res = await adminService.getAuctions({
          search: debouncedSearch,
          status: filterStatus,
          page,
        });
        if (!mountedRef.current) return;
        setAuctions(res.items);
        setSummary(res.summary);
        setPagination({ totalItems: res.totalItems, pageSize: res.pageSize });
      } catch (err) {
        if (!mountedRef.current) return;
        setLoadError(err instanceof Error ? err.message : 'Không thể tải danh sách phiên đấu giá.');
      } finally {
        if (mountedRef.current) setLoading(false);
      }
    },
    [canList, debouncedSearch, filterStatus, page]
  );

  useEffect(() => {
    setPage(1);
  }, [debouncedSearch, filterStatus]);

  useEffect(() => {
    mountedRef.current = true;
    void fetchAuctions(false);
    return () => {
      mountedRef.current = false;
    };
  }, [fetchAuctions]);

  useEffect(() => {
    if (!canList) return;
    const unsubscribe = subscribeAdminRealtime(
      ['auctions'],
      () => {
        void fetchAuctions(true);
      },
    );
    return unsubscribe;
  }, [canList, fetchAuctions]);

  useEffect(() => {
    if (notificationsLoading) return;
    if (seenNotificationIds.current === null) {
      seenNotificationIds.current = new Set(notifications.map(item => item.notificationId));
      return;
    }
    for (const notification of notifications) {
      if (notification.notificationId.startsWith('local-') ||
        seenNotificationIds.current.has(notification.notificationId)) continue;
      seenNotificationIds.current.add(notification.notificationId);
      toast(notification.title, { description: notification.content });
    }
  }, [notifications, notificationsLoading]);

  const openDetail = async (auction: AdminAuctionOverviewItemDto) => {
    setDetailTarget(auction);
    setDetail(null);
    setDetailError('');
    setConfirmEarlyEnd(false);
    setEarlyEndError('');
    setImageUnavailable(false);
    setDetailLoading(true);
    try {
      setDetail(await adminService.getAuctionDetail(auction.auctionId));
    } catch (err) {
      setDetailError(err instanceof Error ? err.message : 'Không thể tải chi tiết phiên đấu giá.');
    } finally {
      setDetailLoading(false);
    }
  };

  const handleCancel = async () => {
    if (!cancelTarget) return;
    setSubmittingCancel(true);
    try {
      const res = await adminService.cancelAuction(cancelTarget.auctionId);
      setCancelTarget(null);
      setToastMsg(res.message);
      setToastIsError(false);
      void fetchAuctions(true);
      if (detailTarget?.auctionId === cancelTarget.auctionId) void openDetail(cancelTarget);
    } catch (err) {
      setToastMsg(err instanceof Error ? err.message : 'Không thể hủy phiên đấu giá.');
      setToastIsError(true);
    } finally {
      setSubmittingCancel(false);
    }
  };

  const handleEarlyEnd = async () => {
    if (!detail?.can_end_early || submittingEarlyEnd) return;
    setSubmittingEarlyEnd(true);
    setEarlyEndError('');
    try {
      const settled = await adminService.endAuctionEarly(detail.auction_id);
      setDetail(settled);
      setConfirmEarlyEnd(false);
      setToastIsError(false);
      setToastMsg(settled.winner_name ? `Đã kết thúc phiên. Người thắng là ${settled.winner_name}.` : 'Đã kết thúc phiên. Không có người thắng.');
      void fetchAuctions(true);
    } catch (err) {
      setEarlyEndError(err instanceof Error ? err.message : 'Không thể kết thúc phiên đấu giá.');
    } finally {
      setSubmittingEarlyEnd(false);
    }
  };

  if (!isAdmin || !canList) {
    return (
      <div role="alert" className="rounded-2xl border border-amber-200 bg-amber-50 p-6 text-sm text-amber-900">
        Bạn cần vai trò Admin và quyền AUCTION.LIST để xem danh sách đấu giá.
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {toastMsg && (
        <div role={toastIsError ? 'alert' : 'status'} className={`p-4 rounded-xl border text-xs font-semibold flex items-center justify-between shadow-xs ${toastIsError ? 'bg-rose-50 border-rose-200 text-rose-800' : 'bg-emerald-50 border-emerald-200 text-emerald-800'}`}>
          <div className="flex items-center gap-2">
            <span className={`w-2 h-2 rounded-full animate-ping ${toastIsError ? 'bg-rose-500' : 'bg-emerald-500'}`} />
            <span>{toastMsg}</span>
          </div>
          <button
            type="button"
            onClick={() => { setToastMsg(''); setToastIsError(false); }}
            className={`font-bold cursor-pointer ${toastIsError ? 'text-rose-600 hover:text-rose-800' : 'text-emerald-600 hover:text-emerald-800'}`}
          >
            ✕
          </button>
        </div>
      )}

      {/* HEADER */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <div className="text-[11px] text-gray-400 font-medium">
            <span>Thương mại &amp; Đấu giá &gt; Đấu giá</span>
          </div>
          <h1 className="text-xl font-black text-gray-900 tracking-tight mt-0.5">
            Quản lý phiên đấu giá
          </h1>
          <p className="text-xs text-gray-500 mt-1">
            Theo dõi dữ liệu phiên đấu giá từ hệ thống.
          </p>
        </div>
      </div>

      {/* KPI SUMMARY */}
      <AdminSummaryCards items={[
          {
            label: 'TỔNG PHIÊN ĐẤU GIÁ (DB)',
            value: summary.totalAuctions.toLocaleString('vi-VN'),
            sub: `${summary.totalBids.toLocaleString('vi-VN')} lượt đặt giá hợp lệ`,          },
          {
            label: 'ĐANG DIỄN RA (ACTIVE)',
            value: summary.activeCount.toLocaleString('vi-VN'),
            sub: `${summary.scheduledCount} phiên sắp bắt đầu`,          },
          {
            label: 'ĐÃ CHỐT PHIÊN (SETTLED)',
            value: summary.settledCount.toLocaleString('vi-VN'),
            sub: 'Đã xác định người thắng phiên',          },
          {
            label: 'ĐÃ HỦY',
            value: summary.cancelledCount.toLocaleString('vi-VN'),
            sub: 'Trừ -10 điểm nếu bùng thanh toán 24h',          },
        ].map(card=>({key:card.label,label:card.label,value:card.value,detail:card.sub}))}/>


      {/* FILTER BAR */}
      <div className="bg-white p-4 rounded-2xl border border-gray-200/80 shadow-xs flex flex-col md:flex-row items-stretch md:items-center gap-3">
        <div className="relative flex-1">
          <div className="absolute left-3.5 top-1/2 -translate-y-1/2 text-gray-400">
            <Icon name="search" size={15} />
          </div>
          <input
            type="text"
            value={searchQuery}
            onChange={e => setSearchQuery(e.target.value)}
            placeholder="Tìm kiếm mã phiên, sản phẩm, người bán..."
            className="w-full pl-9 pr-4 py-2.5 bg-gray-50/80 border border-gray-200 rounded-xl text-xs text-gray-800 placeholder-gray-400 focus:outline-none focus:ring-2 focus:ring-emerald-500 focus:bg-white transition-all"
          />
        </div>
        <select
          value={filterStatus}
          onChange={e => setFilterStatus(e.target.value)}
          className="w-full md:w-56 px-3 py-2.5 bg-gray-50 border border-gray-200 rounded-xl text-xs text-gray-700 font-medium focus:outline-none focus:ring-2 focus:ring-emerald-500 cursor-pointer"
        >
          <option value="ALL">Tất cả trạng thái</option>
          <option value="DRAFT">Bản nháp (DRAFT)</option>
          <option value="SCHEDULED">Sắp bắt đầu (SCHEDULED)</option>
          <option value="ACTIVE">Đang diễn ra (ACTIVE)</option>
          <option value="ENDED">Đã kết thúc (ENDED)</option>
          <option value="SETTLED">Đã quyết toán (SETTLED)</option>
          <option value="CANCELLED">Đã hủy (CANCELLED)</option>
        </select>
      </div>

      {/* AUCTIONS TABLE */}
      <div className="bg-white rounded-2xl border border-gray-200/80 shadow-xs overflow-hidden">
        {loading ? (
          <div className="py-16 flex flex-col items-center justify-center gap-2 text-xs text-gray-500">
            <div className="w-7 h-7 rounded-full border-2 border-emerald-600 border-t-transparent animate-spin" />
            <span>Đang đồng bộ danh sách phiên đấu giá từ PostgreSQL...</span>
          </div>
        ) : loadError ? (
          <div role="alert" className="py-16 text-center text-sm text-rose-700">
            <p>{loadError}</p>
            <button type="button" onClick={() => void fetchAuctions(false)} className="mt-3 rounded-lg border border-rose-200 px-3 py-2 font-semibold">
              Thử lại
            </button>
          </div>
        ) : auctions.length === 0 ? (
          <div className="py-16 text-center text-xs text-gray-500">
            Không có phiên đấu giá nào khớp với bộ lọc hiện tại.
          </div>
        ) : (
          <table className="w-full text-xs border-collapse">
            <thead>
              <tr className="bg-gray-50/70 border-b border-gray-200/80 text-[10.5px] font-extrabold text-gray-500 uppercase tracking-wider">
                <th className="py-3.5 px-4 text-left">MÃ PHIÊN</th>
                <th className="py-3.5 px-4 text-left">SẢN PHẨM &amp; NGƯỜI BÁN</th>
                <th className="py-3.5 px-4 text-left">KHỞI ĐIỂM / BƯỚC GIÁ</th>
                <th className="py-3.5 px-4 text-left">MỨC GIÁ HIỆN TẠI</th>
                <th className="py-3.5 px-4 text-left">TRẠNG THÁI ĐẤU GIÁ</th>
                <th className="py-3.5 px-4 text-left">THỜI GIAN KẾT THÚC</th>
                <th className="py-3.5 px-4 text-left">Thao tác</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100">
              {auctions.map(auction => (
                <tr key={auction.auctionId} className="hover:bg-gray-50/80 transition-colors">
                  <td className="py-4 px-4">
                    <span className="rounded border border-emerald-200 bg-emerald-50 px-2 py-0.5 font-mono text-[11px] font-bold text-emerald-700">{auction.auctionCode}</span>
                  </td>
                  <td className="py-4 px-4">
                    <div className="font-bold text-gray-900 line-clamp-1">{auction.productName}</div>
                    <div className="text-[10.5px] text-gray-500 mt-0.5">
                      Seller: <strong>{auction.sellerName}</strong> • {auction.bidCount} lượt đặt giá
                    </div>
                  </td>
                  <td className="py-4 px-4">
                    <div className="font-semibold text-gray-700">{formatAuctionMoney(auction.startingPrice)}</div>
                    <div className="text-[10.5px] text-emerald-600 mt-0.5">Bước giá: +{formatAuctionMoney(auction.bidIncrement)}</div>
                  </td>
                  <td className="py-4 px-4">
                    <div className="font-black text-gray-900">{formatAuctionMoney(auction.currentPrice)}</div>
                  </td>
                  <td className="py-4 px-4">
                    <StatusBadge status={auction.status} />
                  </td>
                  <td className="py-4 px-4 text-gray-600 font-medium">
                    <time dateTime={auction.endAt}>{vietnamDateTime(auction.endAt)}</time>
                  </td>
                  <td className="py-4 px-4 text-left align-middle">
                    <div className="flex items-center gap-2">
                      {canView && <AdminRowAction action="view" label={`Xem phiên ${auction.auctionCode}`} onClick={() => void openDetail(auction)} />}
                      {canCancel && <AdminRowAction action="delete" label={`Hủy phiên ${auction.auctionCode}`} onClick={() => setCancelTarget(auction)} />}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-gray-200/80 bg-gray-50/60 px-6 py-4 text-xs text-gray-500">
          <div>
            Hiển thị <strong>{auctions.length}</strong> / <strong>{pagination.totalItems}</strong> phiên phù hợp
          </div>
          <Pagination page={page} totalPages={Math.ceil(pagination.totalItems / pagination.pageSize)} onPageChange={setPage} disabled={loading} />
        </div>
      </div>

      {detailTarget && (
        <div
          className="fixed inset-0 z-40 flex items-center justify-center bg-slate-900/50 p-4"
          onClick={() => { if (!submittingEarlyEnd) setDetailTarget(null); }}
        >
          <section
            role="dialog"
            aria-modal="true"
            aria-labelledby="admin-auction-detail-title"
            onClick={event => event.stopPropagation()}
            className="max-h-[90vh] w-full max-w-3xl overflow-y-auto rounded-2xl bg-white shadow-2xl"
          >
            <header className="flex flex-wrap items-center justify-between gap-3 border-b border-gray-200 px-6 py-4">
              <div>
                <h2 id="admin-auction-detail-title" className="font-bold text-gray-900">
                  Chi tiết phiên {detailTarget.auctionCode}
                </h2>
                {detail && <p className="mt-1 text-xs text-gray-500">{detail.product_name}</p>}
              </div>
              <div className="ml-auto flex items-center gap-2">
                {detail?.can_end_early && !detailLoading && !detailError && (
                  <button
                    type="button"
                    aria-expanded={confirmEarlyEnd}
                    disabled={submittingEarlyEnd}
                    onClick={() => { setConfirmEarlyEnd(!confirmEarlyEnd); setEarlyEndError(''); }}
                    className="inline-flex items-center gap-2 rounded-lg border border-amber-200 bg-white px-3 py-2 text-sm font-semibold text-amber-900 hover:bg-amber-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-600 disabled:opacity-50"
                  >
                    <span aria-hidden="true"><Icon name="gavel" size={16} /></span>
                    Kết thúc phiên
                  </button>
                )}
                <button type="button" onClick={() => setDetailTarget(null)} disabled={submittingEarlyEnd} aria-label="Đóng chi tiết" className="rounded-lg px-3 py-2 text-gray-500 hover:bg-gray-100 disabled:opacity-50">✕</button>
              </div>
            </header>
            {detailLoading ? (
              <p role="status" className="p-8 text-center text-sm text-gray-500">Đang tải chi tiết phiên đấu giá...</p>
            ) : detailError ? (
              <p role="alert" className="p-8 text-center text-sm text-rose-700">{detailError}</p>
            ) : detail ? (
              <div className="space-y-6 p-6 text-sm">
                {detail.can_end_early && confirmEarlyEnd && (
                  <div className="rounded-xl border border-amber-200 bg-amber-50 p-4">
                    <p className="text-amber-950">Phiên sẽ dừng nhận lượt đặt giá ngay. Lượt đặt hợp lệ cao nhất sẽ thắng. Nếu chưa có lượt hợp lệ, phiên sẽ kết thúc mà không có người thắng.</p>
                    {earlyEndError && <p role="alert" className="mt-2 text-rose-700">{earlyEndError}</p>}
                    <div className="mt-3 flex flex-wrap gap-2">
                      <button type="button" disabled={submittingEarlyEnd} onClick={() => void handleEarlyEnd()} className="rounded-lg bg-amber-800 px-3 py-2 font-semibold text-white disabled:opacity-50">{submittingEarlyEnd ? 'Đang chốt phiên…' : 'Xác nhận kết thúc'}</button>
                      <button type="button" disabled={submittingEarlyEnd} onClick={() => { setConfirmEarlyEnd(false); setEarlyEndError(''); }} className="rounded-lg px-3 py-2 font-medium text-amber-950 disabled:opacity-50">Quay lại</button>
                    </div>
                  </div>
                )}
                {detail.image_url && !imageUnavailable ? (
                  <img
                    src={detail.image_url}
                    alt={detail.product_name}
                    onError={() => setImageUnavailable(true)}
                    className="max-h-80 w-full rounded-xl bg-gray-50 object-contain"
                  />
                ) : (
                  <div className="grid min-h-40 place-items-center rounded-xl bg-gray-50 text-sm text-gray-500">
                    Không có ảnh sản phẩm.
                  </div>
                )}
                <dl className="grid gap-4 sm:grid-cols-2">
                  <div><dt className="text-xs text-gray-500">Trạng thái</dt><dd className="mt-1"><StatusBadge status={detail.status} /></dd></div>
                  <div><dt className="text-xs text-gray-500">Giá hiện tại</dt><dd className="mt-1 font-semibold">{formatAuctionMoney(detail.current_price)}</dd></div>
                  <div><dt className="text-xs text-gray-500">Giá khởi điểm</dt><dd className="mt-1">{formatAuctionMoney(detail.starting_price)}</dd></div>
                  <div><dt className="text-xs text-gray-500">Bước giá</dt><dd className="mt-1">{formatAuctionMoney(detail.bid_increment)}</dd></div>
                  <div><dt className="text-xs text-gray-500">Thời gian bắt đầu</dt><dd className="mt-1"><time dateTime={detail.start_at}>{vietnamDateTime(detail.start_at)}</time></dd></div>
                  <div><dt className="text-xs text-gray-500">Thời gian kết thúc</dt><dd className="mt-1"><time dateTime={detail.end_at}>{vietnamDateTime(detail.end_at)}</time></dd></div>
                  <div><dt className="text-xs text-gray-500">Số lượt đặt giá</dt><dd className="mt-1">{detail.bid_count}</dd></div>
                  <div><dt className="text-xs text-gray-500">Giá cuối</dt><dd className="mt-1">{detail.final_price ? formatAuctionMoney(detail.final_price) : '—'}</dd></div>
                  {detail.settlement && <div><dt className="text-xs text-gray-500">Người thắng</dt><dd className="mt-1 font-semibold">{detail.winner_name ?? 'Không có người thắng'}</dd></div>}
                  {detail.cancellation_reason && <div><dt className="text-xs text-gray-500">Lý do hủy</dt><dd className="mt-1">{detail.cancellation_reason}</dd></div>}
                </dl>
                <section>
                  <h3 className="font-semibold text-gray-800">Lượt đặt giá gần đây</h3>
                  {detail.recent_bids.length ? (
                    <ul className="mt-2 divide-y divide-gray-100 rounded-lg border border-gray-200">
                      {detail.recent_bids.map(bid => <li key={bid.bid_id} className="flex justify-between gap-4 px-3 py-2 text-xs"><span><strong>{bid.bidder_name}</strong> · <time dateTime={bid.placed_at}>{vietnamDateTime(bid.placed_at)}</time> · {bid.status}</span><strong>{formatAuctionMoney(bid.bid_amount)}</strong></li>)}
                    </ul>
                  ) : <p className="mt-2 text-xs text-gray-500">Chưa có lượt đặt giá.</p>}
                </section>
                <section>
                  <h3 className="font-semibold text-gray-800">Lịch sử trạng thái</h3>
                  {detail.status_history.length ? (
                    <ul className="mt-2 divide-y divide-gray-100 rounded-lg border border-gray-200">
                      {detail.status_history.map((item, index) => {
                        const newStatus = `${auctionStatusLabels[item.new_status] ?? item.new_status} (${item.new_status})`;
                        const statusTransition = item.old_status
                          ? `${auctionStatusLabels[item.old_status] ?? item.old_status} (${item.old_status}) → ${newStatus}`
                          : newStatus;
                        const description = item.reason
                          ? auctionHistoryDescriptions[item.reason] ?? item.reason
                          : null;
                        return (
                          <li key={`${item.created_at}-${index}`} className="px-3 py-2 text-xs">
                            <strong>{statusTransition}</strong>
                            <time dateTime={item.created_at} className="ml-2 text-gray-500">
                              {vietnamDateTime(item.created_at)}
                            </time>
                            {description && <p className="mt-1 text-gray-600">Mô tả: {description}</p>}
                          </li>
                        );
                      })}
                    </ul>
                  ) : <p className="mt-2 text-xs text-gray-500">Chưa có lịch sử trạng thái.</p>}
                </section>
              </div>
            ) : null}
          </section>
        </div>
      )}

      {cancelTarget && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-[1px] p-4"
          onClick={() => setCancelTarget(null)}
        >
          <div
            onClick={event => event.stopPropagation()}
            className="w-full max-w-md bg-white rounded-2xl shadow-2xl border border-gray-200 overflow-hidden"
          >
            <div className="px-6 py-4 bg-rose-600 text-white flex items-center justify-between">
              <div>
                <h3 className="text-sm font-black mt-0.5">
                  Hủy phiên {cancelTarget.auctionCode}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setCancelTarget(null)}
                className="text-rose-100 hover:text-white font-bold cursor-pointer"
              >
                ✕
              </button>
            </div>
            <div className="p-6 space-y-4 text-xs">
              <p className="text-gray-600 leading-relaxed">
                Xác nhận hủy phiên đấu giá <strong>{cancelTarget.productName}</strong>? Sau khi hủy, hệ thống sẽ chặn các lượt đặt giá và settlement tiếp theo.
              </p>
              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setCancelTarget(null)}
                  className="px-4 py-2 rounded-xl border border-gray-200 text-gray-700 font-bold hover:bg-gray-50 cursor-pointer"
                >
                  Hủy bỏ
                </button>
                <button
                  type="button"
                  disabled={submittingCancel}
                  onClick={() => void handleCancel()}
                  className="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white font-bold cursor-pointer disabled:opacity-60"
                >
                  {submittingCancel ? 'Đang hủy...' : 'Xác nhận hủy phiên'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
