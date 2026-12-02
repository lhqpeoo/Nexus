import type { MouseEventHandler } from 'react';
import { Icon } from '../common/primitives';
import { Link } from '../ui/RouterShim';

type AdminRowActionProps = {
  action: 'view' | 'edit' | 'delete';
  label: string;
} & ({ to: string; onClick?: never; disabled?: never } | { to?: never; onClick: MouseEventHandler<HTMLButtonElement>; disabled?: boolean });

export function AdminRowAction({ action, label, to, onClick, disabled }: AdminRowActionProps) {
  const color = action === 'delete'
    ? 'border-rose-200 bg-rose-50 text-rose-700 hover:bg-rose-100 focus-visible:outline-rose-600'
    : 'border-emerald-200 bg-emerald-50 text-emerald-700 hover:bg-emerald-100 focus-visible:outline-emerald-600';
  const className = `inline-grid size-9 shrink-0 cursor-pointer place-items-center rounded-lg border transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 ${color}`;
  const content = action === 'view' ? <Icon name="eye" size={16} /> : (
    <svg aria-hidden="true" className="size-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
      <path d={action === 'edit' ? 'm16 3 5 5-12 12-6 1 1-6L16 3ZM13 6l5 5' : 'M3 6h18M9 6V3h6v3M5 6l1 15h12l1-15M10 10v7M14 10v7'} />
    </svg>
  );

  if (to !== undefined) return <Link to={to} aria-label={label} title={label} className={className}>{content}</Link>;
  return <button type="button" onClick={onClick} disabled={disabled} aria-label={label} title={label} className={className + ' disabled:cursor-not-allowed disabled:opacity-50'}>{content}</button>;
}
