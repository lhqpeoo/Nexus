import { Pagination } from '../../components/ui/Pagination';
import { AdminRowAction } from '../../components/shared/AdminRowAction';
import { useState } from 'react';
import { navigateToPath } from '../../components/ui/RouterShim';
import { adminCatalogService,catalogError } from '../../features/catalog/services/admin-catalog-service';
import { useAdminCatalog,useCatalogPermissions,useCatalogSearch } from '../../features/catalog/hooks/use-admin-catalog';
import type { AdminProduct,ProductFilters } from '../../features/catalog/types/admin-catalog-types';
import { adminProductStatus,adminListingType } from '../../features/catalog/components/AdminProductDetail';
import { AdminCatalogDialog,CatalogFeedback,catalogButton } from '../../features/catalog/components/AdminCatalogDialog';
import { CatalogSearchIcon,CatalogStatusBadge,catalogTab,catalogTabActive,catalogTabIdle,catalogFilterSelect } from '../../features/catalog/components/AdminCatalogPresentation';
import { formatCurrency } from '../../utils/currency';
export function AdminProductsPage(){
  const can=useCatalogPermissions(),[filters,setFilters]=useState<ProductFilters>({q:'',status:'ALL',categoryId:'',listingType:'',sort:'newest',page:1}),query=useCatalogSearch(filters.q);
  const state=useAdminCatalog(signal=>can('PRODUCT.LIST')?adminCatalogService.products({...filters,q:query},signal):Promise.reject(Error('Bạn không có quyền xem sản phẩm.')),[query,filters.status,filters.categoryId,filters.listingType,filters.sort,filters.page]);
  const categories=useAdminCatalog(signal=>adminCatalogService.productCategories(signal),[]);
  const [remove,setRemove]=useState<AdminProduct|null>(null);
  const [busy,setBusy]=useState(false),[error,setError]=useState(''),[message,setMessage]=useState('');
  const filter=(key:keyof ProductFilters,value:string)=>setFilters(f=>({...f,[key]:value,page:1}));
  async function confirmDelete(){if(!remove||busy)return;setBusy(true);setError('');try{await adminCatalogService.remove('products',remove.productId);setRemove(null);setMessage('Đã xóa sản phẩm.');setFilters(f=>({...f,page:1}));state.refresh();}catch(e){setError(catalogError(e));}finally{setBusy(false);}}
  return <main className="space-y-6 text-slate-800">
    <header className="flex flex-wrap items-center justify-between gap-4"><div><p className="text-xs text-slate-400">Danh mục &amp; Sản phẩm / <span className="text-emerald-700">Sản phẩm</span></p><h1 className="mt-2 text-2xl font-semibold tracking-tight text-slate-900">Quản lý sản phẩm</h1><p className="mt-2 text-xs text-slate-500">Tra cứu sản phẩm, danh mục và thông tin người bán trên sàn.</p></div>{can('PRODUCT.CREATE')&&<button disabled={categories.loading||Boolean(categories.error)} onClick={()=>navigateToPath('/admin/products/create')} className="inline-flex min-h-10 items-center gap-2 rounded-xl bg-emerald-700 px-4 py-2 text-xs font-semibold text-white shadow-sm transition-colors hover:bg-emerald-800 disabled:opacity-50"><span aria-hidden="true" className="text-lg leading-none">+</span>Tạo sản phẩm</button>}</header>
    {message&&<p role="status" className="rounded-xl bg-emerald-50 p-4 text-emerald-800">{message}</p>}{error&&!remove&&<p role="alert" className="text-red-700">{error}</p>}
    <section aria-label="Bộ lọc sản phẩm" className="rounded-2xl border border-slate-200/80 bg-white shadow-sm">
      <div className="relative border-b border-slate-100"><CatalogSearchIcon/><input aria-label="Tìm sản phẩm" placeholder="Tìm theo tên sản phẩm, SKU hoặc người bán…" value={filters.q} onChange={e=>filter('q',e.target.value)} className="min-h-14 w-full rounded-t-2xl bg-slate-50/40 py-4 pl-11 pr-4 text-xs placeholder-slate-400 transition-colors focus:bg-emerald-50/40 focus:outline-none focus:shadow-[inset_0_-2px_0_0_#059669]"/></div>
      <div className="grid gap-3 border-b border-slate-100 p-3 sm:grid-cols-3">
        <select aria-label="Danh mục" value={filters.categoryId} onChange={e=>filter('categoryId',e.target.value)} className={catalogFilterSelect}><option value="">Tất cả danh mục</option>{categories.data?.map(c=><option key={c.categoryId} value={c.categoryId}>{c.categoryName}</option>)}</select>
        <select aria-label="Hình thức bán" value={filters.listingType} onChange={e=>filter('listingType',e.target.value)} className={catalogFilterSelect}><option value="">Tất cả hình thức</option>{Object.entries(adminListingType).filter(([key])=>key!=='BOTH').map(([key,label])=><option key={key} value={key}>{label}</option>)}</select>
        <select aria-label="Sắp xếp" value={filters.sort} onChange={e=>filter('sort',e.target.value)} className={catalogFilterSelect}><option value="newest">Mới nhất</option><option value="name">Tên A–Z</option><option value="price_asc">Giá tăng dần</option><option value="price_desc">Giá giảm dần</option></select>
      </div>
      <div className="flex flex-wrap items-center justify-between gap-2 px-4"><div role="group" aria-label="Trạng thái sản phẩm" className="flex flex-wrap gap-1 sm:gap-3">{[['ALL','Tất cả'],...Object.entries(adminProductStatus).filter(([key])=>key!=='OUT_OF_STOCK')].map(([value,label])=><button type="button" key={value} aria-pressed={filters.status===value} onClick={()=>filter('status',value)} className={`${catalogTab} ${filters.status===value?catalogTabActive:catalogTabIdle}`}>{label}</button>)}</div>{(filters.q||filters.status!=='ALL'||filters.categoryId||filters.listingType||filters.sort!=='newest')&&<button onClick={()=>setFilters({q:'',status:'ALL',categoryId:'',listingType:'',sort:'newest',page:1})} className="rounded-lg px-3 py-2 text-xs text-rose-600 hover:bg-rose-50">Xóa bộ lọc</button>}</div>
    </section>
    <CatalogFeedback loading={state.loading} error={state.error||categories.error} onRetry={()=>{state.refresh();categories.refresh();}}/>
    {!state.loading&&!state.error&&state.data&&<section className="overflow-hidden rounded-2xl border border-slate-200/80 bg-white shadow-sm">
      <div className="flex items-center justify-between gap-3 border-b border-slate-100 px-5 py-4"><h2 className="text-sm font-semibold">Danh sách sản phẩm</h2><span className="text-xs text-slate-400">{state.data.totalItems.toLocaleString('vi-VN')} kết quả</span></div>
      <div className="overflow-x-auto"><table className="w-full text-left text-xs"><thead className="bg-slate-50/70 text-[11px] text-slate-500"><tr>{['Sản phẩm','Danh mục / Người bán','Giá cơ bản','Hình thức / Trạng thái','Thao tác'].map(t=><th key={t} className="whitespace-nowrap px-5 py-3.5 font-semibold">{t}</th>)}</tr></thead><tbody className="divide-y divide-slate-100">{state.data.items.map(row => {
        const profilePath = '/admin/products?id=' + encodeURIComponent(row.productId);
        return <tr key={row.productId} className="transition-colors hover:bg-emerald-50/30">
        <td className="px-5 py-4"><div className="flex min-w-56 items-center gap-3"><div className="grid size-14 shrink-0 place-items-center overflow-hidden rounded-xl border border-slate-100 bg-slate-50">{row.imageUrl?<img src={row.imageUrl} alt="" loading="lazy" className="size-full object-contain"/>:<svg aria-hidden="true" className="size-6 text-slate-300" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5"><path d="m12 3 9 5v9l-9 5-9-5V8l9-5Zm0 10v9M3 8l9 5 9-5M7 5.8l9 5"/></svg>}</div><div><p className="max-w-72 font-semibold text-slate-900">{row.productName}</p><p className="mt-1 text-[11px] text-slate-400">{new Date(row.createdAt).toLocaleDateString('vi-VN')}</p></div></div></td>
        <td className="px-5 py-4"><p className="font-medium text-slate-700">{row.categoryName}</p><p className="mt-1 text-[11px] text-slate-400">{row.sellerName}</p></td>
        <td className="whitespace-nowrap px-5 py-4 font-semibold tabular-nums text-slate-900">{formatCurrency(row.basePrice)}</td>
        <td className="px-5 py-4"><p className="mb-2 text-[11px] text-slate-500">{adminListingType[row.listingType]??row.listingType}</p><CatalogStatusBadge status={row.status} label={adminProductStatus[row.status]??row.status}/></td>
        <td className="px-5 py-4"><div className="flex gap-2">
          {can('PRODUCT.VIEW') && <AdminRowAction action="view" label={'Xem '+row.productName} to={profilePath + '&view=1'} />}
          {can('PRODUCT.UPDATE') && <AdminRowAction action="edit" label={'Sửa '+row.productName} to={profilePath} />}
          {can('PRODUCT.DELETE') && <AdminRowAction action="delete" label={'Xóa '+row.productName} onClick={() => { setError(''); setRemove(row); }} />}
        </div></td>
      </tr>;
      })}</tbody></table>{!state.data.items.length&&<div className="space-y-2 p-12 text-center"><p className="text-sm font-semibold text-slate-700">No Data</p><p className="text-xs text-slate-400">Không có sản phẩm phù hợp với bộ lọc.</p></div>}</div>
      <footer className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 p-4 text-sm">
        <span>{state.data.totalItems} sản phẩm</span>
        <Pagination page={filters.page} totalPages={state.data.totalPages} onPageChange={page => setFilters(current => ({ ...current, page }))} />
      </footer>
    </section>}
    {remove&&<AdminCatalogDialog title="Xóa sản phẩm" onClose={()=>setRemove(null)} busy={busy}><p>Bạn muốn xóa sản phẩm “{remove.productName}”?</p>{error&&<p role="alert" className="mt-3 text-red-700">{error}</p>}<div className="mt-6 flex justify-end gap-3"><button disabled={busy} className={catalogButton} onClick={()=>setRemove(null)}>Giữ lại</button><button disabled={busy} className="rounded-xl bg-red-700 px-4 py-2 text-white disabled:opacity-50" onClick={()=>void confirmDelete()}>{busy?'Đang xóa…':'Xác nhận xóa'}</button></div></AdminCatalogDialog>}
  </main>;
}
