import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { toast } from 'sonner';
import { Button, Icon } from '../../../components/common/primitives';
import { navigateToPath } from '../../../components/ui/RouterShim';
import { BuyerOrderRatingDialog } from '../../iam/components/BuyerOrderRatingDialog';
import { BuyerComplaintsList } from '../../reputation/components/BuyerComplaintsList';
import { BuyerOrderComplaintDialog } from '../../reputation/components/BuyerOrderComplaintDialog';
import { buyerComplaintsPath } from '../../reputation/services/complaint-notification-path';
import { orderComplaintService, type OrderComplaint } from '../../reputation/services/order-complaint-service';
import { BuyerOrderCard } from './BuyerOrderCard';
import { checkoutService } from '../services/checkout-service';
import type { Order } from '../types/checkout-types';
import { BuyerOrderDetail } from './BuyerOrderDetail';

import { orderStatusFilters, type OrderStatusFilter, type OrderDateFilter, type OrderSort } from '../types/buyer-order-presentation';
export { getOrderStatusPresentation, filterBuyerOrders } from '../types/buyer-order-presentation';

function orderTabClass(active: boolean) {
  return `flex shrink-0 items-center gap-2 rounded-md px-3 py-2 text-[9px] font-semibold transition-colors ${active ? 'bg-[#16835d] text-white shadow-sm' : 'text-[#536178] hover:bg-[#f3f7f5]'}`;
}

export function BuyerOrdersPage({ cartClearFailed = false, showComplaints = false, linkedComplaintId }: {
  cartClearFailed?: boolean;
  showComplaints?: boolean;
  linkedComplaintId?: string;
}) {
  const [orders, setOrders] = useState<Order[]>([]);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const [retry, setRetry] = useState(0);
  const [activeFilter, setActiveFilter] = useState<OrderStatusFilter>('ALL');
  const [search, setSearch] = useState('');
  const [searchQuery, setSearchQuery] = useState('');
  const [dateFilter, setDateFilter] = useState<OrderDateFilter>('ALL');
  const [sort, setSort] = useState<OrderSort>('NEWEST');
  const [page, setPage] = useState(1);
  const [pagination, setPagination] = useState<{ page: number; totalPages: number }>();
  const [orderCounts, setOrderCounts] = useState<Record<OrderStatusFilter, number>>();
  const [selectedOrderId, setSelectedOrderId] = useState<string | null>(null);
  const [ratingOrder, setRatingOrder] = useState<Order | null>(null);
  const [complaintOrder, setComplaintOrder] = useState<Order | null>(null);
  const [complaints, setComplaints] = useState<OrderComplaint[]>([]);
  const complaintsByOrder = useMemo(() => new Map(complaints.map(item => [item.orderCode, item])), [complaints]);
  const [confirmingId, setConfirmingId] = useState<string>();
  const confirming = useRef(false);

  async function confirmReceipt(orderId: string) {
    if (confirming.current) return;
    confirming.current = true;
    setConfirmingId(orderId);
    try {
      const receipt = await checkoutService.confirmReceipt(orderId);
      setOrders(current => current.map(order => order.orderId === orderId ? { ...order, ...receipt } : order));
      setPage(1);
      setActiveFilter('RATING');
      toast.success('Đã xác nhận nhận hàng. Bạn có thể đánh giá giao dịch.');
    } catch (cause) {
      toast.error(cause instanceof Error ? cause.message : 'Không thể xác nhận nhận hàng.');
      setRetry(value => value + 1);
      void refreshComplaints();
    } finally {
      confirming.current = false;
      setConfirmingId(undefined);
    }
  }

  useEffect(() => {
    const timer = window.setTimeout(() => {
      const nextQuery = search.trim();
      if (nextQuery !== searchQuery) {
        setSearchQuery(nextQuery);
        setPage(1);
      }
    }, 300);
    return () => window.clearTimeout(timer);
  }, [search, searchQuery]);

  useEffect(() => {
    if (showComplaints) return;
    const controller = new AbortController();
    setLoading(true);
    setError('');
    void checkoutService.listOrders({ page, status: activeFilter, search: searchQuery, period: dateFilter, sort }, controller.signal)
      .then(result => {
        if (controller.signal.aborted) return;
        setOrders(result.items);
        setOrderCounts(result.counts);
        setPagination({ page: result.page, totalPages: Math.max(1, Math.ceil(result.total / result.pageSize)) });
      })
      .catch(cause => {
        if (!controller.signal.aborted) setError(cause instanceof Error ? cause.message : 'Không tải được đơn hàng từ máy chủ.');
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [activeFilter, dateFilter, page, retry, searchQuery, showComplaints, sort]);

  const refreshComplaints = useCallback(async (signal?: AbortSignal) => {
    try {
      const result = await orderComplaintService.listForBuyer(signal);
      if (!signal?.aborted) setComplaints(result);
    } catch (cause) {
      if (!signal?.aborted) toast.error(cause instanceof Error ? cause.message : 'Không tải được khiếu nại.');
    }
  }, []);

  useEffect(() => {
    if (showComplaints || activeFilter !== 'COMPLETED') return;
    const controller = new AbortController();
    void refreshComplaints(controller.signal);
    return () => controller.abort();
  }, [activeFilter, showComplaints, refreshComplaints]);

  const selectedOrder = orders.find(order => order.orderId === selectedOrderId);
  if (selectedOrder && !showComplaints) {
    return <BuyerOrderDetail order={selectedOrder} onBack={() => setSelectedOrderId(null)} onCancelled={() => { setSelectedOrderId(null); setRetry(value => value + 1); }} />;
  }

  return (
    <div data-ui="buyer-orders-page" className="mx-auto min-h-[calc(100vh-150px)] max-w-[1180px] bg-[#f5f8fc] px-4 py-7 text-[#26344a] sm:px-5 lg:px-0">
      <div className="mb-3 text-[9px] text-[#8995a8]">
        <a href="/buyer/products" className="hover:text-[#16835d]">Trang chủ</a>
        <span className="mx-2">›</span>
        <span className="font-semibold text-[#16835d]">Đơn hàng của tôi</span>
      </div>
      <div className="mb-4">
        <h1 className="mb-1 text-[23px] font-semibold tracking-tight text-[#23334b]">Đơn hàng của tôi</h1>
        <p className="mb-0 text-[10px] text-[#8793a6]">Theo dõi trạng thái, xem lịch sử và quản lý các đơn hàng bạn đã đặt trên NEXUS Marketplace &amp; Auction.</p>
      </div>
      {cartClearFailed && <p role="alert" className="mb-4 rounded border border-[#f0c9cc] bg-[#fff5f5] p-3 text-[10px] text-[#b4232d]">Đơn hàng đã được tạo nhưng giỏ hàng chưa xóa hết sản phẩm. Vui lòng kiểm tra lại giỏ hàng.</p>}
      <nav aria-label="Đơn hàng và khiếu nại" className="mb-2 flex gap-1 overflow-x-auto rounded-lg border border-[#e8edf3] bg-white p-1.5 shadow-[0_3px_12px_rgba(27,48,74,0.04)]">
        {orderStatusFilters.map(filter => (
          <button
            key={filter.value}
            type="button"
            aria-pressed={!showComplaints && activeFilter === filter.value}
            onClick={() => {
              setActiveFilter(filter.value);
              setPage(1);
              setSelectedOrderId(null);
              if (showComplaints) navigateToPath('/buyer/orders');
            }}
            className={orderTabClass(!showComplaints && activeFilter === filter.value)}
          >
            {filter.label}
            {orderCounts && <span className={`rounded-full px-1.5 py-0.5 text-[8px] ${!showComplaints && activeFilter === filter.value ? 'bg-white/20 text-white' : 'bg-[#edf1f5] text-[#758196]'}`}>
              {orderCounts[filter.value]}
            </span>}
          </button>
        ))}
        <button type="button" aria-pressed={showComplaints} className={orderTabClass(showComplaints)}
          onClick={() => { if (!showComplaints) navigateToPath(buyerComplaintsPath()); }}>
          Khiếu nại
        </button>
      </nav>

      {showComplaints ? <BuyerComplaintsList key={linkedComplaintId} complaintId={linkedComplaintId}
        onCloseLinkedComplaint={() => navigateToPath(buyerComplaintsPath(), { replace: true })} /> : <>
      {error && <div role="alert" className="mb-4 flex items-center justify-between gap-3 rounded border border-[#f0c9cc] bg-[#fff5f5] p-3 text-[10px] text-[#b4232d]"><span>{error}</span><Button variant="secondary" onClick={() => setRetry(value => value + 1)}>Thử lại</Button></div>}

      <section aria-label="Tìm và sắp xếp đơn hàng" className="mb-2 grid gap-2 rounded-lg border border-[#e8edf3] bg-white p-2 shadow-[0_3px_12px_rgba(27,48,74,0.04)] md:grid-cols-[minmax(0,1fr)_180px_160px]">
        <label className="flex h-9 min-w-0 items-center gap-2 rounded-md border border-[#e4eaf0] px-3 text-[#94a0b0] focus-within:border-[#78bba0]">
          <svg aria-hidden="true" viewBox="0 0 24 24" className="h-4 w-4 shrink-0" fill="none" stroke="currentColor" strokeWidth="1.8"><circle cx="10.8" cy="10.8" r="6.8" /><path d="m16 16 4.5 4.5" /></svg>
          <input
            aria-label="Tìm đơn hàng"
            value={search}
            maxLength={255}
            onChange={event => setSearch(event.target.value)}
            placeholder="Tìm kiếm theo mã đơn hàng hoặc tên sản phẩm..."
            className="w-full border-0 bg-transparent text-[9px] text-[#42536c] outline-none placeholder:text-[#a0aaba]"
          />
        </label>
        <select aria-label="Lọc theo thời gian đặt hàng" value={dateFilter} onChange={event => { setDateFilter(event.target.value as OrderDateFilter); setPage(1); }} className="h-9 rounded-md border border-[#e4eaf0] bg-white px-2 text-[9px] text-[#65738a] outline-none focus:border-[#78bba0]">
          <option value="ALL">Thời gian đặt hàng: Tất cả</option>
          <option value="30_DAYS">Trong 30 ngày qua</option>
          <option value="90_DAYS">Trong 90 ngày qua</option>
        </select>
        <select aria-label="Sắp xếp đơn hàng" value={sort} onChange={event => { setSort(event.target.value as OrderSort); setPage(1); }} className="h-9 rounded-md border border-[#e4eaf0] bg-white px-2 text-[9px] text-[#65738a] outline-none focus:border-[#78bba0]">
          <option value="NEWEST">Sắp xếp: Mới nhất</option>
          <option value="OLDEST">Sắp xếp: Cũ nhất</option>
        </select>
      </section>

      {loading ? <p role="status" className="rounded-lg border border-[#e2e9e5] bg-white p-8 text-center text-[11px] text-[#718096]">Đang tải đơn hàng…</p> : error ? null : orderCounts?.ALL === 0 ? (
        <section className="rounded-lg border border-[#e2e9f0] bg-white p-10 text-center shadow-[0_3px_12px_rgba(27,48,74,0.04)]">
          <p className="text-[12px] text-[#718096]">Bạn chưa có đơn hàng nào.</p>
          <a href="#/buyer/products" className="text-[10px] font-bold text-[#16835d]">Khám phá sản phẩm</a>
        </section>
      ) : orders.length === 0 ? (
        <section className="rounded-lg border border-[#e2e9f0] bg-white p-8 text-center text-[11px] text-[#718096]">
          {activeFilter === 'RATING' && orderCounts?.RATING === 0
            ? 'Xác nhận đã nhận hàng để đánh giá giao dịch.'
            : 'Không tìm thấy đơn hàng phù hợp với bộ lọc.'}
        </section>
      ) : (
        <section aria-label="Danh sách đơn hàng" className="flex flex-col gap-2">
          {orders.map(order => {
            const complaint = complaintsByOrder.get(order.orderCode);
            const receiptBlocked = complaint
              ? complaint.status !== 'RESOLVED' || complaint.allowReceiptConfirmation !== true
              : order.buyerReceiptBlocked;
            return (
              <BuyerOrderCard key={order.orderId} order={order} onView={() => setSelectedOrderId(order.orderId)}
                showRating={activeFilter === 'RATING'}
                actions={activeFilter === 'COMPLETED' ? <>
                  {order.buyerConfirmedAt ? <span className="text-xs font-medium text-emerald-800">Đã xác nhận nhận hàng</span> : !receiptBlocked && (
                    <button type="button" onClick={() => void confirmReceipt(order.orderId)} disabled={confirmingId !== undefined}
                      className="relative z-20 cursor-pointer rounded-md bg-emerald-700 px-3 py-2 text-xs font-semibold text-white hover:bg-emerald-800 disabled:cursor-wait disabled:opacity-60">
                      {confirmingId === order.orderId ? 'Đang xác nhận…' : 'Xác nhận đã nhận hàng'}
                    </button>
                  )}
                  {complaint ? (
                    <button type="button" onClick={() => { setComplaintOrder(order); void refreshComplaints(); }}
                      className="relative z-20 cursor-pointer text-xs font-medium text-slate-600 underline-offset-2 hover:underline">
                      Xem khiếu nại đã gửi
                    </button>
                  ) : !order.buyerConfirmedAt && !receiptBlocked && (
                    <button type="button" disabled={confirmingId === order.orderId} onClick={() => { setComplaintOrder(order); void refreshComplaints(); }}
                      className="relative z-20 cursor-pointer rounded-md border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-semibold text-rose-700 hover:bg-rose-100 disabled:opacity-50">
                      Khiếu nại
                    </button>
                  )}
                </> : activeFilter === 'RATING' ? (
                  order.buyerRatingScore ? (
                    <div className="flex items-center gap-2 text-xs font-semibold text-emerald-800">
                      <span>Đã đánh giá</span>
                      <span role="img" aria-label={`${order.buyerRatingScore} trên 5 sao`} className="flex items-center gap-0.5">
                        {[1, 2, 3, 4, 5].map(star => (
                          <span key={star} aria-hidden="true" className={star <= (order.buyerRatingScore ?? 0) ? 'text-amber-500 [&_svg]:fill-current' : 'text-slate-300'}>
                            <Icon name="star" size={16} />
                          </span>
                        ))}
                      </span>
                    </div>
                  ) : (
                    <button type="button" onClick={() => setRatingOrder(order)}
                      className="relative z-20 cursor-pointer rounded-md bg-emerald-700 px-3 py-2 text-xs font-semibold text-white hover:bg-emerald-800">Viết đánh giá</button>
                  )
                ) : undefined}
              />
            );
          })}
        </section>
      )}
      {!loading && !error && pagination && pagination.totalPages > 1 && (
        <nav aria-label="Phân trang đơn hàng" className="mt-3 flex items-center justify-end gap-2 text-xs">
          <Button variant="secondary" disabled={pagination.page === 1} onClick={() => setPage(pagination.page - 1)}>Trước</Button>
          <span className="rounded-md bg-emerald-700 px-3 py-2 font-semibold text-white">{pagination.page}/{pagination.totalPages}</span>
          <Button variant="secondary" disabled={pagination.page === pagination.totalPages} onClick={() => setPage(pagination.page + 1)}>Sau</Button>
        </nav>
      )}
      {ratingOrder && <BuyerOrderRatingDialog orderId={ratingOrder.orderId} orderCode={ratingOrder.orderCode} sellerName={ratingOrder.sellerName}
        onClose={() => setRatingOrder(null)} onAlreadyRated={() => setRetry(value => value + 1)}
        onRated={rating => setOrders(current => current.map(order => order.orderId === ratingOrder.orderId ? {
          ...order,
          buyerRatingScore: rating.ratingScore,
          buyerRatingComment: rating.ratingComment ?? undefined,
          buyerRatingImageIds: rating.ratingImageIds,
        } : order))} />}
      {complaintOrder && <BuyerOrderComplaintDialog orderId={complaintOrder.orderId} orderCode={complaintOrder.orderCode}
        complaint={complaintsByOrder.get(complaintOrder.orderCode)} onClose={() => setComplaintOrder(null)} onRefresh={refreshComplaints}
        onCreated={() => setOrders(current => current.map(order => order.orderId === complaintOrder.orderId
          ? { ...order, buyerReceiptBlocked: true } : order))} />}
      </>}
    </div>
  );
}
