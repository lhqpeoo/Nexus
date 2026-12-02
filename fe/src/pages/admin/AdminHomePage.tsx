import { AdminSummaryCards } from '../../components/shared/AdminSummaryCards';
﻿import { useAdminDashboard } from '../../features/commerce/hooks/use-admin-dashboard';
import { AdminDashboardCharts } from '../../features/commerce/components/AdminDashboardCharts';
import type { DashboardRange } from '../../features/commerce/types/admin-dashboard-types';
import { formatCurrency } from '../../utils/currency';

export function AdminHomePage() {
  const state=useAdminDashboard(),data=state.data;
  const metrics=data?[
    {label:'GMV ĐƠN HOÀN THÀNH',value:formatCurrency(data.metrics.gmv.value),detail:'Tổng giá trị đơn hoàn thành trong kỳ'},
    {label:'ĐƠN HÀNG MỚI',value:data.metrics.orders.value.toLocaleString('vi-VN'),detail:'Đơn được tạo trong kỳ đã chọn'},
    {label:'NGƯỜI DÙNG MỚI',value:data.metrics.users.value.toLocaleString('vi-VN'),detail:'Tài khoản chưa bị xóa, tạo trong kỳ'},
    {label:'ĐẤU GIÁ ĐANG DIỄN RA',value:data.metrics.activeAuctions.toLocaleString('vi-VN'),detail:'Phiên đang mở hiện tại, không theo kỳ'},
  ]:[];
  return <div className="space-y-6 text-slate-800">
    <header className="flex flex-wrap items-start justify-between gap-4"><div><p className="text-xs text-slate-400">Hệ thống / <span className="text-emerald-700">Tổng quan</span></p><h1 className="mt-2 text-2xl font-semibold tracking-tight text-slate-900">Tổng quan hệ thống</h1></div><div className="flex flex-wrap items-center gap-3"><div aria-label="Khoảng thời gian thống kê" role="group" className="inline-flex max-w-full items-center gap-1.5 rounded-2xl border border-slate-200/80 bg-white p-1.5 shadow-sm">{([['today','Hôm nay'],['7days','7 ngày'],['30days','30 ngày']] as [DashboardRange,string][]).map(([key,label])=><button key={key} type="button" aria-pressed={state.range===key} onClick={()=>state.setRange(key)} className={`min-h-9 rounded-xl px-3 py-2 text-xs font-semibold transition-all duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500 focus-visible:ring-offset-2 motion-reduce:transition-none sm:px-4 ${state.range===key?'bg-emerald-700 text-white shadow-sm shadow-emerald-900/15':'bg-slate-50 text-slate-500 hover:bg-emerald-50 hover:text-emerald-800'}`}>{label}</button>)}</div></div></header>
    {state.error&&<div role="alert" className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700"><p>{state.error}{data?' Số liệu bên dưới là lần tải thành công trước đó.':''}</p><button onClick={state.refresh} disabled={state.loading} className="font-semibold underline disabled:opacity-40">Thử lại</button></div>}
    {state.loading&&!data&&<div role="status" aria-label="Đang tải Tổng quan" className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">{['gmv','orders','users','auctions'].map(key=><div key={key} className="h-36 animate-pulse rounded-2xl border border-slate-200 bg-white p-5"><div className="h-3 w-2/3 rounded bg-slate-100"/><div className="mt-5 h-7 w-1/2 rounded bg-slate-100"/></div>)}</div>}
    {data&&<><AdminSummaryCards items={metrics.map(item=>({...item,key:item.label}))}/><AdminDashboardCharts data={data}/></>}
  </div>;
}
