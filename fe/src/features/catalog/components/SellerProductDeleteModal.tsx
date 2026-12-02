import type { SellerProduct } from '../types/seller-product-types';

export interface SellerProductDeleteModalProps {
  product: SellerProduct | null;
  deleting: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}

export function SellerProductDeleteModal({
  product,
  deleting,
  onConfirm,
  onCancel,
}: SellerProductDeleteModalProps) {
  if (!product) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="delete-dialog-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 backdrop-blur-xs p-4"
    >
      <div className="w-full max-w-md rounded-2xl bg-white p-6 shadow-xl border border-slate-100 animate-in fade-in zoom-in-95 duration-150">
        <div className="flex items-center gap-3 text-rose-600">
          <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-rose-50 text-xl font-bold">
            ⚠
          </div>
          <div>
            <h3 id="delete-dialog-title" className="text-base font-bold text-slate-900">
              Xác nhận xóa sản phẩm
            </h3>
            <p className="text-xs text-slate-500">Thao tác này sẽ gỡ sản phẩm khỏi danh sách bán.</p>
          </div>
        </div>

        <div className="my-5 rounded-xl border border-slate-100 bg-slate-50 p-3.5 text-xs text-slate-600 space-y-1">
          <p className="font-semibold text-slate-800 line-clamp-1">{product.productName}</p>
          <p className="text-slate-500">Mã: #{product.productId} · Danh mục: {product.categoryName}</p>
        </div>

        <div className="flex items-center justify-end gap-3 pt-2">
          <button
            type="button"
            disabled={deleting}
            onClick={onCancel}
            className="rounded-lg border border-slate-200 px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-100 disabled:opacity-50 cursor-pointer"
          >
            Hủy bỏ
          </button>
          <button
            type="button"
            disabled={deleting}
            onClick={onConfirm}
            className="rounded-lg bg-rose-600 px-4 py-2 text-xs font-semibold text-white hover:bg-rose-700 disabled:opacity-50 cursor-pointer shadow-xs"
          >
            {deleting ? 'Đang xóa…' : 'Xóa sản phẩm'}
          </button>
        </div>
      </div>
    </div>
  );
}
