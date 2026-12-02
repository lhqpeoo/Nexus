import { AdminWorkspaceHeader } from '../../../components/shared/AdminWorkspaceHeader';
import type { ReactNode } from 'react';
import type { CategoryResponse } from '../types/catalog-types';
import { useEditSellerProduct } from '../hooks/use-edit-seller-product';
import { SellerEditImageSection } from './SellerEditImageSection';

export interface SellerEditProductPageProps {
  productId: string;
  onSuccess?: () => void;
}

function renderCategoryOptions(categories: CategoryResponse[], prefix = ''): ReactNode[] {
  return categories.flatMap(cat => [
    <option key={cat.categoryId} value={cat.categoryId}>{prefix}{cat.categoryName}</option>,
    ...renderCategoryOptions(cat.children ?? [], `${prefix}— `),
  ]);
}

const inputClass = 'w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-xs text-slate-800 outline-none focus:border-emerald-600 focus:ring-1 focus:ring-emerald-600 disabled:bg-slate-50';

export function SellerEditProductPage({ productId, onSuccess }: SellerEditProductPageProps) {
  const { product, categories, form, images, loading, saving, error, errors, change, addImageFiles, removeImage, save } =
    useEditSellerProduct(productId, () => {
      if (onSuccess) onSuccess();
      else window.location.hash = `#/seller/products/${productId}`;
    });

  const handleCancel = () => {
    window.location.hash = `#/seller/products/${productId}`;
  };

  if (loading) {
    return (
      <div className="mx-auto max-w-4xl p-6 text-center text-xs text-slate-500" role="status">
        <div className="inline-block h-6 w-6 animate-spin rounded-full border-2 border-emerald-600 border-t-transparent mb-2" />
        <p>Đang tải thông tin sản phẩm cần sửa…</p>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-4xl space-y-6 p-4 sm:p-6">
      <nav className="flex items-center gap-2 text-xs text-slate-500">
        <a href="#/seller/products" className="hover:text-emerald-700">Sản phẩm</a>
        <span>/</span>
        <a href={`#/seller/products/${productId}`} className="hover:text-emerald-700 truncate max-w-[180px]">{product?.productName}</a>
        <span>/</span>
        <span className="text-slate-800 font-semibold">Chỉnh sửa</span>
      </nav>

      <AdminWorkspaceHeader section="Sản phẩm" title="Chỉnh sửa sản phẩm" description="Cập nhật thông tin, giá bán và hình ảnh của sản phẩm." />

      {error && (
        <div role="alert" className="rounded-xl border border-rose-200 bg-rose-50 p-4 text-xs text-rose-700">
          {error}
        </div>
      )}

      <form noValidate onSubmit={async e => { e.preventDefault(); await save(); }} className="space-y-6">
        <section className="space-y-4 rounded-2xl border border-slate-200/80 bg-white p-5 sm:p-6 shadow-xs">
          <h2 className="text-sm font-bold text-slate-800">Thông tin cơ bản</h2>

          <div className="space-y-1.5">
            <label htmlFor="edit-productName" className="block text-xs font-semibold text-slate-700">Tên sản phẩm *</label>
            <input
              id="edit-productName"
              value={form.productName}
              maxLength={255}
              onChange={e => change('productName', e.target.value)}
              className={inputClass}
              placeholder="Nhập tên sản phẩm rõ ràng"
            />
            {errors.productName && <p className="text-[11px] text-rose-600">{errors.productName}</p>}
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <label htmlFor="edit-categoryId" className="block text-xs font-semibold text-slate-700">Danh mục *</label>
              <select id="edit-categoryId" value={form.categoryId} onChange={e => change('categoryId', e.target.value)} className={inputClass}>
                <option value="">Chọn danh mục</option>
                {renderCategoryOptions(categories)}
              </select>
              {errors.categoryId && <p className="text-[11px] text-rose-600">{errors.categoryId}</p>}
            </div>

            <div className="space-y-1.5">
              <label htmlFor="edit-conditionType" className="block text-xs font-semibold text-slate-700">Tình trạng *</label>
              <select id="edit-conditionType" value={form.conditionType} onChange={e => change('conditionType', e.target.value)} className={inputClass}>
                <option value="NEW">Mới 100%</option>
                <option value="LIKE_NEW">Như mới (99%)</option>
                <option value="USED">Đã qua sử dụng</option>
                <option value="REFURBISHED">Đã tân trang</option>
              </select>
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <label htmlFor="edit-brand" className="block text-xs font-semibold text-slate-700">Thương hiệu</label>
              <input id="edit-brand" value={form.brand} maxLength={120} onChange={e => change('brand', e.target.value)} className={inputClass} placeholder="VD: Apple, Nike…" />
            </div>

            <div className="space-y-1.5">
              <label htmlFor="edit-status" className="block text-xs font-semibold text-slate-700">Trạng thái bán *</label>
              <select id="edit-status" value={form.status} onChange={e => change('status', e.target.value)} className={inputClass}>
                <option value="ACTIVE">Đang bán (Hiển thị cho người mua)</option>
                <option value="DRAFT">Bản nháp (Chưa bán)</option>
                <option value="INACTIVE">Ngừng bán / Đã ẩn</option>
              </select>
            </div>
          </div>

          <div className="space-y-1.5">
            <label htmlFor="edit-description" className="block text-xs font-semibold text-slate-700">Mô tả chi tiết *</label>
            <textarea id="edit-description" rows={5} maxLength={5000} value={form.description} onChange={e => change('description', e.target.value)} className={inputClass} placeholder="Chi tiết đặc điểm, chất lượng và xuất xứ của sản phẩm…" />
            {errors.description && <p className="text-[11px] text-rose-600">{errors.description}</p>}
          </div>
        </section>

        <section className="space-y-4 rounded-2xl border border-slate-200/80 bg-white p-5 sm:p-6 shadow-xs">
          <h2 className="text-sm font-bold text-slate-800">Giá bán & Vận chuyển</h2>
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <label htmlFor="edit-basePrice" className="block text-xs font-semibold text-slate-700">Giá niêm yết (VND) *</label>
              <input id="edit-basePrice" inputMode="numeric" value={form.basePrice} onChange={e => change('basePrice', e.target.value)} className={inputClass} placeholder="Ví dụ: 500000" />
              {errors.basePrice && <p className="text-[11px] text-rose-600">{errors.basePrice}</p>}
            </div>

            <div className="space-y-1.5">
              <label htmlFor="edit-weightGrams" className="block text-xs font-semibold text-slate-700">Khối lượng đóng gói (gram)</label>
              <input id="edit-weightGrams" inputMode="numeric" value={form.weightGrams} onChange={e => change('weightGrams', e.target.value)} className={inputClass} placeholder="Ví dụ: 500" />
            </div>
          </div>
        </section>

        <SellerEditImageSection images={images} onAddFiles={addImageFiles} onRemove={removeImage} disabled={saving} />

        <div className="flex items-center justify-end gap-3 rounded-2xl border border-slate-200/80 bg-white p-4 shadow-xs">
          <button type="button" disabled={saving} onClick={handleCancel} className="rounded-xl border border-slate-200 bg-white px-5 py-2.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer disabled:opacity-50">
            Hủy
          </button>
          <button type="submit" disabled={saving} className="rounded-xl bg-emerald-700 px-6 py-2.5 text-xs font-semibold text-white hover:bg-emerald-800 cursor-pointer disabled:opacity-50 shadow-xs">
            {saving ? 'Đang lưu…' : 'Lưu thay đổi'}
          </button>
        </div>
      </form>
    </div>
  );
}
