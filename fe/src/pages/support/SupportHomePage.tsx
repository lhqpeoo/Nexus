import { AdminWorkspaceHeader } from '../../components/shared/AdminWorkspaceHeader';
import { useEffect, useState } from 'react';
import { Icon } from '../../components/common/primitives';
import { Link, navigateToPath } from '../../components/ui/RouterShim';
import { adminOrderService } from '../../features/commerce/services/admin-order-service';
import { formatVnd } from '../../utils/currency';
import { vietnamDateTime } from '../../utils/date-time';

type SupportOrderItem = Awaited<ReturnType<typeof adminOrderService.list>>['items'][number];

export function SupportHomePage() {
  const [orders, setOrders] = useState<SupportOrderItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setError('');
    void adminOrderService.list({ page: 1, pageSize: 5, status: 'PACKING', search: '', from: '', to: '' }, controller.signal)
      .then((res) => {
        if (!controller.signal.aborted) setOrders(res.items);
      })
      .catch((err) => {
        if (!controller.signal.aborted) {
          setError(err instanceof Error ? err.message : 'Không tải được hàng đợi đơn hàng.');
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, []);

  return (
    <div className="space-y-6">
      <AdminWorkspaceHeader section="Hỗ trợ khách hàng" title="Tổng quan" description="Theo dõi đơn hàng cần xử lý và khiếu nại của người mua.">
        <Link to="/support/complaints"
          className="inline-flex items-center gap-2 rounded-lg bg-emerald-700 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-800">
          <Icon name="alert" size={15} />
          Khiếu nại
        </Link>
      </AdminWorkspaceHeader>

      <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
        <div className="flex items-center justify-between pb-4 border-b border-gray-100 mb-4">
          <h2 className="text-sm font-bold text-gray-900">Hàng đợi đơn hàng cần xử lý</h2>
          <Link
            to="/support/orders"
            className="text-xs font-semibold text-[#0d684b] hover:underline flex items-center gap-1 cursor-pointer no-underline"
          >
            <span>Xem tất cả</span>
            <Icon name="arrow" size={14} />
          </Link>
        </div>

        {loading ? (
          <p role="status" className="py-8 text-center text-xs text-slate-500">Đang tải hàng đợi ưu tiên...</p>
        ) : error ? (
          <p role="alert" className="rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs text-rose-800">{error}</p>
        ) : orders.length === 0 ? (
          <p className="py-8 text-center text-xs text-slate-500">Hiện không có đơn hàng cần xử lý.</p>
        ) : (
          <div className="space-y-3">
            {orders.map((order) => (
              <button
                key={order.orderId}
                type="button"
                onClick={() => navigateToPath(`/support/orders`)}
                className="w-full text-left flex items-center justify-between p-3.5 bg-gray-50/70 hover:bg-[#e8f7f0]/40 border border-gray-100 rounded-xl transition-all cursor-pointer"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <span className="w-1.5 h-7 rounded-full bg-emerald-500 shrink-0" />
                  <div className="min-w-0">
                    <div className="text-xs font-bold text-gray-900 truncate">{order.orderCode}</div>
                    <div className="text-[11px] text-gray-500 truncate">
                      {order.buyerName} · {formatVnd(order.totalAmount)}
                    </div>
                  </div>
                </div>
                <div className="flex items-center gap-3 shrink-0">
                  <span className="text-[11px] font-medium px-2.5 py-0.5 rounded-full bg-emerald-50 text-emerald-700">
                    {vietnamDateTime(order.createdAt)}
                  </span>
                  <Icon name="chevron" size={14} />
                </div>
              </button>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
