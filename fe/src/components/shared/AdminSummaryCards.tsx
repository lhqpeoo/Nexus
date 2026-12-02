import { type ReactNode } from 'react';
import { AdminAnimatedStat } from './AdminAnimatedStat';

export interface AdminSummaryCardItem {
  key:string;
  label:string;
  value:ReactNode;
  detail?:ReactNode;
  onClick?:()=>void;
  active?:boolean;
}
export interface AdminSummaryCardsProps {items:AdminSummaryCardItem[];label?:string;animateOnHover?:boolean;columns?:3|4}

export function AdminSummaryCard({item,animateOnHover=true}:{item:AdminSummaryCardItem;animateOnHover?:boolean}) {
  const selected=Boolean(item.onClick&&item.active);
  const tone=selected
    ? 'border-emerald-600 bg-emerald-200 shadow-md shadow-emerald-900/10 ring-2 ring-emerald-500/25'
    : item.onClick
      ? `border-emerald-200 bg-emerald-100 ${animateOnHover?'hover:border-emerald-400':''}`
      : `border-emerald-100 bg-emerald-50 ${animateOnHover?'hover:border-emerald-300':''}`;
  const className=`relative block min-h-33 h-full w-full rounded-2xl border p-5 text-left shadow-sm transition-[box-shadow,border-color,background-color] duration-300 ease-out motion-reduce:transition-none ${animateOnHover?'hover:shadow-lg hover:shadow-emerald-900/5':''} ${tone} ${item.onClick?'cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-600':'cursor-default'}`;
  const content=<>
    <span className={`block text-xs font-semibold uppercase tracking-wide ${selected?'text-emerald-900':'text-emerald-800/80'}`}>{item.label}</span>
    <span className="mt-3 block break-words text-2xl font-semibold tracking-tight text-slate-900 tabular-nums"><AdminAnimatedStat>{typeof item.value==='number'?item.value.toLocaleString('vi-VN'):item.value}</AdminAnimatedStat></span>
    {item.detail!=null&&<span className="mt-3 block text-xs leading-5 text-slate-500">{item.detail}</span>}
  </>;
  return item.onClick ? <button type="button" onClick={item.onClick} aria-pressed={item.active} className={className}>{content}</button>
    : <article aria-label={item.label} className={className}>{content}</article>;
}

export function AdminSummaryCards({items,label='Thống kê tổng hợp',animateOnHover=true,columns=4}:AdminSummaryCardsProps) {
  return <section aria-label={label} className={'grid gap-4 sm:grid-cols-2 '+(columns===3?'lg:grid-cols-3':'xl:grid-cols-4')}>
    {items.map(item=><div key={item.key} className="min-w-0"><AdminSummaryCard item={item} animateOnHover={animateOnHover}/></div>)}
  </section>;
}
