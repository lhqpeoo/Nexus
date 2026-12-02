import { useEffect, useRef, type ReactNode } from 'react';
export interface NotificationDialogProps { title: string; onClose: () => void; children: ReactNode; busy?: boolean }
export function NotificationDialog({ title, onClose, children, busy }: NotificationDialogProps) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => { const element = dialog.current; element?.showModal(); return () => element?.close(); }, []);
  return <dialog ref={dialog} aria-label={title} aria-busy={busy || undefined} onCancel={event => { if (busy) event.preventDefault(); else onClose(); }}
    onClick={event => { if (event.target === event.currentTarget && !busy) onClose(); }}
    className="m-auto w-[min(640px,calc(100%_-_32px))] max-h-[85vh] overflow-y-auto overscroll-contain rounded-2xl border border-emerald-900/10 bg-white p-0 text-slate-800 shadow-xl backdrop:bg-slate-950/40">
    <div className="sticky top-0 z-10 flex items-center justify-between gap-4 border-b border-slate-100 bg-white px-6 py-5">
      <h2 className="text-lg font-bold">{title}</h2>
      <button type="button" autoFocus disabled={busy} aria-label="Đóng" onClick={onClose} className="rounded-lg px-3 py-1 text-xl hover:bg-slate-100 disabled:opacity-50">×</button>
    </div>
    {children}
  </dialog>;
}
