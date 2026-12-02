import { useEffect, useRef, useState } from 'react';
import { checkoutService } from '../services/checkout-service';
import type { Order } from '../types/checkout-types';
export interface BuyerOrderCancelProps { order: Order; onCancelled: () => void }
export function BuyerOrderCancel({ order, onCancelled }: BuyerOrderCancelProps) {
  const [open, setOpen] = useState(false), [reason, setReason] = useState(''), [busy, setBusy] = useState(false), [error, setError] = useState('');
  const dialog = useRef<HTMLDialogElement>(null), locked = useRef(false), abort = useRef<AbortController | null>(null);
  useEffect(() => () => abort.current?.abort(), []);
  useEffect(() => { if (open) dialog.current?.showModal(); }, [open]);
  const allowed = ['PENDING_PAYMENT','PAYMENT_FAILED'].includes(order.status) || (order.status === 'PROCESSING' && order.paymentMethod === 'COD');
  async function cancel() {
    if (locked.current || reason.trim().length < 5) return;
    locked.current = true; setBusy(true); setError('');
    const controller = new AbortController(); abort.current = controller;
    try { await checkoutService.cancelOrder(order.orderId, reason.trim(), controller.signal); if (!controller.signal.aborted) onCancelled(); }
    catch (e) { if (!controller.signal.aborted) setError(e instanceof Error ? e.message : 'Không hủy được đơn.'); }
    finally { locked.current = false; if (!controller.signal.aborted) setBusy(false); }
  }
  if (!allowed) return null;
  return <><button type="button" onClick={() => { setError(''); setOpen(true); }} className="w-full cursor-pointer rounded-lg border border-rose-200 bg-white px-4 py-2.5 text-xs font-semibold text-rose-700 transition-colors hover:bg-rose-50">Hủy đơn hàng</button>
    {open && <dialog ref={dialog} aria-label="Hủy đơn hàng" onCancel={event => { if (busy) event.preventDefault(); else setOpen(false); }} className="m-auto w-[min(480px,calc(100%_-_32px))] rounded-2xl border border-slate-200 bg-white p-6 shadow-xl backdrop:bg-slate-950/40">
      <form onSubmit={event => { event.preventDefault(); void cancel(); }} className="space-y-4 text-sm"><h2 className="text-lg font-bold">Hủy đơn {order.orderCode}</h2><p className="leading-6 text-slate-500">Hàng đang giữ cho đơn sẽ được trả lại kho khả dụng. Đơn đã thanh toán hoặc đã xuất hàng không thể hủy trực tiếp tại đây.</p>
        <label className="block">Lý do hủy<textarea required minLength={5} maxLength={350} disabled={busy} value={reason} onChange={event => setReason(event.target.value)} rows={3} className="mt-2 w-full rounded-lg border border-slate-200 p-3" /></label>
        {error && <p role="alert" className="text-rose-700">{error}</p>}<div className="flex justify-end gap-3"><button type="button" disabled={busy} onClick={() => setOpen(false)} className="rounded-lg border border-slate-200 px-4 py-2">Quay lại</button><button type="submit" disabled={busy} className="rounded-lg bg-rose-700 px-4 py-2 font-semibold text-white disabled:opacity-50">{busy ? 'Đang hủy…' : 'Xác nhận hủy đơn'}</button></div>
      </form>
    </dialog>}
  </>;
}
