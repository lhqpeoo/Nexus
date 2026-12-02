import { useState } from 'react';
import { Button, Icon } from '../../../components/common/primitives';
import { EmptyState } from '../../../components/ui/EmptyState';
import { formatVnd } from '../../../utils/currency';
import type { CategoryResponse, ProductResponse } from '../types/catalog-types';
import { BuyerProductCard } from './BuyerProductCard';

export interface BuyerStorefrontHomeProps {
  categories: CategoryResponse[];
  products: ProductResponse[];
  isLoading?: boolean;
  isError?: boolean;
  errorMessage?: string;
  onRetry?: () => void;
  onSelectCategory: (categorySlug: string) => void;
  onViewProduct: (productId: string) => void;
  onNavigateRoute: (hashRoute: string) => void;
}

const HOME_SKELETON_KEYS = ['hsk-1', 'hsk-2', 'hsk-3', 'hsk-4'] as const;

export function BuyerStorefrontHome({
  categories,
  products,
  isLoading = false,
  isError = false,
  errorMessage = '',
  onRetry,
  onSelectCategory,
  onViewProduct,
  onNavigateRoute,
}: BuyerStorefrontHomeProps) {
  const heroProduct = products[0];
  const [failedImage, setFailedImage] = useState('');
  const heroImage = heroProduct?.primaryImageUrl;
  const featuredProducts = products.slice(0, 8);
  const topCategories = categories.slice(0, 8);

  return (
    <div
      data-ui="buyer-page storefront"
      className="max-w-[1440px] m-[auto] p-[22px_20px_45px] [@media(width<=1250px)]:max-w-[1180px] pb-[60px] [[data-ui~=buyer-shell]_&]:[--home-green:#16835d] [[data-ui~=buyer-shell]_&]:[--home-green-dark:#0d5f45] [[data-ui~=buyer-shell]_&]:[--home-green-soft:#e8f7f0] [[data-ui~=buyer-shell]_&]:[--home-green-line:#cfeadd] [[data-ui~=buyer-shell]_&]:[background:#f7fbf9] [[data-ui~=buyer-shell]_&]:rounded-[14px]"
    >
      <section
        data-ui="store-hero"
        className="grid min-h-[340px] items-center gap-7 rounded-2xl bg-[#093c30] bg-[radial-gradient(ellipse_at_top_right,#1c7057,transparent_63%)] p-5 text-white shadow-lg shadow-emerald-950/15 sm:gap-9 sm:p-9 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)] lg:px-12 lg:py-10"
      >
        <div
          data-ui="hero-copy"
          className="min-w-0"
        >
          {heroProduct && <p className="text-sm font-semibold text-emerald-200">Sản phẩm nổi bật</p>}
          <h1 className="mt-2 break-words text-3xl font-semibold leading-tight tracking-tight text-white sm:text-4xl lg:text-5xl">
            {heroProduct?.productName ?? 'Khám phá sản phẩm trên Nexus'}
          </h1>
          {heroProduct?.description?.trim() && (
            <p className="mt-3 line-clamp-2 max-w-xl break-words text-sm leading-relaxed text-emerald-50/85">{heroProduct.description}</p>
          )}
          {heroProduct && (
            <dl className="mt-5">
              <div>
                <dt className="text-sm text-emerald-100/80">Giá niêm yết</dt>
                <dd className="mt-1 text-3xl font-bold tracking-tight text-emerald-200">{formatVnd(heroProduct.basePrice)}</dd>
              </div>
              <div className="mt-4 flex flex-wrap gap-x-6 gap-y-2 text-sm">
                <div className="flex flex-wrap gap-x-2"><dt className="text-emerald-100/80">Còn lại</dt><dd className="font-medium">{heroProduct.availableQuantity} sản phẩm</dd></div>
                <div className="flex min-w-0 flex-wrap gap-x-2"><dt className="text-emerald-100/80">Người bán</dt><dd className="break-words font-medium">{heroProduct.sellerName}</dd></div>
              </div>
            </dl>
          )}
          <div className="mt-6 flex flex-wrap gap-3">
            {heroProduct && <button type="button" onClick={() => onViewProduct(heroProduct.productId)}
              className="inline-flex min-h-10 items-center gap-2 rounded-lg bg-emerald-100 px-4 text-sm font-semibold text-emerald-950 hover:bg-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-200">
              Xem chi tiết <Icon name="arrow" size={15} />
            </button>}
            <button type="button" onClick={() => onNavigateRoute('/buyer/products')}
              className="inline-flex min-h-10 items-center rounded-lg border border-emerald-100/40 px-4 text-sm font-medium text-white hover:bg-white/10 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-200">
              Xem tất cả sản phẩm
            </button>
          </div>
        </div>
        {heroProduct && (
          <div data-ui="hero-product" className="grid h-[clamp(180px,40vw,300px)] place-items-center overflow-hidden rounded-xl bg-white p-3 text-emerald-800 sm:p-5">
            {heroImage && heroImage !== failedImage ? (
              <img src={heroImage} alt={heroProduct.productName} onError={() => setFailedImage(heroImage)}
                className="h-full min-h-0 w-full object-contain" />
            ) : (
              <p className="flex flex-col items-center gap-2 text-sm"><Icon name="box" size={32} /> Chưa có ảnh sản phẩm</p>
            )}
          </div>
        )}
      </section>

      <div data-ui="store-section-head" className="flex items-end justify-between m-[30px_0_14px] [&_h2]:m-[5px_0_0] [&_h2]:text-[20px]">
        <div>
          <span className="[color:#16835d] text-[8px] font-[800] tracking-[.45px] mt-[4px]">DANH MỤC SẢN PHẨM</span>
          <h2>Mua sắm theo danh mục</h2>
        </div>
        <button type="button" onClick={() => onSelectCategory('ALL')} className="cursor-pointer [border:0] [background:transparent] [color:#16835d] text-[9px] flex items-center gap-[4px]">
          Xem tất cả <Icon name="arrow" />
        </button>
      </div>

      {topCategories.length === 0 && !isLoading ? (
        <EmptyState message="No Data" description="Chưa có danh mục sản phẩm nào." />
      ) : (
        <div data-ui="category-grid" className="grid [grid-template-columns:repeat(6,_1fr)] gap-[12px]">
          {topCategories.map(cat => (
            <button
              key={cat.categoryId}
              type="button"
              data-ui="category-card"
              onClick={() => onSelectCategory(cat.categorySlug)}
              className="cursor-pointer min-h-[104px] text-center [border:1px_solid_#deebe5] rounded-[9px] [background:white] p-[12px_5px] flex flex-col justify-center items-center gap-[6px] [box-shadow:var(--shadow-panel)] hover:[border-color:#8fcbb2] transition-all [&>span]:w-[35px] [&>span]:h-[35px] [&>span]:grid [&>span]:[place-items:center] [&>span]:[color:#16835d] [&>span]:[background:#e8f7f0] [&>span]:rounded-[8px] [&_strong]:text-[11px] [&_small]:text-[8px] [&_small]:[color:#8592a5]"
            >
              <span><Icon name="grid" /></span>
              <strong>{cat.categoryName}</strong>
              <small>{cat.productCount ?? 0} sản phẩm</small>
            </button>
          ))}
        </div>
      )}

      <div data-ui="store-section-head" className="flex items-end justify-between m-[30px_0_14px] [&_h2]:m-[5px_0_0] [&_h2]:text-[20px]">
        <div>
          <span className="[color:#16835d] text-[8px] font-[800] tracking-[.45px] mt-[4px]">SẢN PHẨM CHÍNH HÃNG</span>
          <h2>Sản phẩm mới nổi bật</h2>
        </div>
        <button type="button" className="cursor-pointer [border:0] [background:transparent] [color:#16835d] text-[9px] flex items-center gap-[4px]" onClick={() => onNavigateRoute('/buyer/products')}>
          Xem tất cả <Icon name="arrow" />
        </button>
      </div>

      {isLoading ? (
        <div className="grid grid-cols-4 gap-3" role="status" aria-label="Đang tải sản phẩm nổi bật">
          {HOME_SKELETON_KEYS.map(key => (
            <div key={key} className="h-[320px] rounded-[8px] border border-[#deebe5] bg-white p-3 animate-pulse flex flex-col gap-3">
              <div className="h-[175px] rounded-[6px] bg-slate-200" />
              <div className="h-4 w-2/3 rounded bg-slate-200" />
              <div className="mt-auto h-6 w-1/2 rounded bg-slate-200" />
            </div>
          ))}
        </div>
      ) : isError ? (
        <div className="min-h-[240px] flex flex-col items-center justify-center gap-3 rounded-[9px] border border-[#e1e6ee] bg-white p-6" role="alert">
          <p className="text-[10px] font-semibold text-[#cf3540]">{errorMessage || 'Không thể tải sản phẩm nổi bật.'}</p>
          {onRetry && <Button variant="secondary" onClick={onRetry}>Thử lại</Button>}
        </div>
      ) : featuredProducts.length === 0 ? (
        <EmptyState message="No Data" description="Hiện chưa có sản phẩm nào được mở bán." />
      ) : (
        <div data-ui="featured-products" className="grid [grid-template-columns:repeat(4,1fr)] gap-[12px]">
          {featuredProducts.map(product => (
            <BuyerProductCard key={product.productId} product={product} onViewDetail={onViewProduct} onSelectCategory={onSelectCategory} />
          ))}
        </div>
      )}
    </div>
  );
}
