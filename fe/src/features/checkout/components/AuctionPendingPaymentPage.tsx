import { useEffect, useState } from 'react';
import { checkoutService } from '../services/checkout-service';
import type { Order } from '../types/checkout-types';
import { formatVnd } from '../../../utils/currency';

export function AuctionPendingPaymentPage({ orderId }: { orderId: string }) {
  const [order, setOrder] = useState<Order | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setError('');
    if (!/^[1-9]\d{0,18}$/.test(orderId)) {
      setError('Liên kết đơn hàng không hợp lệ.');
      setLoading(false);
      return () => controller.abort();
    }
    void checkoutService.getOrder(orderId, controller.signal)
      .then(result => {
        if (!controller.signal.aborted) setOrder(result);
      })
      .catch(cause => {
        if (!controller.signal.aborted) setError(cause instanceof Error ? cause.message : 'Không tải được đơn hàng.');
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [attempt, orderId]);

  const review = order?.status === 'PAYMENT_REVIEW';
  const paid = order?.status === 'PAID' || (order?.paymentStatus === 'SUCCEEDED' && !review);
  const expired = order?.status === 'PAYMENT_FAILED' || order?.paymentStatus === 'FAILED';

  return (
    <main className="mx-auto max-w-[780px] p-[50px_20px]">
      <section className="rounded-xl border border-[#e2e9e5] bg-white p-8 text-center shadow-sm">
        {loading ? <p role="status" className="text-sm text-slate-500">Đang tải đơn hàng…</p> : error ? (
          <div role="alert" className="text-sm text-rose-700">
            {error}
            <button type="button" className="ml-3 underline" onClick={() => setAttempt(value => value + 1)}>Thử lại</button>
          </div>
        ) : order ? (
          <>
            <h1 className="text-2xl font-bold text-slate-900">
              {paid ? 'Đã thanh toán' : review ? 'Thanh toán cần đối soát' : expired ? 'Đã hết hạn thanh toán' : 'Đơn hàng đang chờ thanh toán'}
            </h1>
            <p role="status" className="mx-auto mt-3 max-w-lg text-sm leading-6 text-slate-600">
              {paid
                ? 'Thanh toán đã được máy chủ xác nhận.'
                : review
                  ? 'Máy chủ đã nhận giao dịch sau khi thời hạn giữ hàng kết thúc. Đơn hàng đang chờ đối soát; vui lòng liên hệ hỗ trợ.'
                  : expired
                  ? 'Thời hạn thanh toán đấu giá đã kết thúc. Đơn hàng này không thể tiếp tục thanh toán.'
                  : 'Đơn hàng đã được tạo. Phương thức thanh toán cho đơn đấu giá đang chờ Payment thống nhất và tích hợp; trang này không khởi tạo giao dịch hoặc đánh dấu đã thanh toán.'}
            </p>
            <div className="mx-auto mt-6 max-w-md rounded-lg bg-slate-50 p-4 text-left text-sm">
              <p className="text-slate-500">Mã đơn: <strong className="text-slate-800">{order.orderCode}</strong></p>
              <p className="mt-2 text-slate-500">Trạng thái: <strong className="text-slate-800">{order.status}</strong></p>
              <p className="mt-2 text-slate-500">Thanh toán: <strong className="text-slate-800">{order.paymentStatus === 'NOT_STARTED' ? 'Chưa khởi tạo' : order.paymentStatus}</strong></p>
              <p className="mt-2 text-slate-500">Tổng tiền: <strong className="text-slate-800">{formatVnd(order.totalAmount)}</strong></p>
            </div>
            <div className="mt-6 flex justify-center gap-3">
              {!paid && !expired && <button type="button" onClick={() => setAttempt(value => value + 1)} className="rounded border border-slate-200 px-4 py-2 text-sm font-semibold text-slate-700">Kiểm tra lại</button>}
              <a href="#/buyer/orders" className="rounded bg-emerald-700 px-4 py-2 text-sm font-semibold text-white">Đơn hàng của tôi</a>
            </div>
          </>
        ) : null}
      </section>
    </main>
  );
}
