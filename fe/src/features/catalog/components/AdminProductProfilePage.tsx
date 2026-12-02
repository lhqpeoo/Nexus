import { useState } from 'react';
import { Icon } from '../../../components/common/primitives';
import { Link, navigateToPath } from '../../../components/ui/RouterShim';
import { useAdminCatalog, useCatalogPermissions } from '../hooks/use-admin-catalog';
import { adminCatalogService } from '../services/admin-catalog-service';
import { AdminProductForm } from './AdminProductForm';
import { AdminProductDetail, adminProductStatus } from './AdminProductDetail';
import { CatalogFeedback } from './AdminCatalogDialog';
import { CatalogStatusBadge } from './AdminCatalogPresentation';

export function AdminProductProfilePage({ productId, viewOnly = false }: { productId: string; viewOnly?: boolean }) {
  const can = useCatalogPermissions();
  const editable = !viewOnly && can('PRODUCT.UPDATE');
  const state = useAdminCatalog(signal => editable || can('PRODUCT.VIEW')
    ? adminCatalogService.product(productId, signal, editable)
    : Promise.reject(Error('Bạn không có quyền xem sản phẩm này.')), [productId, editable]);
  const categories = useAdminCatalog(signal => editable ? adminCatalogService.productCategories(signal) : Promise.resolve([]), [editable]);
  const [message, setMessage] = useState('');
  const product = state.data;
  const back = () => navigateToPath('/admin/products');
  return <div className={`space-y-6 text-slate-800 ${editable ? '' : 'mx-auto max-w-5xl'}`}>
    <header className="flex flex-wrap items-center justify-between gap-4">
      <div><nav aria-label="Đường dẫn" className="text-xs text-slate-500">Danh mục &amp; Sản phẩm / <Link to="/admin/products" className="font-medium text-emerald-700 hover:underline">Sản phẩm</Link> / Hồ sơ sản phẩm</nav><h1 className="mt-2 text-2xl font-semibold tracking-tight text-slate-900">Hồ sơ sản phẩm</h1></div>
      <Link to="/admin/products" aria-label="Quay lại danh sách sản phẩm" className="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-sm font-medium text-slate-700 shadow-sm transition-colors hover:border-emerald-200 hover:bg-emerald-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-700">
        <span className="rotate-180"><Icon name="arrow" size={15} /></span>Quay lại danh sách
      </Link>
    </header>
    {message && <p role="status" className="rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-800">{message}</p>}
    <CatalogFeedback loading={state.loading || (editable && categories.loading)} error={state.error || categories.error} onRetry={() => { state.refresh(); categories.refresh(); }} />
    {!state.loading && !state.error && product && <>
      {editable ? <>
        <section className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm"><div className="flex min-w-0 items-center gap-4">{product.images[0] && <img src={product.images[0].imageUrl} alt="" className="size-16 shrink-0 rounded-xl border border-slate-100 object-contain"/>}<div className="min-w-0"><h2 className="break-words font-semibold text-slate-900">{product.productName}</h2><p className="mt-1 text-xs text-slate-400">Ngày tạo: {new Date(product.createdAt).toLocaleDateString('vi-VN')}</p></div></div><CatalogStatusBadge status={product.status} label={adminProductStatus[product.status] ?? product.status}/></section>
        {!categories.loading && !categories.error && categories.data && <AdminProductForm inline product={product} categories={categories.data} onClose={back} onSaved={() => { setMessage('Đã lưu thông tin sản phẩm thành công.'); state.refresh(); }} />}
      </> : <AdminProductDetail inline product={product} onClose={back} />}
    </>}
  </div>;
}
