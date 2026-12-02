import { Icon } from '../common/primitives';

export interface EmptyStateProps {
  message?: string;
  description?: string;
  actionLabel?: string;
  onAction?: () => void;
}

export function EmptyState({
  message = 'No Data',
  description = 'Không tìm thấy dữ liệu phù hợp với tiêu chí tìm kiếm hoặc bộ lọc hiện tại.',
  actionLabel,
  onAction,
}: EmptyStateProps) {
  return (
    <div
      data-ui="empty-state"
      role="status"
      className="min-h-[320px] p-8 flex flex-col items-center justify-center gap-3 text-center bg-white border border-emerald-900/10 rounded-xl shadow-xs"
    >
      <span className="w-12 h-12 rounded-full bg-emerald-50 text-emerald-700 grid place-items-center">
        <Icon name="search" size={22} />
      </span>
      <strong className="text-sm font-bold text-slate-800">{message}</strong>
      <p className="text-xs text-slate-500 max-w-md m-0 leading-relaxed">{description}</p>
      {actionLabel && onAction && (
        <button
          type="button"
          onClick={onAction}
          className="mt-1 px-4 py-2 rounded-lg text-xs font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200 hover:bg-emerald-600 hover:text-white transition-colors cursor-pointer"
        >
          {actionLabel}
        </button>
      )}
    </div>
  );
}
