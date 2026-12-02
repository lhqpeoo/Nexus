import { useEffect, useRef } from 'react';
import { useInventoryAdjustment } from '../hooks/use-inventory-adjustment';
import { inventoryActions, inventoryActionDescriptions, inventoryQuantity, type InventoryAction, type InventoryItem } from '../types/seller-inventory-types';
export interface InventoryAdjustmentDialogProps { item: InventoryItem; onClose: () => void; onSaved: () => void; onReload: () => void }
export function InventoryAdjustmentDialog({ item, onClose, onSaved, onReload }: InventoryAdjustmentDialogProps) {
  const dialog = useRef<HTMLDialogElement>(null), state = useInventoryAdjustment(item, onSaved);
  useEffect(() => { const element = dialog.current; element?.showModal(); return () => element?.close(); }, []);
  return <dialog ref={dialog} aria-label="Điều chỉnh tồn kho" aria-busy={state.busy || undefined} onCancel={event => { if (state.busy) event.preventDefault(); else onClose(); }}
    onClick={event => { if (event.target === event.currentTarget && !state.busy) onClose(); }}
    className="m-auto w-[min(560px,calc(100%_-_32px))] max-h-[85vh] overflow-y-auto overscroll-contain rounded-2xl border border-emerald-900/10 bg-white p-0 text-slate-800 shadow-xl backdrop:bg-slate-950/40">
    <form onSubmit={event => { event.preventDefault(); void state.submit(); }}>
      <header className="sticky top-0 z-10 flex items-center justify-between gap-3 border-b border-slate-100 bg-white px-6 py-5"><h2 className="text-lg font-bold">Điều chỉnh tồn kho</h2><button type="button" aria-label="Đóng điều chỉnh" disabled={state.busy} onClick={onClose} className="rounded-lg px-3 py-1 text-xl hover:bg-slate-100">×</button></header>
      <div className="space-y-5 p-6 text-sm"><div><strong>{item.productName}</strong><p className="mt-1 break-all text-xs text-slate-500">{item.skuCode} · {item.warehouseName}</p></div>
        <p className="rounded-lg bg-emerald-50 p-3 text-xs leading-6 text-emerald-900">Có thể bán: <strong>{inventoryQuantity(item.availableQuantity)}</strong> · Giữ chỗ: <strong>{inventoryQuantity(item.reservedQuantity)}</strong> · Không khả dụng: <strong>{inventoryQuantity(item.unavailableQuantity)}</strong></p>
        <fieldset disabled={state.busy || state.stale} className="space-y-4 disabled:opacity-60">
          <label className="block"><span className="mb-2 block font-medium">Loại thao tác</span><select aria-describedby="stock-action-help" value={state.action} onChange={event => state.setAction(event.target.value as InventoryAction)} className="w-full rounded-lg border border-slate-200 px-3 py-3">{(Object.keys(inventoryActions) as InventoryAction[]).map(action => <option key={action} value={action}>{inventoryActions[action]}</option>)}</select></label>
          <p id="stock-action-help" className="rounded-lg bg-slate-50 px-3 py-2 text-xs leading-6 text-slate-500">{inventoryActionDescriptions[state.action]}</p>
          <label className="block"><span className="mb-2 block font-medium">Số lượng thay đổi <span className="text-rose-600">*</span></span><input autoFocus type="text" inputMode="numeric" pattern="[0-9]+" required maxLength={10} value={state.quantity} onChange={event => state.setQuantity(event.target.value)} aria-describedby="stock-quantity-help" className="w-full rounded-lg border border-slate-200 px-3 py-3 outline-emerald-600" /><span id="stock-quantity-help" className="mt-2 block text-xs leading-5 text-slate-500">Nhập số lượng thêm/bớt, không phải tổng tồn mới. Không được sử dụng hàng đang giữ chỗ.</span></label>
          <label className="block"><span className="mb-2 block font-medium">Lý do <span className="text-rose-600">*</span></span><textarea required minLength={5} maxLength={350} rows={3} value={state.reason} onChange={event => state.setReason(event.target.value)} placeholder="Ví dụ: Nhập bổ sung từ nhà cung cấp" className="w-full rounded-lg border border-slate-200 px-3 py-3 outline-emerald-600" /></label>
        </fieldset>
        {state.error && <p role="alert" className="rounded-lg bg-rose-50 p-3 text-xs leading-6 text-rose-700">{state.error}</p>}
        {state.stale && <button type="button" onClick={onReload} className="text-sm font-semibold text-emerald-700 underline">Tải lại chi tiết kho</button>}
        <div className="flex justify-end gap-3"><button type="button" disabled={state.busy} onClick={onClose} className="rounded-lg border border-slate-200 px-4 py-2.5 disabled:opacity-50">Hủy</button><button type="submit" disabled={state.busy || state.stale} className="rounded-lg bg-emerald-700 px-4 py-2.5 font-semibold text-white disabled:opacity-50">{state.busy ? 'Đang lưu…' : 'Lưu điều chỉnh'}</button></div>
      </div>
    </form>
  </dialog>;
}
