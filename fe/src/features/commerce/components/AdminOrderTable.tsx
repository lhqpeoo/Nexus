import { vietnamDateTime } from '../../../utils/date-time';
import { formatVnd } from '../../../utils/currency';
import { EmptyState } from '../../../components/ui/EmptyState';
import { AdminRowAction } from '../../../components/shared/AdminRowAction';
import { adminOrderStatus, adminPaymentLabel, adminPaymentMethodLabel, type AdminOrderSummary } from '../types/admin-order-types';
import { AdminOrderStatusBadge } from './AdminOrderStatusBadge';

export interface AdminOrderTableProps { orders: AdminOrderSummary[]; onOpen: (id: string) => void; onReset?: () => void }

function Payment({ order }: { order: AdminOrderSummary }) {
  return <div className="grid grid-rows-[1rem_auto] justify-items-start gap-1.5">
    <p title={adminPaymentMethodLabel(order.paymentMethod)} className="max-w-full truncate text-xs leading-4 text-slate-500">{adminPaymentMethodLabel(order.paymentMethod)}</p>
    <AdminOrderStatusBadge status={order.paymentStatus} label={adminPaymentLabel(order)} />
  </div>;
}

export function AdminOrderTable({ orders, onOpen, onReset }: AdminOrderTableProps) {
  if (!orders.length) return <EmptyState message="Không tìm thấy đơn hàng" description="Thử đổi từ khóa, khoảng ngày hoặc trạng thái để tìm đơn hàng."
    actionLabel="Xóa bộ lọc" onAction={onReset} />;
  return <>
    <div className="grid gap-4 p-4 md:grid-cols-2 xl:hidden" aria-label="Danh sách đơn hàng">
      {orders.map(order => <article key={order.orderId} className="min-w-0 space-y-4 rounded-2xl border border-slate-200 bg-white p-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <button onClick={() => onOpen(order.orderId)} className="break-all text-left text-sm font-semibold text-emerald-800 underline-offset-4 hover:underline">{order.orderCode}</button>
          <AdminOrderStatusBadge status={adminOrderStatus(order)} />
        </div>
        <p className="text-xs text-slate-500">{order.sourceType === 'AUCTION' ? 'Đấu giá' : 'Mua trực tiếp'} · {vietnamDateTime(order.createdAt)}</p>
        <dl className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-3 gap-y-2 text-sm">
          <dt className="text-slate-500">Người mua</dt><dd className="break-words">{order.buyerName}</dd>
          <dt className="text-slate-500">Người bán</dt><dd className="break-words">{order.sellerName}</dd>
          <dt className="text-slate-500">Tổng tiền</dt><dd className="break-words font-semibold">{formatVnd(order.totalAmount)}</dd>
          <dt className="text-slate-500">Phí giao</dt><dd>{formatVnd(order.shippingFee)}</dd>
        </dl>
        <div className="flex flex-wrap items-end justify-between gap-3 border-t border-slate-100 pt-3">
          <div className="min-w-0"><Payment order={order} /></div>
          <AdminRowAction action="view" label={`Xem chi tiết đơn ${order.orderCode}`} onClick={() => onOpen(order.orderId)} />
        </div>
      </article>)}
    </div>
    <div className="hidden xl:block">
    <table className="w-full table-fixed text-left text-[13px]">
      <colgroup>{['19%', '12%', '11%', '16%', '16%', '16%', '10%'].map((width, index) => <col key={index} style={{ width }} />)}</colgroup>
      <thead className="bg-slate-50 text-xs text-slate-500"><tr>
        {['Đơn hàng', 'Người mua', 'Người bán', 'Tổng tiền / Phí giao', 'Thanh toán', 'Trạng thái đơn', 'Thao tác'].map(label =>
          <th key={label} className="p-3 font-medium">{label}</th>)}
      </tr></thead>
      <tbody>{orders.map(order => <tr key={order.orderId} className="border-t border-slate-100 align-top hover:bg-slate-50/50">
        <td className="p-3"><button onClick={() => onOpen(order.orderId)} className="break-all text-left font-semibold text-emerald-800 underline-offset-4 hover:underline">{order.orderCode}</button>
          <p className="mt-1 text-xs text-slate-500">{order.sourceType === 'AUCTION' ? 'Đấu giá' : 'Mua trực tiếp'}</p>
          <time className="mt-1 block text-xs text-slate-400">{vietnamDateTime(order.createdAt)}</time></td>
        <td className="break-words p-3"><p>{order.buyerName}</p><p className="mt-1 hidden break-all text-xs text-slate-500 2xl:block">{order.buyerEmail}</p></td>
        <td className="break-words p-3">{order.sellerName}</td>
        <td className="break-words p-3"><p className="font-semibold">{formatVnd(order.totalAmount)}</p>
          <p className="mt-1 text-xs text-slate-500">Phí giao {formatVnd(order.shippingFee)}</p></td>
        <td className="p-3"><Payment order={order} /></td>
        <td className="p-3"><div className="grid grid-rows-[1rem_auto] justify-items-start gap-1.5">
          <div className="row-start-2"><AdminOrderStatusBadge status={adminOrderStatus(order)} /></div>
        </div></td>
        <td className="p-3"><AdminRowAction action="view" label={`Xem chi tiết đơn ${order.orderCode}`} onClick={() => onOpen(order.orderId)} /></td>
      </tr>)}</tbody>
    </table>
  </div></>;
}
