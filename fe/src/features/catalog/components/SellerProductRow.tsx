import { AdminRowAction } from '../../../components/shared/AdminRowAction';
import { formatCurrency } from '../../../utils/currency';
import type { SellerProduct } from '../types/seller-product-types';

export interface SellerProductRowProps {
  product: SellerProduct;
  toggling: boolean;
  onToggleStatus: (product: SellerProduct) => void;
  onRequestDelete: (product: SellerProduct) => void;
}

const statusMap: Record<string, { label: string; badgeClass: string }> = {
  ACTIVE: {
    label: 'Đang bán',
    badgeClass: 'bg-emerald-50 text-emerald-700 border-emerald-200/60 ring-emerald-600/20',
  },
  DRAFT: {
    label: 'Bản nháp',
    badgeClass: 'bg-amber-50 text-amber-700 border-amber-200/60 ring-amber-600/20',
  },
  INACTIVE: {
    label: 'Đã ẩn',
    badgeClass: 'bg-slate-100 text-slate-600 border-slate-200 ring-slate-400/20',
  },
};

export function SellerProductRow({
  product,
  toggling,
  onToggleStatus,
  onRequestDelete,
}: SellerProductRowProps) {
  const currentStatus = statusMap[product.status] || {
    label: product.status,
    badgeClass: 'bg-slate-100 text-slate-600 border-slate-200 ring-slate-400/20',
  };

  const isHidden = product.status === 'INACTIVE';

  return (
    <tr className="group hover:bg-emerald-50/30 transition-colors">
      <td className="p-4">
        <div className="flex items-center gap-3">
          <div className="flex h-13 w-13 shrink-0 items-center justify-center overflow-hidden rounded-lg bg-slate-100 border border-slate-200/60 text-[10px] text-slate-400">
            {product.imageUrl ? (
              <img
                src={product.imageUrl}
                alt={product.productName}
                className="h-full w-full object-cover group-hover:scale-105 transition-transform duration-200"
                onError={e => {
                  e.currentTarget.style.display = 'none';
                }}
              />
            ) : (
              <span>Chưa có ảnh</span>
            )}
          </div>
          <div className="min-w-0 max-w-[260px] sm:max-w-xs">
            <a
              href={`#/seller/products/${product.productId}`}
              className="block truncate font-semibold text-slate-900 hover:text-emerald-700 transition-colors"
              title={product.productName}
            >
              {product.productName}
            </a>
            <p className="mt-0.5 text-xs text-slate-500 truncate">
              #{product.productId.slice(0, 8)} · {product.categoryName}
            </p>
          </div>
        </div>
      </td>

      <td className="whitespace-nowrap p-4 font-semibold text-slate-800">
        {formatCurrency(product.basePrice)}
      </td>

      <td className="p-4 whitespace-nowrap">
        <div className="flex items-center gap-1.5">
          <span
            className={`h-2 w-2 rounded-full ${
              product.quantity > 5
                ? 'bg-emerald-500'
                : product.quantity > 0
                ? 'bg-amber-500'
                : 'bg-rose-500'
            }`}
          />
          <span className="text-xs font-medium text-slate-700">
            {product.quantity.toLocaleString('vi-VN')}
          </span>
        </div>
      </td>

      <td className="p-4 whitespace-nowrap">
        <span
          className={`inline-flex items-center rounded-md border px-2.5 py-0.5 text-xs font-semibold ring-1 ring-inset ${currentStatus.badgeClass}`}
        >
          {currentStatus.label}
        </span>
      </td>

      <td className="p-4 text-left whitespace-nowrap">
        <div className="flex items-center gap-1.5">
          <AdminRowAction action="view" label="Xem chi tiết" to={"/seller/products/" + product.productId} />
          <AdminRowAction action="edit" label="Chỉnh sửa sản phẩm" to={"/seller/products/" + product.productId + "/edit"} />
          <button
            type="button"
            disabled={toggling}
            onClick={() => onToggleStatus(product)}
            className={`rounded-lg border px-2.5 py-1.5 text-xs font-medium transition-all cursor-pointer disabled:opacity-50 ${
              isHidden
                ? 'border-emerald-300 bg-emerald-50 text-emerald-700 hover:bg-emerald-100'
                : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-100 hover:text-slate-800'
            }`}
            title={isHidden ? 'Mở bán lại sản phẩm' : 'Ẩn sản phẩm khỏi sàn'}
          >
            {isHidden ? 'Mở bán' : 'Ẩn'}
          </button>
          <AdminRowAction action="delete" label="Xóa sản phẩm" onClick={() => onRequestDelete(product)} />
        </div>
      </td>
    </tr>
  );
}
