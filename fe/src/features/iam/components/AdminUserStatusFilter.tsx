import { useEffect, useId, useRef, useState } from 'react';

const statuses = [
  { value: 'ALL', label: 'Tất cả' },
  { value: 'ACTIVE', label: 'Đang hoạt động' },
  { value: 'PENDING', label: 'Chờ xác minh' },
  { value: 'LOCKED', label: 'Đang tạm khóa' },
  { value: 'RESTRICTED', label: 'Cần lưu ý', description: 'Uy tín dưới 50 điểm' },
];

export function AdminUserStatusFilter({ value, onChange }: { value: string; onChange: (value: string) => void }) {
  const [open, setOpen] = useState(false);
  const container = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const options = useRef<HTMLDivElement>(null);
  const id = useId();
  const active = value !== 'ALL';
  useEffect(() => {
    if (!open) return;
    const outside = (event: PointerEvent) => {
      if (!container.current?.contains(event.target as Node)) setOpen(false);
    };
    const escape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') { setOpen(false); trigger.current?.focus(); }
    };
    document.addEventListener('pointerdown', outside);
    document.addEventListener('keydown', escape);
    return () => { document.removeEventListener('pointerdown', outside); document.removeEventListener('keydown', escape); };
  }, [open]);
  return <div ref={container} className="relative w-full border-t border-slate-200/70 sm:w-auto sm:shrink-0 sm:border-t-0 sm:border-l" onBlur={event => {
    if (!event.currentTarget.contains(event.relatedTarget)) setOpen(false);
  }}>
    <button ref={trigger} type="button" aria-label={`Lọc theo trạng thái: ${statuses.find(status => status.value === value)?.label ?? 'Tất cả'}`} aria-expanded={open} aria-controls={id} onClick={() => setOpen(current => !current)}
      onKeyDown={event => { if (event.key === 'ArrowDown') { event.preventDefault(); setOpen(true); requestAnimationFrame(() => options.current?.querySelector('button')?.focus()); } }}
      className={`flex h-full min-h-14 w-full items-center justify-between gap-4 px-5 py-4 text-xs font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-[-3px] focus-visible:outline-emerald-600 sm:rounded-tr-2xl ${active ? 'bg-emerald-50 text-emerald-800' : 'bg-slate-50/60 text-slate-600 hover:bg-slate-100'}`}>
      <span className="font-semibold">{statuses.find(status => status.value === value)?.label ?? 'Tất cả'}</span>
      <svg aria-hidden="true" className={`size-3.5 shrink-0 transition-transform ${open ? 'rotate-180' : ''}`} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8"><path d="m6 9 6 6 6-6" /></svg>
    </button>
    {open && <div ref={options} id={id} role="group" aria-label="Lọc theo trạng thái tài khoản" className="absolute right-0 top-full z-40 mt-2 w-72 max-w-full rounded-2xl border border-slate-200 bg-white p-1.5 shadow-xl shadow-slate-900/10 sm:max-w-none">
      {statuses.map(status => <button key={status.value} type="button" aria-pressed={value === status.value}
        onClick={() => { onChange(status.value); setOpen(false); trigger.current?.focus(); }}
        onKeyDown={event => {
          const buttons = Array.from(options.current?.querySelectorAll('button') ?? []);
          const index = buttons.indexOf(event.currentTarget);
          if (event.key === 'ArrowDown' || event.key === 'ArrowUp') { event.preventDefault(); buttons[(index + (event.key === 'ArrowDown' ? 1 : buttons.length - 1)) % buttons.length]?.focus(); }
        }}
        className={`flex w-full items-center justify-between gap-3 rounded-xl px-3 py-2.5 text-left text-xs focus-visible:outline-2 focus-visible:outline-emerald-600 ${value === status.value ? 'bg-emerald-50 font-semibold text-emerald-800' : 'text-slate-600 hover:bg-slate-50'}`}>
        <span>{status.label}{status.description && <span className="mt-1 block text-[11px] font-normal text-slate-500">{status.description}</span>}</span>
        {value === status.value && <svg aria-hidden="true" className="size-4 shrink-0 text-emerald-600" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="m5 12 4 4L19 6" /></svg>}
      </button>)}
    </div>}
  </div>;
}
