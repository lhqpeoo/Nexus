import { AdminWorkspaceHeader } from '../../../components/shared/AdminWorkspaceHeader';
import { ProductImagePicker } from './ProductImagePicker';
import { useCreateSellerProduct } from '../hooks/use-create-seller-product';
import type { CreatedSellerProduct } from '../types/seller-product-types';
import { SellerProductFields } from './SellerProductFields';
export interface CreateProductPageProps { onCreated: (product: CreatedSellerProduct) => void }
export function CreateProductPage({ onCreated }: CreateProductPageProps) {
  const state = useCreateSellerProduct(onCreated);
  const unavailable = state.loading || !!state.loadError || !state.categories.length || !state.options?.warehouses.length;
  const cannotSave = state.pending || unavailable || state.imagePicker.uploading || state.imagePicker.hasFailedImages;
  return <div className="mx-auto max-w-6xl space-y-6 text-slate-800">
    <AdminWorkspaceHeader section="Sản phẩm" title="Đăng sản phẩm mới" description="Thiết lập thông tin, hình ảnh, giá bán và tồn kho ban đầu.">
      <a href="/seller/products" className="rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-xs font-semibold text-slate-700 hover:bg-slate-50">← Quay lại danh sách</a>
    </AdminWorkspaceHeader>
    {state.loading && <p role="status" className="rounded-lg bg-white p-5 text-sm">Đang tải danh mục và kho hàng…</p>}
    {state.loadError && <div role="alert" className="rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-700">{state.loadError} <button type="button" onClick={state.retry} className="ml-2 font-bold underline">Thử lại</button></div>}
    {!state.loading && !state.loadError && unavailable && <p role="alert" className="rounded-lg bg-amber-50 p-4 text-sm text-amber-800">Chưa có danh mục hoặc kho hàng hoạt động. Vui lòng liên hệ quản trị viên để bổ sung trước khi đăng sản phẩm.</p>}
    <form noValidate onSubmit={e => { e.preventDefault(); void state.submit('ACTIVE'); }}>
      <fieldset disabled={state.pending || unavailable} className="grid min-w-0 gap-6 disabled:opacity-70 lg:grid-cols-[minmax(0,1fr)_280px]">
        <SellerProductFields {...state} />
        <aside className="space-y-5">
          <ProductImagePicker imagePicker={state.imagePicker} />
          <section className="rounded-xl border border-emerald-200 bg-emerald-50 p-5 text-sm leading-6 text-emerald-900"><h2 className="font-bold">Trước khi đăng bán</h2><p className="mt-2">Kiểm tra thông tin, giá và tồn kho. Sản phẩm đăng bán sẽ hiển thị cho người mua.</p><p className="mt-2">Lưu nháp để giữ sản phẩm trong danh sách quản lý khi chưa sẵn sàng bán.</p></section>
        </aside>
      </fieldset>
      {state.error && <div role="alert" className="mt-5 rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-700">{state.error}</div>}
      <div className="mt-6 flex flex-wrap items-center justify-end gap-3 rounded-xl border border-emerald-900/10 bg-white p-4">
        {state.pending ? <span role="status" className="mr-auto text-sm text-emerald-700">Đang lưu sản phẩm…</span> : <a href="#/seller/products" className="mr-auto px-2 py-2 text-sm text-slate-500 hover:text-slate-800">Hủy</a>}
        <button type="button" disabled={cannotSave} onClick={() => void state.submit('DRAFT')} className="rounded-lg border border-slate-200 px-5 py-2.5 text-sm font-semibold hover:bg-slate-50 disabled:opacity-50">Lưu nháp</button>
        <button type="submit" disabled={cannotSave} className="rounded-lg bg-emerald-700 px-5 py-2.5 text-sm font-semibold text-white hover:bg-emerald-800 disabled:opacity-50">{state.pending ? 'Đang lưu…' : state.imagePicker.uploading ? 'Đang tải ảnh…' : 'Đăng bán sản phẩm'}</button>
      </div>
    </form>
  </div>;
}
