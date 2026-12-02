import { useState } from 'react';
import { formatVnd } from '../../../utils/currency';
import { vietnamDateTime } from '../../../utils/date-time';
import { adminOrderHistoryNote, adminOrderStatus, adminPaymentLabel, adminPaymentMethodLabel, type AdminOrderDetail as Order } from '../types/admin-order-types';
import { AdminOrderCancelDialog } from './AdminOrderCancelDialog';
import { EmptyState } from '../../../components/ui/EmptyState';
import { AdminOrderProductImage } from './AdminOrderProductImage';
import { AdminOrderReceipt } from './AdminOrderReceipt';
import { AdminOrderStatusBadge } from './AdminOrderStatusBadge';
import type { OrderPortal } from '../hooks/use-operator-order-updates';

export interface AdminOrderDetailProps { order: Order; onBack: () => void; onChanged: () => void; portal?: OrderPortal }

export function AdminOrderDetail({ order, onBack, onChanged, portal = 'admin' }: AdminOrderDetailProps) {
  const [cancelling, setCancelling] = useState(false);
  const address = ['addressLine', 'ward', 'district', 'province', 'postalCode', 'country']
    .map(key => order.address?.[key]).filter(value => typeof value === 'string' && value).join(', ');
  const status = adminOrderStatus(order);
  return <div className="space-y-5">
    <header className="flex flex-wrap items-center justify-between gap-4">
      <div><p className="text-xs text-slate-500">Đơn hàng / Chi tiết</p>
        <h1 className="mt-2 break-all text-xl font-semibold">{order.orderCode}</h1>
        <p className="mt-2 text-sm text-slate-500">{order.sourceType === 'AUCTION' ? 'Đơn đấu giá' : 'Đơn mua trực tiếp'} · {vietnamDateTime(order.createdAt)}</p></div>
      <button onClick={onBack} className="rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-sm">← Danh sách đơn</button>
    </header>
    <div className="grid gap-4 md:grid-cols-3">
      <div className="rounded-2xl border border-slate-200 bg-white p-5"><p className="text-xs text-slate-500">Trạng thái đơn hàng</p>
        <div className="mt-2"><AdminOrderStatusBadge status={status} /></div></div>
      <div className="rounded-2xl border border-slate-200 bg-white p-5"><p className="text-xs text-slate-500">Thanh toán</p>
        <p className="mt-2 text-sm font-medium">{adminPaymentMethodLabel(order.paymentMethod)}</p>
        <div className="mt-2"><AdminOrderStatusBadge status={order.paymentStatus} label={adminPaymentLabel(order)} /></div>
        {order.paymentMethod === 'COD' && order.paymentStatus === 'PENDING' && <p className="mt-2 text-xs leading-5 text-slate-500">Trạng thái giao hàng và thu tiền được theo dõi riêng. Chỉ ghi nhận đã thanh toán khi có xác nhận thu tiền.</p>}</div>
      <div className="rounded-2xl border border-slate-200 bg-white p-5"><p className="text-xs text-slate-500">Tổng tiền</p>
        <p className="mt-2 font-semibold">{formatVnd(order.totalAmount)}</p></div>
    </div>
    <div className="grid items-start gap-5 xl:grid-cols-[minmax(0,1fr)_320px]">
      <div className="min-w-0 space-y-5">
        <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white">
          <div className="p-5"><h2 className="font-semibold">Sản phẩm trong đơn</h2>
            <p className="mt-1 text-xs text-slate-500">Tên và giá được lưu lúc đặt hàng. Ảnh sản phẩm hiện tại.</p></div>
          {!order.items.length ? <EmptyState message="Chưa có sản phẩm trong đơn" /> : <div className="overflow-x-auto">
            <table className="w-full text-left text-sm"><thead className="bg-slate-50 text-xs text-slate-500"><tr>
              <th className="p-4">Sản phẩm / SKU</th><th className="p-4">SL</th><th className="p-4 text-right">Đơn giá</th><th className="p-4 text-right">Thành tiền</th>
            </tr></thead><tbody>{order.items.map(item => <tr key={item.orderItemId} className="border-t border-slate-100">
              <td className="p-4"><div className="flex min-w-60 items-center gap-3">
                <AdminOrderProductImage imageUrl={item.imageUrl} productName={item.productName} />
                <div className="min-w-0"><p>{item.productName}</p><p className="mt-1 break-all text-xs text-slate-400">{item.skuCode}</p></div>
              </div></td>
              <td className="p-4">{item.quantity}</td><td className="whitespace-nowrap p-4 text-right">{formatVnd(item.unitPrice)}</td>
              <td className="whitespace-nowrap p-4 text-right">{formatVnd(item.lineSubtotal)}</td>
            </tr>)}</tbody></table>
          </div>}
          <dl className="ml-auto max-w-sm space-y-3 border-t border-slate-100 p-5 text-sm">
            {[['Tạm tính', order.subtotal], ['Giảm giá', order.discountAmount], ['Thuế', order.taxAmount], ['Phí giao', order.shippingFee], ['Tổng tiền', order.totalAmount]]
              .map(([label, value]) => <div key={label} className="flex justify-between gap-4"><dt className="text-slate-500">{label}</dt><dd>{formatVnd(value)}</dd></div>)}
          </dl>
        </section>
        <section className="rounded-2xl border border-slate-200 bg-white p-5">
          <h2 className="font-semibold">Lịch sử đơn hàng</h2>
          {!order.history.length ? <p className="mt-4 text-sm text-slate-500">Chưa có lịch sử thay đổi.</p> : <ol className="mt-5 space-y-5 border-l border-emerald-100 pl-5">
            {order.history.map(event => <li key={`${event.createdAt}-${event.oldStatus}-${event.newStatus}-${event.note}`}>
              <div className="flex flex-wrap items-center gap-2">
                {event.oldStatus && <><AdminOrderStatusBadge status={event.oldStatus} /><span className="text-slate-400">→</span></>}
                <AdminOrderStatusBadge status={event.newStatus} />
              </div>
              <time className="mt-1 block text-xs text-slate-400">{vietnamDateTime(event.createdAt)}</time>
              {event.note && <p className="mt-2 break-words text-sm text-slate-600">{adminOrderHistoryNote(event.note)}</p>}
            </li>)}
          </ol>}
        </section>
        <AdminOrderReceipt key={order.orderId} orderId={order.orderId} portal={portal} />
      </div>
      <aside className="space-y-5">
        <section className="rounded-2xl border border-slate-200 bg-white p-5 text-sm">
          <h2 className="font-semibold">Các bên giao dịch</h2><p className="mt-4 text-xs text-slate-500">Người mua</p><p>{order.buyerName}</p>
          <p className="break-all text-xs text-slate-500">{order.buyerEmail}</p><p className="mt-4 text-xs text-slate-500">Người bán</p><p>{order.sellerName}</p>
        </section>
        <section className="rounded-2xl border border-slate-200 bg-white p-5 text-sm">
          <h2 className="font-semibold">Thông tin nhận hàng</h2><p className="mt-4">{order.recipientName || 'Chưa có tên người nhận'}</p>
          <p className="mt-1">{order.recipientPhone || 'Chưa có số điện thoại'}</p><p className="mt-3 leading-6 text-slate-500">{address || 'Chưa có địa chỉ được lưu trong đơn.'}</p>
        </section>
        <section className="rounded-2xl border border-slate-200 bg-white p-5">
          <h2 className="font-semibold">Vận đơn</h2>
          {!order.shipments.length ? <p className="mt-4 text-sm text-slate-500">Chưa có vận đơn.</p> : <ul className="mt-4 space-y-3">
            {order.shipments.map(shipment => <li key={shipment.shipmentId} className="rounded-xl bg-slate-50 p-3 text-sm">
              <p className="font-medium">{shipment.carrierCode}</p>
              <div className="mt-2"><AdminOrderStatusBadge status={shipment.status} /></div>
              <p className="mt-2 break-all">{shipment.trackingNumber || 'Chưa có mã vận đơn'}</p>
              <time className="mt-2 block text-xs text-slate-500">{vietnamDateTime(shipment.updatedAt)}</time>
            </li>)}
          </ul>}
        </section>
        {order.cancelReason && <p className="rounded-xl bg-rose-50 p-4 text-sm text-rose-800">Lý do hủy — {order.cancelReason}</p>}
        {order.actions.canCancel && <button onClick={() => setCancelling(true)} className="w-full rounded-xl border border-rose-200 bg-white px-4 py-3 text-sm font-semibold text-rose-700">Hủy đơn hàng</button>}
      </aside>
    </div>
    {cancelling && <AdminOrderCancelDialog order={order} onClose={() => setCancelling(false)} onCancelled={() => { setCancelling(false); onChanged(); }} />}
  </div>;
}
