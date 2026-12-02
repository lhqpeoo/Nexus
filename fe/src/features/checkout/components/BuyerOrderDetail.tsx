import { Icon } from '../../../components/common/primitives';
import { BuyerOrderCancel } from './BuyerOrderCancel';
import { BuyerOrderCopyButton } from './BuyerOrderCopyButton';
import { BuyerOrderProductRow } from './BuyerOrderProductRow';
import { formatVnd } from '../../../utils/currency';
import type { Order } from '../types/checkout-types';
import { triggerOpenChat } from '../../chat/utils/chat-trigger';

import { getBuyerOrderStatus, getOrderStatusPresentation, progressSteps, getProgressIndex, orderStatusLabel, dateLabel } from '../types/buyer-order-presentation';

export function BuyerOrderDetail({ order, onBack, onCancelled }: { order: Order; onBack: () => void; onCancelled?: () => void }) {
  const status = getBuyerOrderStatus(order);
  const cancelled = status === 'CANCELLED';
  const deliveryException = status === 'RETURNED' || status === 'DELIVERY_FAILED';
  const presentation = getOrderStatusPresentation(status);
  const activeStep = getProgressIndex(status);
  const address = order.shippingAddress;
  const items = order.items ?? [];
  const trackingCode = order.trackingCode?.trim();

  return (
    <main data-ui="buyer-order-detail" className="mx-auto min-h-[calc(100vh-150px)] max-w-[1180px] bg-[#f5f8fc] px-4 py-6 text-[#26344a] sm:px-5 lg:px-0">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div className="text-[9px] text-[#8995a8]">
          <a href="#/buyer/products" className="hover:text-[#16835d]">Trang chủ</a>
          <span className="mx-2">›</span>
          <button type="button" onClick={onBack} className="hover:text-[#16835d]">Đơn hàng của tôi</button>
          <span className="mx-2">›</span>
          <span className="font-semibold text-[#16835d]">Chi tiết đơn hàng</span>
        </div>
        <button type="button" onClick={onBack} className="rounded-md border border-[#dfe7ed] bg-white px-3 py-2 text-[9px] font-semibold text-[#52637a] hover:bg-[#f8fafb]">
          ← Quay lại đơn hàng
        </button>
      </div>

      <section className="mb-2 grid gap-3 rounded-lg border border-[#e5ebf1] bg-white p-3 shadow-[0_3px_12px_rgba(27,48,74,0.04)] sm:grid-cols-2 sm:p-4">
        <div className="border-b border-[#edf1f4] pb-2 sm:border-b-0 sm:border-r sm:pb-0">
          <p className="mb-1 text-[7px] font-semibold uppercase tracking-wide text-[#9aa5b3]">Mã vận đơn</p>
          <div className="flex items-center gap-1.5">
            <strong className="break-all text-[10px] text-[#33445b]">{trackingCode || 'Chưa có mã vận đơn'}</strong>
            {trackingCode && <BuyerOrderCopyButton value={trackingCode} label="mã vận đơn" />}
          </div>
          <span className="mt-1 block text-[8px] text-[#8995a8]">Đặt ngày {dateLabel(order.createdAt, 'Chưa xác định')}</span>
        </div>
        <div className="sm:pl-3">
          <p className="mb-1 text-[7px] font-semibold uppercase tracking-wide text-[#9aa5b3]">Trạng thái hiện tại</p>
          <span className={`inline-flex rounded-full px-2.5 py-1 text-[8px] font-semibold ${order.status === 'COMPLETED' ? 'bg-[#e8f7f0] text-[#16835d]' : cancelled ? 'bg-[#fff0f0] text-[#b4232d]' : order.status === 'SHIPPING' ? 'bg-[#eaf3ff] text-[#2459a6]' : 'bg-[#e8f7f0] text-[#16835d]'}`}>
            {deliveryException ? presentation.label : orderStatusLabel(status)}
          </span>
          <span className="mt-1 block text-[8px] text-[#8995a8]">Cập nhật theo tiến trình xử lý đơn hàng.</span>
        </div>
      </section>

      <section className="mb-2 rounded-lg border border-[#e5ebf1] bg-white p-3 shadow-[0_3px_12px_rgba(27,48,74,0.04)] sm:p-4">
        <div className="mb-4 flex items-center justify-between">
          <h2 className="m-0 text-[10px] font-semibold text-[#33445b]">Tiến trình thực hiện</h2>
          <span className="text-[7px] text-[#a0aaba]">Theo dõi trạng thái đơn hàng</span>
        </div>
        {deliveryException ? (
          <p className="text-sm font-medium text-amber-800">{presentation.label}</p>
        ) : cancelled ? (
          <div className="rounded-md bg-[#fff4f4] p-3 text-[9px] font-medium text-[#b4232d]">Đơn hàng đã bị hủy.</div>
        ) : (
          <>
            <ol className="grid grid-cols-4">
              {progressSteps.map((step, index) => {
                const complete = index < activeStep;
                const current = index === activeStep;
                return (
                  <li key={step.title} className="relative flex flex-col items-center text-center">
                    {index < progressSteps.length - 1 && <span aria-hidden="true" className={`absolute left-1/2 top-[9px] h-px w-full ${index < activeStep ? 'bg-[#16835d]' : 'bg-[#dfe6e9]'}`} />}
                    <span className={`relative z-10 flex h-[18px] w-[18px] items-center justify-center rounded-full text-[8px] ${complete || current ? 'bg-[#16835d] text-white ring-2 ring-[#e2f3eb]' : 'bg-[#e7ecef] text-[#91a0ad]'}`}>
                      {complete ? '✓' : current ? '•' : index + 1}
                    </span>
                    <strong className={`mt-1.5 text-[7px] ${complete || current ? 'text-[#33445b]' : 'text-[#8f9aaa]'}`}>{step.title}</strong>
                    <span className="mt-0.5 hidden text-[6px] text-[#9aa5b3] sm:block">{step.detail}</span>
                  </li>
                );
              })}
            </ol>
            <div className="mt-3 rounded-md bg-[#edf8f3] px-3 py-2 text-[8px] text-[#55836e]">
              Đơn hàng {order.orderCode} hiện ở trạng thái {orderStatusLabel(order.status).toLocaleLowerCase()}.
            </div>
          </>
        )}
      </section>

      <div className="grid items-start gap-2 lg:grid-cols-[minmax(0,1.7fr)_minmax(245px,0.8fr)]">
        <div className="flex flex-col gap-2">
          <section className="rounded-lg border border-[#e5ebf1] bg-white p-3 shadow-[0_3px_12px_rgba(27,48,74,0.04)] sm:p-4">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2 border-b border-[#edf1f4] pb-2">
              <h2 className="m-0 text-[10px] font-semibold text-[#33445b]">Sản phẩm trong đơn hàng ({items.length})</h2>
              <button
                type="button"
                onClick={() => triggerOpenChat({ targetUserId: 'AUTO', roleHint: 'BUYER', contextType: 'ORDER', contextId: order.orderCode || order.orderId })}
                className="inline-flex cursor-pointer items-center gap-1.5 rounded-md bg-emerald-50 px-3 py-2 text-[10px] font-semibold text-emerald-800 transition-colors hover:bg-emerald-100"
              >
                <Icon name="message" size={14} />
                Chat với người bán
              </button>
            </div>
            <div className="divide-y divide-[#f0f3f5]">
              {items.length > 0 ? items.map(item => (
                <BuyerOrderProductRow key={item.orderItemId ?? item.skuId} item={item} sellerName={order.sellerName} />
              )) : (
                <div className="flex items-center justify-between py-3 text-[8px] text-[#718096]">
                  <span>{order.sellerName ? `Đơn hàng từ ${order.sellerName}` : 'Chi tiết sản phẩm chưa được cung cấp'}</span>
                  <strong className="text-[#33445b]">{formatVnd(order.subtotal)}</strong>
                </div>
              )}
            </div>
          </section>

          <section className="rounded-lg border border-[#e5ebf1] bg-white p-3 shadow-[0_3px_12px_rgba(27,48,74,0.04)] sm:p-4">
            <div className="mb-3 flex items-center justify-between border-b border-[#edf1f4] pb-2">
              <h2 className="m-0 text-[10px] font-semibold text-[#33445b]">Thông tin nhận hàng</h2>
              <span className="text-[7px] text-[#a0aaba]">Địa chỉ giao hàng</span>
            </div>
            <div className="grid gap-2 sm:grid-cols-2">
              <div className="flex items-center gap-2 rounded-md bg-[#f3f8f6] p-2.5">
                <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-white text-[10px] text-[#16835d]">♙</span>
                <span className="text-[7px] text-[#8b97a8]">Người nhận<strong className="mt-0.5 block text-[8px] text-[#40516a]">{address?.recipientName ?? 'Thông tin chưa được cung cấp'}</strong></span>
              </div>
              <div className="flex items-center gap-2 rounded-md bg-[#f3f8f6] p-2.5">
                <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-white text-[10px] text-[#16835d]">▣</span>
                <span className="text-[7px] text-[#8b97a8]">Số điện thoại<strong className="mt-0.5 block text-[8px] text-[#40516a]">{address?.phone ?? 'Thông tin chưa được cung cấp'}</strong></span>
              </div>
              <div className="flex items-center gap-2 rounded-md bg-[#f3f8f6] p-2.5 sm:col-span-2">
                <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-white text-[10px] text-[#16835d]">⌂</span>
                <span className="text-[7px] text-[#8b97a8]">Địa chỉ nhận hàng<strong className="mt-0.5 block text-[8px] text-[#40516a]">{address ? [address.addressLine, address.ward, address.district, address.province, address.postalCode].filter(Boolean).join(', ') : 'Thông tin địa chỉ chưa được cung cấp'}</strong></span>
              </div>
            </div>
          </section>

          <section className="rounded-lg border border-[#e5ebf1] bg-white p-3 shadow-[0_3px_12px_rgba(27,48,74,0.04)] sm:p-4">
            <div className="mb-3 flex items-center justify-between border-b border-[#edf1f4] pb-2">
              <h2 className="m-0 text-[10px] font-semibold text-[#33445b]">Thông tin vận chuyển</h2>
              <span className="rounded-full bg-[#edf2f7] px-2 py-1 text-[7px] text-[#718096]">{order.shippingMethod}</span>
            </div>
            <div className="mb-2 flex items-center gap-2 rounded-md bg-[#edf8f3] p-2.5 text-[8px] text-[#55836e]">
              <span className="text-[12px]">♧</span>
              <span>Đơn vị vận chuyển: <strong>{order.shippingMethod}</strong> · {cancelled || deliveryException ? presentation.label : status === 'SHIPPING' ? 'Đơn hàng đang được giao đến bạn.' : 'Đang chờ cập nhật tiến trình giao hàng.'}</span>
            </div>
            <div className="grid gap-2 sm:grid-cols-2">
              <div className="rounded-md bg-[#f6f8fa] p-2.5 text-[7px] text-[#8b97a8]">Mã vận đơn<strong className="mt-1 block text-[8px] text-[#40516a]">{order.trackingCode || 'Chưa có mã vận đơn'}</strong></div>
              <div className="rounded-md bg-[#f6f8fa] p-2.5 text-[7px] text-[#8b97a8]">Đơn vị vận chuyển<strong className="mt-1 block text-[8px] text-[#40516a]">{order.shippingMethod}</strong></div>
            </div>
          </section>
        </div>

        <aside className="flex flex-col gap-2">
          <section className="rounded-lg border border-[#e5ebf1] bg-white p-3 shadow-[0_3px_12px_rgba(27,48,74,0.04)] sm:p-4">
            <h2 className="mb-3 border-b border-[#edf1f4] pb-2 text-[10px] font-semibold text-[#33445b]">Thông tin thanh toán</h2>
            <dl className="space-y-2 text-[7px]">
              <div className="flex justify-between gap-2"><dt className="text-[#8b97a8]">Phương thức</dt><dd className="m-0 text-right font-semibold text-[#40516a]">{order.paymentMethod === 'NOT_SELECTED' ? 'Chưa khởi tạo' : order.paymentMethod}</dd></div>
              <div className="flex justify-between gap-2"><dt className="text-[#8b97a8]">Trạng thái thanh toán</dt><dd className="m-0 text-right font-semibold text-[#40516a]">{order.paymentStatus === 'NOT_STARTED' ? 'Chưa khởi tạo' : order.paymentStatus}</dd></div>
              <div className="flex justify-between gap-2"><dt className="text-[#8b97a8]">Mã giao dịch</dt><dd className="m-0 text-right font-semibold text-[#40516a]">{order.paymentId || 'Chưa có'}</dd></div>
            </dl>
            {order.paymentMethod !== 'COD' && order.paymentMethod !== 'NOT_SELECTED' && <p className="mb-0 mt-3 rounded bg-[#f5f8fa] p-2 text-[7px] text-[#8390a0]">Thanh toán trực tuyến được bảo vệ theo chính sách Escrow của NEXUS.</p>}
          </section>

          <section className="rounded-lg border border-[#e5ebf1] bg-white p-3 shadow-[0_3px_12px_rgba(27,48,74,0.04)] sm:p-4">
            <h2 className="mb-3 border-b border-[#edf1f4] pb-2 text-[10px] font-semibold text-[#33445b]">Chi tiết thanh toán</h2>
            <dl className="space-y-2 text-[7px]">
              <div className="flex justify-between gap-2"><dt className="text-[#8b97a8]">Tạm tính sản phẩm</dt><dd className="m-0 text-[#52637a]">{formatVnd(order.subtotal)}</dd></div>
              <div className="flex justify-between gap-2"><dt className="text-[#8b97a8]">Phí vận chuyển</dt><dd className="m-0 text-[#52637a]">{formatVnd(order.shippingFee)}</dd></div>
              <div className="flex justify-between gap-2"><dt className="text-[#8b97a8]">Giảm giá</dt><dd className="m-0 text-[#52637a]">{formatVnd(0)}</dd></div>
            </dl>
            <div className="mt-3 flex items-center justify-between border-t border-dashed border-[#dfe7e5] pt-3">
              <strong className="text-[8px] text-[#52637a]">Tổng tiền đơn hàng</strong>
              <strong className="text-[12px] text-[#16835d]">{formatVnd(order.totalAmount)}</strong>
            </div>
            <p className="mb-0 mt-2 text-[6px] text-[#a0aaba]">Tổng tiền đã bao gồm phí vận chuyển và các khoản áp dụng.</p>
          </section>

          <BuyerOrderCancel key={order.orderId} order={order} onCancelled={onCancelled ?? onBack} />
        </aside>
      </div>
    </main>
  );
}
