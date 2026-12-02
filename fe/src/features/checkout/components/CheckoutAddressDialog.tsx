import { useEffect, useId, useRef, type ReactNode } from 'react';
import { Icon } from '../../../components/common/primitives';

interface CheckoutAddressDialogProps {
  title: string;
  saving: boolean;
  onClose: () => void;
  children: ReactNode;
}

export function CheckoutAddressDialog({ title, saving, onClose, children }: CheckoutAddressDialogProps) {
  const dialog = useRef<HTMLDialogElement>(null);
  const titleId = useId();

  useEffect(() => {
    const element = dialog.current;
    element?.showModal();
    element?.querySelector('input')?.focus();
    return () => element?.close();
  }, []);

  return (
    <dialog
      ref={dialog}
      aria-labelledby={titleId}
      aria-busy={saving || undefined}
      onCancel={event => {
        event.preventDefault();
        if (!saving) onClose();
      }}
      className="m-auto max-h-[calc(100dvh_-_2rem)] w-[calc(100%_-_2rem)] max-w-lg overflow-y-auto overscroll-contain rounded-2xl border border-slate-200 bg-white p-0 text-slate-800 shadow-xl backdrop:bg-slate-950/45"
    >
      <header className="sticky top-0 z-10 flex items-center gap-3 border-b border-slate-100 bg-white px-5 py-4 sm:px-6">
        <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-emerald-50 text-emerald-700"><Icon name="truck" size={19} /></span>
        <h2 id={titleId} className="m-0 flex-1 text-base font-semibold">{title}</h2>
        <button type="button" aria-label="Đóng" disabled={saving} onClick={onClose} className="grid size-9 shrink-0 cursor-pointer place-items-center rounded-lg text-slate-500 hover:bg-slate-100 disabled:opacity-50">
          <Icon name="x" size={18} />
        </button>
      </header>
      {children}
    </dialog>
  );
}
