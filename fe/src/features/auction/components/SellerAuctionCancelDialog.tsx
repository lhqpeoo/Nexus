import { useEffect, useRef, useState } from 'react';
import { cancelSellerAuction } from '../services/auction-service';
export interface SellerAuctionCancelDialogProps {
  auction:{auction_id:string;auction_code:string;product_name:string};onClose:()=>void;onCancelled:(message:string)=>void;
}
export function SellerAuctionCancelDialog({auction,onClose,onCancelled}:SellerAuctionCancelDialogProps) {
  const [reason,setReason]=useState(''),[busy,setBusy]=useState(false),[error,setError]=useState('');
  const locked=useRef(false),alive=useRef(true),root=useRef<HTMLDivElement>(null);
  useEffect(()=>{alive.current=true;const previous=document.activeElement;root.current?.querySelector('textarea')?.focus();return()=>{alive.current=false;if(previous instanceof HTMLElement)previous.focus();};},[]);
  async function submit() {
    if(locked.current||reason.trim().length<5)return;
    locked.current=true;setBusy(true);setError('');
    try {
      const result=await cancelSellerAuction(auction.auction_id,{reason:reason.trim()});
      if(alive.current)onCancelled(`Đã hủy phiên ${result.auction_code} thành công.`);
    } catch(cause) {if(alive.current)setError(cause instanceof Error?cause.message:'Không hủy được phiên đấu giá.');}
    finally {locked.current=false;if(alive.current)setBusy(false);}
  }
  return <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/45 p-4">
    <div ref={root} role="alertdialog" aria-modal="true" aria-labelledby="auction-cancel-title" aria-describedby="auction-cancel-description" className="w-full max-w-lg rounded-2xl bg-white p-6 shadow-xl" onKeyDown={event=>{
      if(event.key==='Escape'&&!busy)onClose();
      if(event.key!=='Tab')return;
      const elements=root.current?.querySelectorAll<HTMLElement>('textarea:not(:disabled),button:not(:disabled)');if(!elements?.length)return;
      const first=elements[0],last=elements[elements.length-1];
      if(event.shiftKey&&document.activeElement===first){event.preventDefault();last.focus();}
      if(!event.shiftKey&&document.activeElement===last){event.preventDefault();first.focus();}
    }}>
      <div className="mb-4 flex size-11 items-center justify-center rounded-xl bg-red-50 text-red-600"><svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" className="size-6"><circle cx="12" cy="12" r="9"/><path d="m9 9 6 6m0-6-6 6"/></svg></div>
      <h2 id="auction-cancel-title" className="text-xl font-semibold text-slate-900">Hủy phiên đấu giá?</h2><p id="auction-cancel-description" className="mt-3 text-sm leading-6 text-slate-500">Phiên của <strong className="text-slate-700">{auction.product_name}</strong> sẽ bị hủy. Bạn không thể hoàn tác thao tác này.</p>
      <label className="mt-5 block text-sm font-medium">Lý do hủy<textarea disabled={busy} value={reason} maxLength={350} onChange={event=>setReason(event.target.value)} className="mt-2 min-h-28 w-full rounded-xl border border-slate-200 p-3 outline-none focus:border-emerald-600 disabled:bg-slate-50"/></label><p className="mt-2 text-xs text-slate-400">Nhập từ 5 đến 350 ký tự.</p>
      {error&&<p role="alert" className="mt-4 rounded-xl bg-red-50 p-3 text-sm text-red-700">{error}</p>}
      <div className="mt-6 flex justify-end gap-3"><button type="button" disabled={busy} onClick={onClose} className="rounded-xl border border-slate-200 px-4 py-2.5 text-sm disabled:opacity-40">Giữ phiên</button><button type="button" disabled={busy||reason.trim().length<5} onClick={()=>{void submit();}} className="rounded-xl bg-red-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-red-700 disabled:opacity-40">{busy?'Đang hủy...':'Xác nhận hủy'}</button></div>
    </div>
  </div>;
}
