import { useEffect, useRef, useState } from 'react';
export interface SellerOrderCancelDialogProps {
  kind:'cancel'; orderCode:string; busy:boolean; uncertain:boolean; error:string;
  onClose:()=>void; onConfirm:(note:string)=>void;
}
export function SellerOrderCancelDialog({orderCode,busy,uncertain,error,onClose,onConfirm}:SellerOrderCancelDialogProps) {
  const [note,setNote] = useState(''), root=useRef<HTMLDivElement>(null);
  useEffect(()=>{const previous=document.activeElement;root.current?.querySelector('textarea')?.focus();return()=>{if(previous instanceof HTMLElement)previous.focus();};},[]);
  return <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/40 p-4">
    <div ref={root} role="alertdialog" aria-modal="true" aria-labelledby="seller-order-confirm-title" aria-describedby="seller-order-confirm-description" className="w-full max-w-lg rounded-2xl bg-white p-6 shadow-xl" onKeyDown={event=>{
      if(event.key==='Escape'&&!busy&&!uncertain)onClose();
      if(event.key!=='Tab')return;
      const elements=root.current?.querySelectorAll<HTMLElement>('textarea:not(:disabled),button:not(:disabled)');if(!elements?.length)return;
      const first=elements[0],last=elements[elements.length-1];
      if(event.shiftKey&&document.activeElement===first){event.preventDefault();last.focus();}
      if(!event.shiftKey&&document.activeElement===last){event.preventDefault();first.focus();}
    }}>
      <h2 id="seller-order-confirm-title" className="text-lg font-semibold">Hủy đơn hàng</h2>
      <p id="seller-order-confirm-description" className="mt-3 text-sm leading-6 text-slate-500">Đơn {orderCode} sẽ được hủy và giải phóng hàng đang giữ. Thao tác không thể hoàn tác.</p>
      <label className="mt-5 block text-sm font-medium">Lý do hủy<textarea value={note} disabled={busy||uncertain} maxLength={350} onChange={event=>setNote(event.target.value)} className="mt-2 min-h-28 w-full rounded-xl border border-slate-200 p-3 outline-none focus:border-emerald-600 disabled:bg-slate-50"/></label>
      <p className="mt-1 text-xs text-slate-400">Từ 5 đến 350 ký tự.</p>
      {error&&<p role="alert" className="mt-4 rounded-lg bg-red-50 p-3 text-sm text-red-700">{error}</p>}
      {uncertain&&<p className="mt-3 text-sm text-amber-700">Chưa xác định được kết quả. Bấm thử lại để kiểm tra và gửi lại đúng yêu cầu cũ.</p>}
      <div className="mt-6 flex justify-end gap-3"><button type="button" disabled={busy||uncertain} onClick={onClose} className="rounded-xl border border-slate-200 px-4 py-2.5 text-sm disabled:opacity-40">Quay lại</button><button type="button" disabled={busy||note.trim().length<5} onClick={()=>onConfirm(note)} className="rounded-xl bg-red-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-red-700 disabled:opacity-40">{busy?'Đang xử lý...':uncertain?'Thử lại':'Xác nhận hủy'}</button></div>
    </div>
  </div>;
}
