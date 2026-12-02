export function CatalogStatusBadge({ status, label }: { status: string; label: string }) {
  const tone = status === 'ACTIVE' ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
    : status === 'DRAFT' ? 'border-amber-200 bg-amber-50 text-amber-800'
      : 'border-slate-200 bg-slate-100 text-slate-600';
  return <span className={`inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg border px-2.5 py-1 text-[11px] font-semibold ${tone}`}><span className="size-1.5 rounded-full bg-current opacity-70" />{label}</span>;
}

export function CatalogSearchIcon() {
  return <svg aria-hidden="true" className="pointer-events-none absolute left-4 top-1/2 size-4 -translate-y-1/2 text-slate-400" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round"><circle cx="10.5" cy="10.5" r="6.5" /><path d="m16 16 4 4" /></svg>;
}

export const catalogTab = 'min-h-12 whitespace-nowrap border-b-2 px-3 py-3 text-xs font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-[-3px] focus-visible:outline-emerald-600';
export const catalogTabActive = 'border-emerald-600 bg-emerald-50/40 font-semibold text-emerald-700';
export const catalogTabIdle = 'border-transparent text-slate-500 hover:bg-slate-50 hover:text-slate-800';
export const catalogFilterSelect = 'min-h-11 w-full rounded-xl border border-slate-200 bg-slate-50/60 px-3 py-2.5 text-xs text-slate-600 focus:border-emerald-500 focus:outline-none focus:ring-2 focus:ring-emerald-500/10';
