import { useEffect, useRef, useState, type FormEvent } from 'react';
import { toast } from 'sonner';
import { Icon } from '../../components/common/primitives';
import { Link, navigateToPath } from '../../components/ui/RouterShim';
import { adminService, type AdminEligibleOrder } from '../../services/admin.service';
import { formatVnd } from '../../utils/currency';

const shippingPath = '/admin/shipping';
const fieldClass = 'min-h-10 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-800 outline-none focus:border-emerald-500';
const outlineButton = 'inline-flex min-h-10 items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50';

export function AdminShipmentCreatePage() {
  const [orders, setOrders] = useState<AdminEligibleOrder[]>([]);
  const [orderId, setOrderId] = useState('');
  const [carrierCode, setCarrierCode] = useState('GHN');
  const [trackingNumber, setTrackingNumber] = useState('');
  const [note, setNote] = useState('');
  const [attempt, setAttempt] = useState(0);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [submitError, setSubmitError] = useState('');
  const [creating, setCreating] = useState(false);
  const pending = useRef(false);
  const mounted = useRef(false);

  useEffect(() => {
    mounted.current = true;
    window.scrollTo(0, 0);
    return () => { mounted.current = false; };
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setLoadError('');
    void adminService.listEligibleOrders(controller.signal).then(eligible => {
      if (controller.signal.aborted) return;
      setOrders(eligible);
      setOrderId(eligible[0]?.id ?? '');
    }).catch(error => {
      if (!controller.signal.aborted) setLoadError(error instanceof Error ? error.message : 'Không thể tải danh sách đơn hàng.');
    }).finally(() => {
      if (!controller.signal.aborted) setLoading(false);
    });
    return () => controller.abort();
  }, [attempt]);

  async function createShipment(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!orderId || loading || loadError || pending.current) return;
    pending.current = true;
    setCreating(true);
    setSubmitError('');
    try {
      const shipment = await adminService.createShipment({
        orderId,
        carrierCode,
        customTrackingNumber: trackingNumber.trim() || undefined,
        note: note.trim() || undefined,
      });
      toast.success(`Đã tạo đơn vận chuyển ${shipment.trackingNumber}.`);
      if (mounted.current) navigateToPath(`${shippingPath}?shipment=${encodeURIComponent(shipment.id)}`, { replace: true });
    } catch (error) {
      if (mounted.current) setSubmitError(error instanceof Error ? error.message : 'Không thể tạo đơn vận chuyển.');
    } finally {
      pending.current = false;
      if (mounted.current) setCreating(false);
    }
  }

  return (
    <div className="mx-auto max-w-4xl space-y-5 pb-16 text-slate-800">
      <header className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <nav aria-label="Đường dẫn" className="text-xs text-slate-500">
            Thương mại &amp; Đấu giá / <Link to={shippingPath} className="text-emerald-700 hover:underline">Vận chuyển</Link> / Tạo đơn
          </nav>
          <h1 className="mt-2 text-2xl font-semibold text-slate-900">Tạo đơn vận chuyển</h1>
        </div>
        <Link to={shippingPath} className={outlineButton}>
          <span className="rotate-180"><Icon name="arrow" size={15} /></span> Quay lại danh sách
        </Link>
      </header>

      <form onSubmit={createShipment} className="space-y-5 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6">
        {loading ? <p role="status" className="text-sm text-slate-500">Đang tải đơn hàng…</p> : loadError ? (
          <div role="alert" className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-rose-50 p-3 text-sm text-rose-800">
            <p>{loadError}</p>
            <button type="button" onClick={() => setAttempt(value => value + 1)} className="font-semibold underline">Thử lại</button>
          </div>
        ) : orders.length === 0 ? <p role="status" className="text-sm text-slate-500">Không có đơn hàng đủ điều kiện tạo vận đơn.</p> : (
          <>
            <fieldset disabled={creating} className="grid gap-4 sm:grid-cols-2">
              <label className="min-w-0 space-y-1.5 text-sm font-medium sm:col-span-2">
                <span>Đơn hàng <span aria-hidden="true" className="text-rose-600">*</span></span>
                <select required value={orderId} onChange={event => setOrderId(event.target.value)} className={fieldClass}>
                  {orders.map(order => <option key={order.id} value={order.id}>{order.orderCode} · {order.recipientName} · {formatVnd(order.totalAmount)}</option>)}
                </select>
              </label>
              <label className="min-w-0 space-y-1.5 text-sm font-medium">
                <span>Đơn vị vận chuyển <span aria-hidden="true" className="text-rose-600">*</span></span>
                <select required value={carrierCode} onChange={event => setCarrierCode(event.target.value)} className={fieldClass}>
                  <option value="GHN">Giao Hàng Nhanh (GHN)</option>
                  <option value="GHTK">Giao Hàng Tiết Kiệm (GHTK)</option>
                </select>
              </label>
              <label className="min-w-0 space-y-1.5 text-sm font-medium">
                <span>Mã theo dõi <span className="text-xs font-normal text-slate-500">(tùy chọn)</span></span>
                <input value={trackingNumber} onChange={event => setTrackingNumber(event.target.value)} maxLength={100}
                  placeholder="Tự sinh nếu để trống" className={fieldClass} />
              </label>
              <label className="space-y-1.5 text-sm font-medium sm:col-span-2">
                <span>Ghi chú vận hành</span>
                <textarea value={note} onChange={event => setNote(event.target.value)} maxLength={500} rows={3} className={fieldClass} />
              </label>
            </fieldset>
            {submitError && <p role="alert" className="rounded-xl bg-rose-50 p-3 text-sm text-rose-800">{submitError}</p>}
            <div className="flex flex-wrap justify-end gap-2 border-t border-slate-100 pt-4">
              <Link to={shippingPath} className={outlineButton}>Hủy bỏ</Link>
              <button type="submit" disabled={!orderId || creating} className="min-h-10 rounded-xl bg-emerald-700 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-800 disabled:opacity-50">
                {creating ? 'Đang tạo…' : 'Xác nhận tạo đơn'}
              </button>
            </div>
          </>
        )}
      </form>
    </div>
  );
}
