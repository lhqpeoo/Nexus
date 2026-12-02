import { toast } from 'sonner';
import { Icon } from '../../../components/common/primitives';

export function BuyerOrderCopyButton({ value, label, className = '' }: { value: string; label: string; className?: string }) {
  async function copy() {
    try {
      await navigator.clipboard.writeText(value);
      toast.success(`Đã sao chép ${label}.`);
    } catch {
      toast.error(`Không thể sao chép ${label}.`);
    }
  }

  return (
    <button
      type="button"
      onClick={() => void copy()}
      aria-label={`Sao chép ${label} ${value}`}
      title={`Sao chép ${label}`}
      className={`inline-flex size-7 shrink-0 cursor-pointer items-center justify-center text-emerald-800 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-600 ${className}`}
    >
      <Icon name="copy" size={14} />
    </button>
  );
}
