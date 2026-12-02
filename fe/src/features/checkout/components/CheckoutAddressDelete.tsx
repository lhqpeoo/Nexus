import { Button } from '../../../components/common/primitives';
import type { Address } from '../types/checkout-types';
import { CheckoutAddressDialog } from './CheckoutAddressDialog';

interface CheckoutAddressDeleteProps {
  address: Address;
  confirming: boolean;
  disabled: boolean;
  deleting: boolean;
  error: string;
  onRequest: () => void;
  onClose: () => void;
  onDelete: () => void;
}

export function CheckoutAddressDelete({ address, confirming, disabled, deleting, error, onRequest, onClose, onDelete }: CheckoutAddressDeleteProps) {
  return (
    <>
      <button
        type="button"
        aria-label={`Xóa địa chỉ của ${address.recipientName}, ${address.addressLine}`}
        title="Xóa địa chỉ"
        disabled={disabled}
        onClick={onRequest}
        className="mr-2 grid size-9 shrink-0 cursor-pointer place-items-center rounded text-rose-700 hover:bg-rose-50 disabled:cursor-not-allowed disabled:opacity-50"
      >
        <svg aria-hidden="true" className="size-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
          <path d="M3 6h18M9 6V3h6v3M5 6l1 15h12l1-15M10 10v7M14 10v7" />
        </svg>
      </button>
      {confirming && (
        <CheckoutAddressDialog title="Xóa địa chỉ giao hàng?" saving={deleting} onClose={onClose}>
          <div className="space-y-2 px-5 py-5 text-sm sm:px-6">
            <p className="font-semibold text-slate-900">{address.recipientName}</p>
            <p className="break-words text-slate-600">{[address.addressLine, address.ward, address.district, address.province].filter(Boolean).join(', ')}</p>
            {error && <p role="alert" className="rounded-lg bg-rose-50 p-3 text-rose-700">{error}</p>}
          </div>
          <footer className="flex justify-end gap-2 border-t border-slate-100 px-5 py-4 sm:px-6">
            <Button type="button" variant="secondary" disabled={deleting} onClick={onClose}>Hủy</Button>
            <Button type="button" variant="danger" disabled={deleting} onClick={onDelete}>{deleting ? 'Đang xóa…' : 'Xóa địa chỉ'}</Button>
          </footer>
        </CheckoutAddressDialog>
      )}
    </>
  );
}
