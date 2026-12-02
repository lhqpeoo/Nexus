import { useEffect, useRef, useState } from 'react';
import { adminOrderService } from '../services/admin-order-service';
import type { AdminOrderDetail } from '../types/admin-order-types';

export interface AdminOrderCancelDialogProps { order: AdminOrderDetail; onClose: () => void; onCancelled: () => void }

export function AdminOrderCancelDialog({ order, onClose, onCancelled }: AdminOrderCancelDialogProps) {
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const locked = useRef(false);
  const controller = useRef<AbortController | undefined>(undefined);
  const dialog = useRef<HTMLDialogElement>(null);
  const key = useRef(crypto.randomUUID());
  useEffect(() => {
    const previous = document.activeElement;
    const element = dialog.current;
    element?.showModal();
    return () => {
      controller.current?.abort();
      element?.close();
      if (previous instanceof HTMLElement && previous.isConnected) previous.focus();
    };
  }, []);

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (locked.current) return;
    locked.current = true;
    setBusy(true);
    setError('');
    const request = new AbortController();
    controller.current = request;
    try {
      await adminOrderService.cancel(order.orderId, { version: order.version, reason: reason.trim() }, key.current, request.signal);
      if (!request.signal.aborted) onCancelled();
    } catch (failure) {
      if (!request.signal.aborted) setError(failure instanceof Error ? failure.message : 'Không thể hủy đơn hàng.');
    } finally {
      locked.current = false;
      if (!request.signal.aborted) setBusy(false);
    }
  };

  return <dialog ref={dialog} aria-modal="true" aria-labelledby="admin-cancel-title" aria-busy={busy}
    tabIndex={-1}
    onKeyDown={event => {
      if (event.key !== 'Tab') return;
      const controls = Array.from(event.currentTarget.querySelectorAll<HTMLElement>('button:not([disabled]),textarea:not([disabled])'));
      const first = controls[0], last = controls.at(-1);
      if (!first || !last) { event.preventDefault(); event.currentTarget.focus(); }
      else if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus(); }
      else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
    }}
    onCancel={event => { event.preventDefault(); if (!locked.current) onClose(); }}
    className="m-auto max-h-[90vh] w-[min(94vw,512px)] overflow-y-auto rounded-2xl border-0 bg-white p-6 text-slate-900 shadow-xl backdrop:bg-slate-950/40">
      <h2 id="admin-cancel-title" className="text-lg font-semibold">Hủy đơn {order.orderCode}</h2>
      <p className="mt-3 text-sm leading-6 text-slate-500">Hàng đang giữ sẽ được giải phóng. Lý do và người thực hiện sẽ được ghi vào lịch sử.</p>
      <form onSubmit={submit} className="mt-5 space-y-4">
        <label className="block text-sm font-medium">Lý do hủy
          <textarea autoFocus value={reason} onChange={event => setReason(event.target.value)} disabled={busy}
            minLength={5} maxLength={350} required rows={4} className="mt-2 w-full rounded-xl border border-slate-200 p-3 font-normal" />
        </label>
        {error && <p role="alert" className="rounded-lg bg-rose-50 p-3 text-sm text-rose-700">{error}</p>}
        <div className="flex justify-end gap-3">
          <button type="button" onClick={onClose} disabled={busy} className="rounded-xl border border-slate-200 px-4 py-2.5 text-sm disabled:opacity-40">Đóng</button>
          <button disabled={busy || reason.trim().length < 5} className="rounded-xl bg-rose-700 px-4 py-2.5 text-sm font-semibold text-white disabled:opacity-40">
            {busy ? 'Đang hủy…' : 'Xác nhận hủy đơn'}</button>
        </div>
      </form>
  </dialog>;
}
