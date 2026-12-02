import { useEffect,useId,useRef,type ReactNode } from 'react';
export const catalogInput='w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500 disabled:bg-slate-100';
export const catalogButton='rounded-xl border border-slate-200 bg-white px-4 py-2 text-sm hover:bg-slate-50 disabled:opacity-50';
export function AdminCatalogDialog({title,children,onClose,busy=false}:{title:string;children:ReactNode;onClose:()=>void;busy?:boolean}){
  const ref=useRef<HTMLDialogElement>(null),heading=useId();
  useEffect(()=>{ref.current?.showModal();const previous=document.activeElement;return()=>{if(previous instanceof HTMLElement)previous.focus();};},[]);
  return <dialog ref={ref} aria-labelledby={heading} onCancel={e=>{e.preventDefault();if(!busy)onClose();}} className="m-auto max-h-[90vh] w-[min(94vw,900px)] overflow-auto rounded-2xl border border-slate-200 bg-white p-6 text-slate-800 shadow-xl backdrop:bg-slate-900/40"><header className="mb-6 flex items-center justify-between gap-4"><h2 id={heading} className="text-xl font-semibold">{title}</h2><button type="button" aria-label="Đóng" disabled={busy} onClick={onClose} className={catalogButton}>×</button></header>{children}</dialog>;
}
export function CatalogFeedback({loading,error,onRetry}:{loading:boolean;error:string;onRetry:()=>void}){
  return <>{loading&&<p role="status" className="p-5 text-sm text-slate-500">Đang tải dữ liệu…</p>}{error&&<div role="alert" className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700">{error}<button className="ml-4 underline" onClick={onRetry}>Thử lại</button></div>}</>;
}
