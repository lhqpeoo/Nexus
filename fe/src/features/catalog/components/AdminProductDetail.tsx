import type { AdminProductDetail as Product } from '../types/admin-catalog-types';
import { Icon } from '../../../components/common/primitives';
import { formatCurrency } from '../../../utils/currency';
import { AdminCatalogDialog } from './AdminCatalogDialog';
import { CatalogStatusBadge } from './AdminCatalogPresentation';

export const adminProductStatus:Record<string,string>={DRAFT:'Bản nháp',ACTIVE:'Hoạt động',INACTIVE:'Ngừng hoạt động',OUT_OF_STOCK:'Hết hàng'};
export const adminListingType:Record<string,string>={FIXED_PRICE:'Bán trực tiếp',AUCTION:'Đấu giá',BOTH:'Cả hai'};
const conditionLabels: Record<string, string> = { NEW: 'Mới', LIKE_NEW: 'Như mới', USED: 'Đã qua sử dụng', REFURBISHED: 'Tân trang' };

export function AdminProductDetail({ product, onClose, inline = false }: { product: Product; onClose: () => void; inline?: boolean }) {
  const [primaryImage, ...gallery] = product.images;
  const imageUrl = primaryImage?.imageUrl || product.imageUrl;
  const details = [
    ['Người bán', product.sellerName],
    ['Danh mục', product.categoryName],
    ['Hình thức bán', adminListingType[product.listingType] ?? product.listingType],
    ['Tình trạng', conditionLabels[product.conditionType] ?? product.conditionType],
    ['Thương hiệu', product.brand || '—'],
    ['Khối lượng', product.weightGrams == null ? '—' : `${product.weightGrams.toLocaleString('vi-VN')} g`],
    ['Ngày tạo', new Date(product.createdAt).toLocaleString('vi-VN')],
  ];
  const content = (
    <div className="space-y-5">
      <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
        <div className="flex flex-wrap items-start justify-between gap-4 border-b border-emerald-100 bg-linear-to-r from-emerald-50 to-white p-5 sm:p-7">
          <div className="flex min-w-0 items-center gap-4">
            <div className="grid size-20 shrink-0 place-items-center overflow-hidden rounded-xl border border-emerald-100 bg-white text-emerald-700 shadow-sm sm:size-24">
              {imageUrl ? <img src={imageUrl} alt={primaryImage?.altText || product.productName} className="size-full object-contain p-1"/>
                : <Icon name="box" size={28} />}
            </div>
            <div className="min-w-0">
              <h2 className="text-xl font-semibold tracking-tight wrap-anywhere text-slate-900 sm:text-2xl">{product.productName}</h2>
              <p className="mt-2 text-xs text-slate-600">Giá cơ bản</p>
              <p className="text-lg font-semibold text-emerald-800 tabular-nums">{formatCurrency(product.basePrice)}</p>
            </div>
          </div>
          <CatalogStatusBadge status={product.status} label={adminProductStatus[product.status] ?? product.status} />
        </div>
        <div className="space-y-5 p-5 sm:p-7">
          <h3 className="text-sm font-semibold text-slate-900">Thông tin sản phẩm</h3>
          <dl className="grid gap-x-6 gap-y-4 rounded-xl border border-slate-200 bg-slate-50/60 p-4 text-sm sm:grid-cols-2 md:grid-cols-3">
            {details.map(([label, value]) => <div key={label} className="min-w-0">
              <dt className="text-xs text-slate-600">{label}</dt>
              <dd className="mt-1 font-medium wrap-anywhere text-slate-900">{value || '—'}</dd>
            </div>)}
          </dl>
          <div>
            <h3 className="text-sm font-semibold text-slate-900">Mô tả</h3>
            <p className={`mt-2 text-sm leading-6 whitespace-pre-wrap wrap-anywhere ${product.description ? 'text-slate-700' : 'text-slate-500'}`}>{product.description || 'Chưa có mô tả'}</p>
          </div>
          {gallery.length > 0 && <div>
            <h3 className="mb-3 text-sm font-semibold text-slate-900">Ảnh bổ sung</h3>
            <div className="flex flex-wrap gap-3">
              {gallery.map((image, index) => <img key={`${image.imageUrl}-${index}`} src={image.imageUrl} loading="lazy"
                alt={image.altText || `Ảnh ${index + 2} của ${product.productName}`} className="size-24 rounded-xl border border-slate-200 object-contain sm:size-28" />)}
            </div>
          </div>}
        </div>
      </section>
      <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-2 px-5 py-4 sm:px-7">
          <h3 className="text-sm font-semibold text-slate-900">Phiên bản sản phẩm</h3>
          <span className="text-xs text-slate-500">{product.skus.length.toLocaleString('vi-VN')} phiên bản</span>
        </div>
        {product.skus.length === 0 ? <p className="border-t border-slate-100 px-5 py-6 text-sm text-slate-500 sm:px-7">Chưa có phiên bản sản phẩm.</p>
          : <div className="overflow-x-auto">
            <table className="w-full min-w-[460px] text-left text-sm">
              <thead className="border-y border-slate-100 bg-slate-50/80 text-xs text-slate-600">
                <tr>{['Mã SKU', 'Phiên bản', 'Giá', 'Trạng thái'].map(label => <th key={label} scope="col" className="px-5 py-3 font-medium sm:px-7">{label}</th>)}</tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {product.skus.map(sku => <tr key={sku.skuCode} className="transition-colors hover:bg-emerald-50/40">
                  <td className="max-w-56 px-5 py-4 text-xs font-medium wrap-anywhere text-slate-900 sm:px-7">{sku.skuCode}</td>
                  <td className="max-w-56 px-5 py-4 wrap-anywhere text-slate-700 sm:px-7">{sku.variantName || '—'}</td>
                  <td className="whitespace-nowrap px-5 py-4 font-medium text-slate-900 tabular-nums sm:px-7">{formatCurrency(sku.price)}</td>
                  <td className="px-5 py-4 sm:px-7"><CatalogStatusBadge status={sku.status} label={adminProductStatus[sku.status] ?? sku.status} /></td>
                </tr>)}
              </tbody>
            </table>
          </div>}
      </section>
    </div>
  );
  return inline ? content : <AdminCatalogDialog title="Chi tiết sản phẩm" onClose={onClose}>{content}</AdminCatalogDialog>;
}
