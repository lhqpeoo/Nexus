import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { checkoutService } from '../services/checkout-service';
import type { VietQrPaymentStatus } from '../types/checkout-types';
import { formatVnd } from '../../../utils/currency';

const PAYMENT_TIMEOUT_MS = 15 * 60 * 1000;

function formatCountdown(milliseconds: number): string {
  const seconds = Math.max(0, Math.ceil(milliseconds / 1000));
  return `${String(Math.floor(seconds / 60)).padStart(2, '0')}:${String(seconds % 60).padStart(2, '0')}`;
}

function statusMessage(status: VietQrPaymentStatus['status']): string {
  if (status === 'REVIEW') return 'Giao dịch đã nhận nhưng cần được xác minh thủ công. Vui lòng liên hệ hỗ trợ.';
  if (status === 'EXPIRED') return 'Mã thanh toán đã hết hạn. Vui lòng tạo đơn hàng mới.';
  if (status === 'FAILED') return 'Giao dịch thanh toán không thành công.';
  return 'Đang tự động chờ hệ thống ngân hàng xác nhận thanh toán...';
}

export function VietQrPaymentPage({ orderIds }: { orderIds: string[]; skuIds?: string[] }) {
  const orderIdsKey = orderIds.join(',');
  const validOrderIds = useMemo(
    () => orderIdsKey ? orderIdsKey.split(',').filter(id => /^\d+$/.test(id)) : [],
    [orderIdsKey],
  );
  const [payment, setPayment] = useState<Awaited<ReturnType<typeof checkoutService.createVietQrPayment>> | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [statusNotice, setStatusNotice] = useState('');
  const [copied, setCopied] = useState('');
  const [now, setNow] = useState(Date.now());
  const [paid, setPaid] = useState(false);
  const [paymentStatus, setPaymentStatus] = useState<VietQrPaymentStatus['status']>('PENDING');
  const qrRequestStarted = useRef(false);
  const alive = useRef(false);
  const completionStarted = useRef(false);
  const eventSource = useRef<EventSource | null>(null);
  const redirectTimeout = useRef<number | null>(null);
  const fallbackExpiresAt = useRef<number | null>(null);

  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => {
    alive.current = true;
    if (qrRequestStarted.current || validOrderIds.length === 0 || validOrderIds.length !== orderIds.length) {
      return () => { alive.current = false; };
    }

    qrRequestStarted.current = true;
    setLoading(true);
    setError('');
    void checkoutService.createVietQrPayment(validOrderIds)
      .then(result => {
        if (alive.current) setPayment(result);
      })
      .catch(cause => {
        if (alive.current) {
          setError(cause instanceof Error ? cause.message : 'Không tạo được mã thanh toán VietQR.');
        }
      })
      .finally(() => {
        if (alive.current) setLoading(false);
      });

    return () => { alive.current = false; };
  }, [orderIds.length, validOrderIds, orderIdsKey]);

  const finishCheckout = useCallback(() => {
    if (completionStarted.current) return;
    completionStarted.current = true;
    eventSource.current?.close();
    eventSource.current = null;
    redirectTimeout.current = window.setTimeout(() => {
      window.location.hash = '#/buyer/orders';
    }, 1500);
  }, []);

  useEffect(() => {
    if (!payment || paid || paymentStatus !== 'PENDING') return;
    if (fallbackExpiresAt.current === null) {
      fallbackExpiresAt.current = Date.now() + PAYMENT_TIMEOUT_MS;
    }
    const expiresAt = payment.expiresAt ? Date.parse(payment.expiresAt) : fallbackExpiresAt.current;
    if (Date.now() >= expiresAt) {
      setPaymentStatus('EXPIRED');
      setStatusNotice(statusMessage('EXPIRED'));
      return;
    }

    const source = new EventSource(
      `/api/v1/payments/vietqr/${encodeURIComponent(payment.orderId)}/stream`,
      { withCredentials: true },
    );
    eventSource.current = source;
    source.onopen = () => {
      setStatusNotice('Đang tự động chờ hệ thống ngân hàng xác nhận thanh toán...');
    };
    source.addEventListener('paid', () => {
      source.close();
      if (eventSource.current === source) eventSource.current = null;
      setPaymentStatus('SUCCEEDED');
      setPaid(true);
      setStatusNotice('Thanh toán thành công!');
      finishCheckout();
    });
    source.addEventListener('expired', () => {
      source.close();
      if (eventSource.current === source) eventSource.current = null;
      setPaymentStatus('EXPIRED');
      setStatusNotice(statusMessage('EXPIRED'));
    });
    source.addEventListener('payment-error', () => {
      setStatusNotice('Máy chủ đang tự động thử xác nhận lại giao dịch.');
    });
    source.onerror = () => {
      setStatusNotice('Kết nối theo dõi bị gián đoạn. Hệ thống sẽ tự động kết nối lại.');
    };
    const expiryTimer = window.setTimeout(() => {
      source.close();
      if (eventSource.current === source) eventSource.current = null;
      setPaymentStatus('EXPIRED');
      setStatusNotice(statusMessage('EXPIRED'));
    }, Math.max(0, expiresAt - Date.now()));
    return () => {
      window.clearTimeout(expiryTimer);
      source.close();
      if (eventSource.current === source) eventSource.current = null;
    };
  }, [finishCheckout, paid, payment, paymentStatus]);

  useEffect(() => () => {
    eventSource.current?.close();
    if (redirectTimeout.current !== null) window.clearTimeout(redirectTimeout.current);
  }, []);

  const copyValue = useCallback(async (label: string, value: string) => {
    try {
      await navigator.clipboard.writeText(value);
      setCopied(label);
      window.setTimeout(() => setCopied(current => current === label ? '' : current), 1800);
    } catch {
      setError('Không thể sao chép nội dung. Vui lòng sao chép thủ công.');
    }
  }, []);

  if (orderIds.length === 0 || validOrderIds.length !== orderIds.length || new Set(orderIds).size !== orderIds.length) {
    return <main className="mx-auto max-w-[760px] p-6"><p role="alert" className="rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-700">Danh sách đơn hàng thanh toán không hợp lệ.</p></main>;
  }

  const expiresAt = payment?.expiresAt
    ? Date.parse(payment.expiresAt)
    : payment
      ? fallbackExpiresAt.current ?? now + PAYMENT_TIMEOUT_MS
      : now + PAYMENT_TIMEOUT_MS;
  const remaining = Math.max(0, expiresAt - now);

  return (
    <main className="mx-auto max-w-[900px] p-5 py-8 sm:p-8">
      <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
        <header className="border-b border-slate-100 p-5 sm:p-7">
          <p className="text-xs font-bold uppercase tracking-wider text-emerald-700">Thanh toán VietQR</p>
          <p className="mt-2 text-sm text-slate-500">
            {validOrderIds.length} đơn hàng · Mã tham chiếu #{payment?.orderId ?? validOrderIds[0]}
          </p>
        </header>

        {error && <p role="alert" className="mx-5 mt-5 rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700 sm:mx-7">{error}</p>}
        {paid && <p role="status" aria-live="assertive" className="mx-5 mt-5 rounded-lg border border-emerald-200 bg-emerald-50 p-4 text-center text-base font-bold text-emerald-800 sm:mx-7">Thanh toán thành công!</p>}

        {loading ? (
          <div role="status" className="p-12 text-center text-sm text-slate-500">Đang tạo mã QR thanh toán…</div>
        ) : payment ? (
          <div className="grid gap-8 p-5 sm:grid-cols-[minmax(240px,1fr)_minmax(280px,1.2fr)] sm:p-7">
            <div className="flex flex-col items-center rounded-xl bg-slate-50 p-5">
              <img src={payment.qrUrl} alt="Mã VietQR thanh toán toàn bộ đơn hàng" className="aspect-square w-full max-w-[300px] rounded-lg bg-white object-contain p-2" />
              <p className="mt-4 text-center text-xs text-slate-500">Mở ứng dụng ngân hàng và quét mã VietQR này để thanh toán</p>
              <p className={`mt-3 rounded-full px-3 py-1 text-sm font-bold ${remaining > 0 ? 'bg-amber-50 text-amber-700' : 'bg-red-50 text-red-700'}`}>
                Thời gian còn lại: {formatCountdown(remaining)}
              </p>
              <p role="status" aria-live="polite" className="mt-4 flex items-center justify-center gap-2 text-center text-xs leading-5 text-slate-600">
                {paid
                  ? 'Thanh toán thành công!'
                  : paymentStatus === 'PENDING'
                    ? <><span aria-hidden="true" className="inline-block h-3 w-3 animate-spin rounded-full border-2 border-emerald-600 border-t-transparent" />{statusNotice || 'Đang tự động chờ hệ thống ngân hàng xác nhận thanh toán...'}</>
                    : statusNotice}
              </p>
            </div>

            <div>
              <p className="text-sm text-slate-500">Tổng số tiền cần thanh toán</p>
              <p className="mt-1 text-2xl font-extrabold text-emerald-700">{formatVnd(payment.amount)}</p>
              <div className="mt-5 divide-y divide-slate-100 rounded-xl border border-slate-200">
                {[
                  ['Ngân hàng', payment.bankName],
                  ['Số tài khoản', payment.accountNumber],
                  ['Tên tài khoản', payment.accountName],
                  ['Nội dung chuyển khoản', payment.transferContent],
                ].map(([label, value]) => (
                  <div key={label} className="flex items-center justify-between gap-3 p-3">
                    <div className="min-w-0">
                      <p className="text-[11px] text-slate-500">{label}</p>
                      <p className="break-all text-sm font-semibold text-slate-900">{value}</p>
                    </div>
                    <button
                      type="button"
                      onClick={() => void copyValue(label, value)}
                      className="shrink-0 cursor-pointer rounded-md border border-slate-200 px-2.5 py-1.5 text-xs font-semibold text-slate-600 hover:bg-slate-50"
                    >
                      {copied === label ? 'Đã chép' : 'Sao chép'}
                    </button>
                  </div>
                ))}
              </div>
            </div>
          </div>
        ) : null}
      </section>
    </main>
  );
}
