import { useState } from 'react';
import { formatCurrency } from '../../../utils/currency';
import { useSellerProductDetail } from '../hooks/use-seller-product-detail';
import { SellerProductDetailGallery } from './SellerProductDetailGallery';
import { SellerProductDeleteModal } from './SellerProductDeleteModal';

export interface SellerProductDetailProps {
  productId: string;
  onBack?: () => void;
}

const conditionNames: Record<string, string> = {
  NEW: 'Mới 100%',
  LIKE_NEW: 'Như mới (99%)',
  USED: 'Đã qua sử dụng',
  REFURBISHED: 'Đã tân trang',
};

export function SellerProductDetail({ productId, onBack }: SellerProductDetailProps) {
  const { data, loading, error, actionPending, reload, toggleStatus, removeProduct } =
    useSellerProductDetail(productId);
  const [deleteModalOpen, setDeleteModalOpen] = useState(false);

  const handleBack = () => {
    if (onBack) onBack();
    else window.location.hash = '#/seller/products';
  };

  if (loading) {
    return (
      <div className="mx-auto max-w-5xl space-y-6 p-4 sm:p-6" role="status">
        <div className="h-6 w-36 rounded-md bg-slate-200 animate-pulse" />
        <div className="grid gap-6 md:grid-cols-2">
          <div className="aspect-square rounded-2xl bg-slate-200 animate-pulse" />
          <div className="space-y-4">
            <div className="h-8 w-3/4 rounded-md bg-slate-200 animate-pulse" />
            <div className="h-20 rounded-xl bg-slate-100 animate-pulse" />
            <div className="h-32 rounded-xl bg-slate-100 animate-pulse" />
          </div>
        </div>
      </div>
    );
  }

  if (error || !data) {
    return (
      <div className="mx-auto max-w-3xl p-6" role="alert">
        <div className="rounded-2xl border border-rose-200 bg-rose-50 p-6 text-center space-y-3">
          <p className="text-sm font-semibold text-rose-800">{error || 'Không tìm thấy sản phẩm.'}</p>
          <div className="flex justify-center gap-3">
            <button onClick={reload} className="rounded-lg bg-rose-600 px-4 py-2 text-xs font-semibold text-white hover:bg-rose-700 cursor-pointer">
              Thử lại
            </button>
            <button onClick={handleBack} className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer">
              Quay lại danh sách
            </button>
          </div>
        </div>
      </div>
    );
  }

  const isHidden = data.status === 'INACTIVE';

  return (
    <div className="mx-auto max-w-5xl space-y-6 p-4 sm:p-6">
      <nav className="flex items-center justify-between text-xs text-slate-500">
        <div className="flex items-center gap-2">
          <button type="button" onClick={handleBack} className="hover:text-emerald-700 cursor-pointer font-medium">
            ← Danh sách sản phẩm
          </button>
          <span>/</span>
          <span className="text-slate-700 font-semibold truncate max-w-[200px]">{data.productName}</span>
        </div>
        <span className="text-slate-400">Mã: #{data.productId}</span>
      </nav>

      <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-slate-200/80 bg-white p-4 shadow-xs">
        <div className="flex items-center gap-2.5">
          <span className={`inline-flex items-center rounded-md px-2.5 py-1 text-xs font-bold ${
            data.status === 'ACTIVE' ? 'bg-emerald-50 text-emerald-700 ring-1 ring-emerald-600/20' : 'bg-slate-100 text-slate-700 ring-1 ring-slate-300'
          }`}>
            {data.status === 'ACTIVE' ? 'Đang bán' : data.status === 'DRAFT' ? 'Bản nháp' : 'Đã ẩn'}
          </span>
          <span className="text-xs text-slate-500">Danh mục: <b>{data.categoryName}</b></span>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            disabled={actionPending}
            onClick={() => void toggleStatus(isHidden ? 'ACTIVE' : 'INACTIVE')}
            className="rounded-lg border border-slate-200 px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50 cursor-pointer"
          >
            {isHidden ? 'Mở bán lại' : 'Ẩn sản phẩm'}
          </button>
          <a
            href={`#/seller/products/${data.productId}/edit`}
            className="rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:border-emerald-600 hover:text-emerald-700 transition-colors"
          >
            Chỉnh sửa
          </a>
          <button
            type="button"
            onClick={() => setDeleteModalOpen(true)}
            className="rounded-lg border border-rose-200 bg-rose-50/50 px-3.5 py-2 text-xs font-semibold text-rose-600 hover:bg-rose-100 transition-colors cursor-pointer"
          >
            Xóa
          </button>
        </div>
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <SellerProductDetailGallery images={data.images} fallbackUrl={data.imageUrl} productName={data.productName} />

        <div className="space-y-5">
          <section className="rounded-2xl border border-slate-200/80 bg-white p-5 space-y-4 shadow-xs">
            <div>
              <p className="text-[11px] font-bold uppercase tracking-wider text-emerald-700">{data.brand || 'Thương hiệu tiêu chuẩn'}</p>
              <h1 className="mt-1 text-xl font-bold text-slate-900">{data.productName}</h1>
              <p className="mt-1 text-xs text-slate-500">Tình trạng: <b>{conditionNames[data.conditionType] || data.conditionType}</b></p>
            </div>

            <div className="rounded-xl bg-emerald-50/70 p-4 border border-emerald-100/60">
              <span className="text-[10px] font-bold uppercase tracking-wider text-emerald-800">Giá niêm yết</span>
              <p className="mt-0.5 text-2xl font-extrabold text-emerald-800">{formatCurrency(data.basePrice)}</p>
            </div>

            <div className="grid grid-cols-2 gap-3 pt-1 text-xs">
              <div className="rounded-xl border border-slate-100 bg-slate-50/60 p-3">
                <span className="text-slate-400">Số lượng có thể bán</span>
                <p className="mt-1 text-base font-bold text-slate-800">{data.quantity.toLocaleString('vi-VN')}</p>
              </div>
              <div className="rounded-xl border border-slate-100 bg-slate-50/60 p-3">
                <span className="text-slate-400">Mã SKU chính</span>
                <p className="mt-1 font-mono text-xs font-bold text-slate-800 truncate">{data.skuCode || `SKU-${data.productId.slice(0, 8)}`}</p>
              </div>
              <div className="rounded-xl border border-slate-100 bg-slate-50/60 p-3">
                <span className="text-slate-400">Kho hàng</span>
                <p className="mt-1 text-xs font-bold text-slate-800 truncate">{data.warehouseName || 'Kho trung tâm'}</p>
              </div>
              <div className="rounded-xl border border-slate-100 bg-slate-50/60 p-3">
                <span className="text-slate-400">Trọng lượng đóng gói</span>
                <p className="mt-1 text-xs font-bold text-slate-800">{data.weightGrams ? `${data.weightGrams.toLocaleString('vi-VN')} g` : 'Chưa nhập'}</p>
              </div>
            </div>
          </section>

          <section className="rounded-2xl border border-slate-200/80 bg-white p-5 space-y-2 shadow-xs">
            <h2 className="text-xs font-bold uppercase tracking-wider text-slate-700">Mô tả sản phẩm</h2>
            <div className="text-xs leading-relaxed text-slate-600 whitespace-pre-wrap">{data.description || 'Chưa có mô tả chi tiết cho sản phẩm này.'}</div>
          </section>
        </div>
      </div>

      <SellerProductDeleteModal
        product={deleteModalOpen ? data : null}
        deleting={actionPending}
        onConfirm={async () => {
          const ok = await removeProduct();
          if (ok) handleBack();
        }}
        onCancel={() => setDeleteModalOpen(false)}
      />
    </div>
  );
}
