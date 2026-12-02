import { toast } from 'sonner';
import { Link,navigateToPath } from '../../../components/ui/RouterShim';
import { useAdminCatalog,useCatalogPermissions } from '../hooks/use-admin-catalog';
import { adminCatalogService } from '../services/admin-catalog-service';
import { AdminProductForm } from './AdminProductForm';
import { CatalogFeedback } from './AdminCatalogDialog';

export function AdminProductCreatePage(){
  const can=useCatalogPermissions();
  const categories=useAdminCatalog(signal=>can('PRODUCT.CREATE')?adminCatalogService.productCategories(signal):Promise.reject(Error('Bạn không có quyền tạo sản phẩm.')),[]);
  const back=()=>navigateToPath('/admin/products');
  return <main className="space-y-6 text-slate-800">
    <header className="flex flex-wrap items-center justify-between gap-4">
      <div><nav className="text-xs text-slate-400">Danh mục &amp; Sản phẩm / <Link to="/admin/products" className="text-emerald-700">Sản phẩm</Link> / Tạo sản phẩm</nav>
        <h1 className="mt-2 text-2xl font-semibold tracking-tight text-slate-900">Tạo sản phẩm</h1>
      </div>
      <Link to="/admin/products" className="rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-sm text-slate-600 shadow-sm hover:bg-emerald-50">← Quay lại danh sách</Link>
    </header>
    <CatalogFeedback loading={categories.loading} error={categories.error} onRetry={categories.refresh}/>
    {!categories.loading&&!categories.error&&categories.data&&<AdminProductForm inline product={null} categories={categories.data} onClose={back} onSaved={()=>{toast.success('Đã tạo sản phẩm thành công.');back();}}/>}
  </main>;
}
