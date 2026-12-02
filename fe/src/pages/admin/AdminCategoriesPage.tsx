import { AdminRowAction } from '../../components/shared/AdminRowAction';
import { useState } from 'react';
import { navigateToPath } from '../../components/ui/RouterShim';
import { adminCatalogService,catalogError } from '../../features/catalog/services/admin-catalog-service';
import { useAdminCatalog,useCatalogPermissions,useCatalogSearch } from '../../features/catalog/hooks/use-admin-catalog';
import type { AdminCategory } from '../../features/catalog/types/admin-catalog-types';
import { AdminCatalogDialog,CatalogFeedback,catalogButton } from '../../features/catalog/components/AdminCatalogDialog';
import { CatalogSearchIcon,CatalogStatusBadge,catalogTab,catalogTabActive,catalogTabIdle } from '../../features/catalog/components/AdminCatalogPresentation';
export function AdminCategoriesPage(){
  const can=useCatalogPermissions(),state=useAdminCatalog(signal=>can('CATEGORY.LIST')?adminCatalogService.categories(signal):Promise.reject(Error('Bạn không có quyền xem danh mục.')),[]);
  const [remove,setRemove]=useState<AdminCategory|null>(null);
  const [search,setSearch]=useState(''),query=useCatalogSearch(search),[status,setStatus]=useState('ALL'),[busy,setBusy]=useState(false),[message,setMessage]=useState(''),[error,setError]=useState('');
  const rows=state.data??[];
  const path=(row:AdminCategory)=>{const parts=[row.categoryName];let id=row.parentCategoryId;const seen=new Set([row.categoryId]);while(id&&!seen.has(id)){seen.add(id);const parent=rows.find(r=>r.categoryId===id);if(!parent)break;parts.unshift(parent.categoryName);id=parent.parentCategoryId;}return parts.join(' › ');};
  const visible=rows.filter(r=>(status==='ALL'||r.status===status)&&path(r).toLowerCase().includes(query.toLowerCase()));
  const ordered:AdminCategory[]=[];const add=(parent:string|null)=>{for(const row of visible.filter(r=>r.parentCategoryId===parent)){ordered.push(row);add(row.categoryId);}};add(null);for(const row of visible)if(!ordered.includes(row))ordered.push(row);
  async function confirmDelete(){if(!remove||busy)return;setBusy(true);setError('');try{await adminCatalogService.remove('categories',remove.categoryId);setRemove(null);setMessage('Đã xóa danh mục.');state.refresh();}catch(e){setError(catalogError(e));}finally{setBusy(false);}}
  return <main className="space-y-6 text-slate-800">
    <header className="flex flex-wrap items-center justify-between gap-4"><div><p className="text-xs text-slate-400">Danh mục &amp; Sản phẩm / <span className="text-emerald-700">Danh mục</span></p><h1 className="mt-2 text-2xl font-semibold tracking-tight text-slate-900">Quản lý danh mục</h1><p className="mt-2 text-xs text-slate-500">Tổ chức danh mục và phân cấp sản phẩm trên sàn.</p></div>{can('CATEGORY.CREATE')&&<button onClick={()=>navigateToPath('/admin/categories/create')} className="inline-flex min-h-10 items-center gap-2 rounded-xl bg-emerald-700 px-4 py-2 text-xs font-semibold text-white shadow-sm transition-colors hover:bg-emerald-800"><span aria-hidden="true" className="text-lg leading-none">+</span>Tạo danh mục</button>}</header>
    {message&&<p role="status" className="rounded-xl bg-emerald-50 p-4 text-emerald-800">{message}</p>}{error&&!remove&&<p role="alert" className="text-red-700">{error}</p>}
    <section aria-label="Bộ lọc danh mục" className="rounded-2xl border border-slate-200/80 bg-white shadow-sm">
      <div className="relative border-b border-slate-100"><CatalogSearchIcon/><input aria-label="Tìm danh mục" placeholder="Tìm theo tên danh mục hoặc phân cấp…" value={search} onChange={e=>setSearch(e.target.value)} className="min-h-14 w-full rounded-t-2xl bg-slate-50/40 py-4 pl-11 pr-4 text-xs placeholder-slate-400 transition-colors focus:bg-emerald-50/40 focus:outline-none focus:shadow-[inset_0_-2px_0_0_#059669]"/></div>
      <div className="flex flex-wrap items-center justify-between gap-2 px-4"><div role="group" aria-label="Trạng thái danh mục" className="flex flex-wrap gap-1 sm:gap-3">{[['ALL','Tất cả'],['ACTIVE','Hoạt động'],['INACTIVE','Ngừng hoạt động']].map(([value,label])=><button key={value} type="button" aria-pressed={status===value} onClick={()=>setStatus(value)} className={`${catalogTab} ${status===value?catalogTabActive:catalogTabIdle}`}>{label}</button>)}</div>{(search||status!=='ALL')&&<button onClick={()=>{setSearch('');setStatus('ALL');}} className="rounded-lg px-3 py-2 text-xs text-rose-600 hover:bg-rose-50">Xóa bộ lọc</button>}</div>
    </section>
    <CatalogFeedback loading={state.loading} error={state.error} onRetry={state.refresh}/>
    {!state.loading&&!state.error&&<section className="overflow-hidden rounded-2xl border border-slate-200/80 bg-white shadow-sm">
      <div className="flex items-center justify-between gap-3 border-b border-slate-100 px-5 py-4"><h2 className="text-sm font-semibold">Danh sách danh mục</h2><span className="text-xs text-slate-400">{ordered.length.toLocaleString('vi-VN')} danh mục</span></div>
      <div className="overflow-x-auto"><table className="w-full text-left text-xs"><thead className="bg-slate-50/70 text-[11px] text-slate-500"><tr>{['Danh mục / Phân cấp','Sản phẩm','Trạng thái','Thao tác'].map(t=><th className="whitespace-nowrap px-5 py-3.5 font-semibold" key={t}>{t}</th>)}</tr></thead><tbody className="divide-y divide-slate-100">{ordered.map(row => {
        const profilePath = '/admin/categories?id=' + encodeURIComponent(row.categoryId);
        return <tr key={row.categoryId} className="transition-colors hover:bg-emerald-50/30">
        <td className="px-5 py-4"><div className="flex min-w-52 items-center gap-3"><span aria-hidden="true" className={`grid size-10 shrink-0 place-items-center rounded-xl ${row.parentCategoryId?'bg-slate-100 text-slate-500':'bg-emerald-50 text-emerald-700'}`}><svg className="size-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinejoin="round"><path d="M3 7V5h7l2 2h9v13H3V7Z"/></svg></span><div><p className="font-semibold text-slate-900">{row.categoryName}</p><p className="mt-1 text-[11px] text-slate-400">{row.parentCategoryId?path(row):'Danh mục gốc'}</p></div></div></td>
        <td className="px-5 py-4"><span className="inline-flex min-w-10 justify-center rounded-lg bg-slate-100 px-2.5 py-1 font-semibold tabular-nums text-slate-700">{row.productCount.toLocaleString('vi-VN')}</span></td>
        <td className="px-5 py-4"><CatalogStatusBadge status={row.status} label={row.status==='ACTIVE'?'Hoạt động':'Ngừng hoạt động'}/></td>
        <td className="px-5 py-4"><div className="flex gap-2">
          {can('CATEGORY.VIEW') && <AdminRowAction action="view" label={'Xem '+row.categoryName} to={profilePath + '&view=1'} />}
          {can('CATEGORY.UPDATE') && <AdminRowAction action="edit" label={'Sửa '+row.categoryName} to={profilePath} />}
          {can('CATEGORY.DELETE') && <AdminRowAction action="delete" label={'Xóa '+row.categoryName} onClick={() => { setError(''); setRemove(row); }} />}
        </div></td>
      </tr>;
      })}</tbody></table></div>{!ordered.length&&<div className="space-y-2 p-12 text-center"><p className="text-sm font-semibold text-slate-700">No Data</p><p className="text-xs text-slate-400">Không có danh mục phù hợp với bộ lọc.</p></div>}
    </section>}
    {remove&&<AdminCatalogDialog title="Xóa danh mục" onClose={()=>setRemove(null)} busy={busy}><p>Bạn muốn xóa danh mục “{remove.categoryName}”?</p>{error&&<p role="alert" className="mt-3 text-red-700">{error}</p>}<div className="mt-6 flex justify-end gap-3"><button disabled={busy} className={catalogButton} onClick={()=>setRemove(null)}>Giữ lại</button><button disabled={busy} className="rounded-xl bg-red-700 px-4 py-2 text-white disabled:opacity-50" onClick={()=>void confirmDelete()}>{busy?'Đang xóa…':'Xác nhận xóa'}</button></div></AdminCatalogDialog>}
  </main>;
}
