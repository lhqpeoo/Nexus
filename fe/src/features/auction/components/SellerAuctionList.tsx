import { Pagination } from '../../../components/ui/Pagination';
import { AdminWorkspaceHeader } from '../../../components/shared/AdminWorkspaceHeader';
﻿import { useState } from 'react';
import { Link,useNavigate } from '../../../components/ui/RouterShim';
import { useAuctionClock,useSellerAuctions } from '../hooks/use-seller-auctions';
import { SellerAuctionTable } from './SellerAuctionTable';
import { SellerAuctionCancelDialog } from './SellerAuctionCancelDialog';
import { AUCTION_STATUS_LABELS } from '../utils/auction-formatters';
import type { AuctionStatus,SellerAuctionItem } from '../types/seller-auction-types';
export interface SellerAuctionListProps { onSelectAuction?:(auctionId:string)=>void }
export function SellerAuctionList({onSelectAuction}:SellerAuctionListProps) {
  const navigate=useNavigate(),now=useAuctionClock();
  const [cancelTarget,setCancelTarget]=useState<SellerAuctionItem|null>(null),[feedback,setFeedback]=useState('');
  const state=useSellerAuctions(!!cancelTarget),items=state.data?.items??[];
  const totalPages=Math.max(1,state.data?.totalPages??1),page=state.data?.page??state.page;
  const filtered=state.search.trim()!==''||state.status!=='ALL';
  return <section className="space-y-6 text-slate-800">
    <AdminWorkspaceHeader section="Vận hành bán hàng" title="Quản lý phiên đấu giá" description="Theo dõi và quản lý các phiên đấu giá của gian hàng.">
      <Link to="/seller/auctions/create" className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-emerald-700 px-5 py-3 text-sm font-semibold text-white shadow-sm transition hover:bg-emerald-800"><span aria-hidden="true" className="text-lg leading-none">+</span> Tạo phiên đấu giá</Link>
    </AdminWorkspaceHeader>
    {feedback&&<p role="status" className="rounded-xl border border-emerald-100 bg-emerald-50 p-4 text-sm text-emerald-800">{feedback}</p>}
    <section aria-label="Quản lý các phiên đấu giá" className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
      <div role="tablist" aria-label="Trạng thái phiên đấu giá" className="flex overflow-x-auto border-b border-slate-100 px-3 sm:px-5">
        {(['ALL',...Object.keys(AUCTION_STATUS_LABELS)] as (AuctionStatus|'ALL')[]).map(status=><button key={status} type="button" role="tab" aria-selected={state.status===status} onClick={()=>state.setStatus(status)} className={`relative shrink-0 border-b-2 px-4 py-5 text-sm font-medium transition ${state.status===status?'border-emerald-600 text-emerald-700':'border-transparent text-slate-500 hover:text-slate-800'}`}>{status==='ALL'?'Tất cả':AUCTION_STATUS_LABELS[status]}</button>)}
      </div>
      <div className="flex flex-wrap items-center justify-between gap-4 p-5">
        <label className="relative block w-full sm:max-w-sm"><span className="sr-only">Tìm mã phiên hoặc tên sản phẩm</span><svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" className="pointer-events-none absolute left-3.5 top-3 size-5 text-slate-400"><circle cx="10.5" cy="10.5" r="6.5"/><path d="m16 16 4 4"/></svg><input type="search" maxLength={100} value={state.search} onChange={event=>state.setSearch(event.target.value)} placeholder="Tìm mã phiên hoặc tên sản phẩm..." className="min-h-11 w-full rounded-xl border border-slate-200 bg-slate-50/60 py-2.5 pl-11 pr-4 text-sm outline-none transition placeholder:text-slate-400 focus:border-emerald-600 focus:bg-white focus:ring-3 focus:ring-emerald-600/10"/></label>
        <div className="flex items-center gap-4">{!state.loading&&!state.error&&<span className="text-xs text-slate-400"><strong className="font-semibold text-slate-700">{state.data?.totalItems??0}</strong> phiên{filtered?' phù hợp':''}</span>}{filtered&&<button type="button" onClick={()=>{state.setSearch('');state.setStatus('ALL');}} className="text-xs font-medium text-slate-500 hover:text-emerald-700">Xóa lọc</button>}</div>
      </div>
      {state.loading?<div role="status" aria-label="Đang tải danh sách đấu giá" className="space-y-1 border-t border-slate-100 p-5">{['one','two','three','four'].map(key=><div key={key} className="flex animate-pulse items-center justify-between gap-5 border-b border-slate-100 py-6"><div className="w-1/3 space-y-3"><div className="h-4 rounded bg-slate-100"/><div className="h-3 w-2/3 rounded bg-slate-50"/></div><div className="h-6 w-20 rounded-full bg-slate-100"/><div className="h-4 w-24 rounded bg-slate-100"/></div>)}</div>:state.error?<div role="alert" className="border-t border-slate-100 px-6 py-14 text-center"><p className="font-semibold text-red-700">Không tải được danh sách</p><p className="mt-2 text-sm text-slate-500">{state.error}</p><button onClick={state.refresh} className="mt-5 rounded-xl border border-slate-200 px-4 py-2.5 text-sm font-medium text-slate-700">Thử lại</button></div>:!items.length?<div className="border-t border-slate-100 px-6 py-16 text-center"><span aria-hidden="true" className="mx-auto flex size-14 items-center justify-center rounded-2xl bg-emerald-50 text-2xl text-emerald-600">◇</span><h2 className="mt-5 text-lg font-semibold text-slate-800">No Data</h2><p className="mt-2 text-sm text-slate-500">{filtered?'Không tìm thấy phiên phù hợp. Thử thay đổi bộ lọc.':'Bạn chưa có phiên đấu giá. Bắt đầu với sản phẩm đầu tiên của mình.'}</p>{!filtered&&<Link to="/seller/auctions/create" className="mt-6 inline-block text-sm font-semibold text-emerald-700">Tạo phiên đầu tiên →</Link>}</div>:<SellerAuctionTable items={items} now={now} onView={id=>onSelectAuction?onSelectAuction(id):navigate(`/seller/auctions/${id}`)} onEdit={id=>navigate(`/seller/auctions/${id}/edit`)} onCancel={setCancelTarget}/>}
      {!state.loading && !state.error && items.length > 0 && <footer className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 bg-slate-50/60 px-5 py-3.5 text-xs text-slate-500"><p>Hiển thị {(page-1)*(state.data?.pageSize??10)+1}–{(page-1)*(state.data?.pageSize??10)+items.length} trong {state.data?.totalItems} phiên</p><Pagination page={page} totalPages={totalPages} onPageChange={state.setPage} /></footer>}
    </section>
    <p className="text-xs text-slate-400">Trạng thái và giá được cập nhật tự động mỗi 30 giây khi bạn đang xem trang.</p>
    {cancelTarget&&<SellerAuctionCancelDialog auction={cancelTarget} onClose={()=>{setCancelTarget(null);state.refresh();}} onCancelled={message=>{setFeedback(message);setCancelTarget(null);state.refresh();}}/>}
  </section>;
}
