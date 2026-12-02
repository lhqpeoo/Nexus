import { toast } from 'sonner';
import { Icon } from '../../../components/common/primitives';
import { Link,navigateToPath } from '../../../components/ui/RouterShim';
import { useAdminCatalog,useCatalogPermissions } from '../hooks/use-admin-catalog';
import { adminCatalogService } from '../services/admin-catalog-service';
import { AdminCategoryForm } from './AdminCategoryForm';
import { CatalogFeedback } from './AdminCatalogDialog';
import { CatalogStatusBadge } from './AdminCatalogPresentation';

export function AdminCategoryProfilePage({categoryId,viewOnly=false}:{categoryId?:string;viewOnly?:boolean}){
  const can=useCatalogPermissions(),editable=!viewOnly&&can(categoryId?'CATEGORY.UPDATE':'CATEGORY.CREATE');
  const state=useAdminCatalog(signal=>categoryId
    ? editable||can('CATEGORY.VIEW')?adminCatalogService.category(categoryId,signal,editable):Promise.reject(Error('Bạn không có quyền xem danh mục này.'))
    : editable?Promise.resolve(null):Promise.reject(Error('Bạn không có quyền tạo danh mục.')),[categoryId,editable]);
  const rows=useAdminCatalog(signal=>editable?adminCatalogService.categories(signal):Promise.resolve([]),[editable]);
  const back=()=>navigateToPath('/admin/categories');
  const category=state.data;
  const viewing = Boolean(categoryId && !editable);
  return <div className={`space-y-6 text-slate-800 ${viewing ? 'mx-auto max-w-5xl' : ''}`}>
    <header className="flex flex-wrap items-center justify-between gap-4"><div>
      <nav aria-label="Đường dẫn" className="text-xs text-slate-500">Danh mục &amp; Sản phẩm / <Link to="/admin/categories" className="font-medium text-emerald-700 hover:underline">Danh mục</Link> / {categoryId?'Hồ sơ danh mục':'Tạo danh mục'}</nav>
      <h1 className="mt-2 text-2xl font-semibold tracking-tight text-slate-900">{categoryId?'Hồ sơ danh mục':'Tạo danh mục'}</h1>
    </div><Link to="/admin/categories" className="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-sm font-medium text-slate-700 shadow-sm transition-colors hover:border-emerald-200 hover:bg-emerald-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-700">
      <span className="rotate-180"><Icon name="arrow" size={15} /></span>Quay lại danh sách
    </Link></header>
    <CatalogFeedback loading={state.loading||rows.loading} error={state.error||rows.error} onRetry={()=>{state.refresh();rows.refresh();}}/>
    {!state.loading&&!rows.loading&&!state.error&&!rows.error&&(!categoryId||category)&&<>
      {category&&editable&&<section className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-slate-200 bg-white p-6 shadow-sm"><div><h2 className="font-semibold text-slate-900">{category.categoryName}</h2><p className="mt-2 text-xs text-slate-500">{category.productCount.toLocaleString('vi-VN')} sản phẩm</p></div><CatalogStatusBadge status={category.status} label={category.status==='ACTIVE'?'Hoạt động':'Ngừng hoạt động'}/></section>}
      {editable?<AdminCategoryForm key={categoryId??'create'} category={category??null} rows={rows.data??[]} onClose={back} onSaved={()=>{toast.success(categoryId?'Đã lưu danh mục.':'Đã tạo danh mục thành công.');if(categoryId){state.refresh();rows.refresh();}else back();}}/>
        :category&&<section aria-labelledby="category-profile-name" className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
          <div className="flex flex-wrap items-center justify-between gap-4 border-b border-emerald-100 bg-linear-to-r from-emerald-50 to-white p-5 sm:p-7">
            <div className="flex min-w-0 items-center gap-4">
              <span className="grid size-12 shrink-0 place-items-center rounded-xl border border-emerald-100 bg-white text-emerald-700 shadow-sm">
                <Icon name="tag" size={23} />
              </span>
              <h2 id="category-profile-name" className="text-xl font-semibold tracking-tight wrap-anywhere text-slate-900 sm:text-2xl">{category.categoryName}</h2>
            </div>
            <CatalogStatusBadge status={category.status} label={category.status==='ACTIVE'?'Hoạt động':'Ngừng hoạt động'} />
          </div>
          <dl className="grid gap-6 p-5 sm:p-7 md:grid-cols-[minmax(0,1fr)_17rem] md:gap-8">
            <div className="min-w-0">
              <dt className="text-sm font-semibold text-slate-900">Mô tả</dt>
              <dd className={`mt-2 text-sm leading-6 whitespace-pre-wrap wrap-anywhere ${category.description ? 'text-slate-700' : 'text-slate-500'}`}>
                {category.description || 'Chưa có mô tả'}
              </dd>
            </div>
            <div className="overflow-hidden rounded-xl border border-slate-200 bg-slate-50/70">
              <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-3">
                <dt className="text-sm text-slate-600">Số sản phẩm</dt>
                <dd className="font-semibold text-emerald-800 tabular-nums">{category.productCount.toLocaleString('vi-VN')}</dd>
              </div>
              <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-200 px-4 py-3">
                <dt className="text-sm text-slate-600">Thứ tự hiển thị</dt>
                <dd className="font-semibold text-slate-900 tabular-nums">{category.sortOrder.toLocaleString('vi-VN')}</dd>
              </div>
            </div>
          </dl>
        </section>}
    </>}
  </div>;
}
