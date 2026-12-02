export type PaginationProps = {
  page: number;
  onPageChange: (page: number) => void;
  disabled?: boolean;
} & ({ totalPages: number; hasNext?: never } | { totalPages?: never; hasNext: boolean });

function pageNumbers(page: number, total: number) {
  if (total <= 7) return Array.from({ length: total }, (_, index) => index + 1);
  if (page <= 3) return [1, 2, 3, total];
  if (page >= total - 2) return [1, total - 2, total - 1, total];
  return [1, page - 1, page, page + 1, total];
}

const buttonClass = 'inline-flex h-8 items-center justify-center rounded-lg border border-slate-200 bg-white text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-40';

export function Pagination({ page, totalPages, hasNext, onPageChange, disabled = false }: PaginationProps) {
  const last = totalPages === undefined ? undefined : Math.max(1, totalPages);
  const current = Math.min(Math.max(1, page), last ?? Infinity);
  const numbers = last === undefined ? [current] : pageNumbers(current, last);

  return (
    <nav aria-label="Phân trang" className="flex flex-wrap items-center gap-1.5">
      <button type="button" className={`${buttonClass} px-3`} disabled={disabled || current === 1} onClick={() => onPageChange(current - 1)}>
        <span aria-hidden="true" className="mr-1">‹</span>Trước
      </button>
      {numbers.flatMap((number, index) => {
        const active = number === current;
        const button = (
          <button
            key={number}
            type="button"
            aria-label={`Trang ${number}`}
            aria-current={active ? 'page' : undefined}
            className={active ? 'h-8 min-w-8 rounded-lg bg-emerald-700 px-2 text-xs font-bold tabular-nums text-white shadow-sm' : `${buttonClass} min-w-8 px-2 tabular-nums`}
            disabled={disabled && !active}
            onClick={() => { if (!active) onPageChange(number); }}
          >
            {number}
          </button>
        );
        return number - numbers[index - 1] > 1
          ? [<span key={`gap-${number}`} aria-hidden="true" className="px-1 text-xs text-slate-400">…</span>, button]
          : [button];
      })}
      <button type="button" className={`${buttonClass} px-3`} disabled={disabled || (last === undefined ? !hasNext : current === last)} onClick={() => onPageChange(current + 1)}>
        Sau<span aria-hidden="true" className="ml-1">›</span>
      </button>
    </nav>
  );
}
