import { Icon } from '../../../components/common/primitives';
import type { AdminUserItemDto } from '../../../services/admin.service';

const roles=[{value:'ALL',label:'Tất cả'},{value:'BUYER',label:'Người mua'},{value:'SELLER',label:'Người bán'},{value:'SUPPORT',label:'CSKH'},{value:'ADMIN',label:'Quản trị viên'}];
const roleStyles={
  ADMIN:'border-emerald-600 bg-emerald-700 text-white',
  SELLER:'border-amber-200 bg-amber-50 text-amber-800',
  SUPPORT:'border-violet-200 bg-violet-100 text-violet-800',
  BUYER:'border-emerald-200 bg-emerald-50 text-emerald-800',
};
const roleLabels={ADMIN:'Quản trị viên',SELLER:'Đối tác bán hàng',SUPPORT:'CSKH / Hỗ trợ',BUYER:'Khách mua hàng'};
export function ReputationRoleBadge({role}:{role:AdminUserItemDto['primaryRole']}){
  return <span className={`inline-flex h-8 w-36 shrink-0 items-center justify-center gap-2 whitespace-nowrap rounded-lg border px-3 py-1.5 text-[11px] font-semibold shadow-sm ${roleStyles[role]}`}><span className="size-1.5 rounded-full bg-current opacity-70"/>{roleLabels[role]}</span>;
}
export function ReputationUserIdentity({user}:{user:AdminUserItemDto}){
  return <div className={`flex items-center gap-3 ${user.primaryRole==='ADMIN'?'min-h-12':''}`}>
    <div className={`relative grid size-9 shrink-0 place-items-center rounded-full border text-xs font-bold ${roleStyles[user.primaryRole]}`}>
      {user.primaryRole==='ADMIN'&&<svg aria-hidden="true" className="absolute -top-3.5 left-1/2 size-3.5 -translate-x-1/2 text-amber-500" viewBox="0 0 24 24" fill="currentColor"><path d="m3 6 5 4 4-7 4 7 5-4-3 12H6L3 6Z"/><path d="M7 20h10v2H7z"/></svg>}
      {user.fullName.split(' ').filter(Boolean).slice(-2).map(part=>part[0]).join('').toUpperCase()}
    </div><div className="min-w-0"><p className="font-semibold text-slate-900">{user.fullName}</p><p className="mt-0.5 text-[11px] text-slate-500">{user.email}</p></div>
  </div>;
}
export function ReputationFilters({search,role,trust,onSearch,onRole,onTrust}:{search:string;role:string;trust:string;onSearch:(value:string)=>void;onRole:(value:string)=>void;onTrust:(value:string)=>void}){
  return <section aria-label="Bộ lọc uy tín" className="rounded-2xl border border-slate-200/80 bg-white shadow-sm">
    <div className="flex flex-wrap border-b border-slate-100 sm:flex-nowrap">
      <div className="relative min-w-52 flex-1"><span className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-slate-400"><Icon name="search" size={14}/></span><input aria-label="Tìm người dùng" value={search} onChange={event=>onSearch(event.target.value)} placeholder="Tìm theo tên, email, tên đăng nhập…" className="min-h-14 w-full rounded-tl-2xl bg-slate-50/40 py-4 pl-11 pr-4 text-xs placeholder-slate-400 focus:bg-emerald-50/40 focus:outline-none focus:shadow-[inset_0_-2px_0_0_#059669]"/></div>
      <select aria-label="Lọc mức uy tín" value={trust} onChange={event=>onTrust(event.target.value)} className="min-h-14 max-w-full border-t border-slate-100 bg-white px-4 text-xs text-slate-600 outline-none focus:bg-emerald-50 sm:rounded-tr-2xl sm:border-l sm:border-t-0">
        <option value="ALL">Tất cả mức uy tín</option><option value="HIGH">Uy tín tốt</option><option value="NORMAL">Đạt chuẩn mua bán</option><option value="SELL_BLOCKED">Hạn chế bán hàng</option><option value="BID_BLOCKED">Hạn chế đấu giá</option>
      </select>
    </div>
    <div className="flex flex-wrap items-center justify-between gap-2 px-4"><div role="group" aria-label="Lọc vai trò" className="flex flex-wrap gap-1 sm:gap-3">{roles.map(item=><button key={item.value} type="button" aria-pressed={role===item.value} onClick={()=>onRole(item.value)} className={`min-h-12 whitespace-nowrap border-b-2 px-3 py-3 text-xs font-medium transition-colors focus-visible:outline-2 focus-visible:outline-emerald-600 ${role===item.value?'border-emerald-600 bg-emerald-50/40 font-semibold text-emerald-700':'border-transparent text-slate-500 hover:bg-slate-50 hover:text-slate-800'}`}>{item.label}</button>)}</div>
      {(search||role!=='ALL'||trust!=='ALL')&&<button type="button" onClick={()=>{onSearch('');onRole('ALL');onTrust('ALL');}} className="rounded-lg px-3 py-2 text-xs text-rose-600 hover:bg-rose-50">Xóa bộ lọc</button>}
    </div>
  </section>;
}
