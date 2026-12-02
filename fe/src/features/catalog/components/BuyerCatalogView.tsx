import { useCallback, useEffect, useState, type ReactNode } from 'react';
import { Badge, Button, Icon } from '../../../components/common/primitives';
import { EmptyState } from '../../../components/ui/EmptyState';
import { useDebounce } from '../../../hooks/use-debounce';
import { tailwindClasses } from '../../../styles/tailwind-variants';
import { productService } from '../services/catalog-service';
import type { CatalogFilterState, CatalogSortOption, CategoryResponse, ProductResponse } from '../types/catalog-types';
import { BuyerFilterSidebar } from './BuyerFilterSidebar';
import { BuyerProductCard } from './BuyerProductCard';
import { BuyerProductDetailView } from './BuyerProductDetailView';
import { BuyerStorefrontHome } from './BuyerStorefrontHome';
import { addCartItem } from '../../checkout/services/cart-store';
import type { CartAddButtonOptions } from '../../commerce/components/CartAddButton';
import { navigateToPath } from '../../../components/ui/RouterShim';

export interface BuyerCatalogViewProps {
  mode?: 'home' | 'products';
  initialProductId?: string;
  initialCategorySlug?: string;
  initialSearch?: string;
  onNavigateRoute?: (hashRoute: string) => void;
  renderPurchaseAction?: (skuId: string, quantity: number, enabled: boolean, productId: string, options?: CartAddButtonOptions) => ReactNode;
}

async function resolveCatalogSku(product: ProductResponse, signal: AbortSignal): Promise<string> {
  const { data: detail } = await productService.getProductDetail(product.productId, signal);
  if (detail.listingType === 'AUCTION' || detail.status !== 'ACTIVE') {
    throw new Error('Sản phẩm hiện không bán trực tiếp.');
  }
  const sku = product.primarySkuCode
    ? detail.skus.find(item => item.skuCode === product.primarySkuCode)
    : detail.skus[0];
  if (!sku || sku.status !== 'ACTIVE' || sku.availableQuantity < 1) {
    throw new Error('Phiên bản này không còn hàng. Mở chi tiết để chọn phiên bản khác.');
  }
  return sku.skuId;
}

const DEFAULT_FILTERS: CatalogFilterState = {
  search: '', categorySlug: 'ALL', conditionType: 'ALL', trustLevel: 'ALL',
  minPrice: 0, maxPrice: 1500000000, sortBy: 'NEWEST', page: 1, pageSize: 12,
};

const SKELETON_KEYS = ['sk-1', 'sk-2', 'sk-3', 'sk-4', 'sk-5', 'sk-6'] as const;

export function BuyerCatalogView({
  mode = 'home', initialProductId, initialCategorySlug = 'ALL', initialSearch = '', onNavigateRoute, renderPurchaseAction,
}: BuyerCatalogViewProps) {
  const [filters, setFilters] = useState<CatalogFilterState>({ ...DEFAULT_FILTERS, categorySlug: initialCategorySlug || 'ALL', search: initialSearch || '' });
  const [categories, setCategories] = useState<CategoryResponse[]>([]);
  const [products, setProducts] = useState<ProductResponse[]>([]);
  const [totalItems, setTotalItems] = useState<number>(0);
  const [totalPages, setTotalPages] = useState<number>(1);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [isError, setIsError] = useState<boolean>(false);
  const [errorMessage, setErrorMessage] = useState<string>('');
  const [reloadTick, setReloadTick] = useState<number>(0);
  const [selectedProductId, setSelectedProductId] = useState<string | null>(initialProductId || null);
  const [viewMode, setViewMode] = useState<'grid' | 'list'>('grid');

  const debouncedSearch = useDebounce(filters.search, 350);

  useEffect(() => { setSelectedProductId(initialProductId || null); }, [initialProductId]);
  useEffect(() => {
    const nextSlug = initialCategorySlug || 'ALL';
    setFilters(prev => (prev.categorySlug === nextSlug ? prev : { ...prev, categorySlug: nextSlug, page: 1 }));
  }, [initialCategorySlug]);
  useEffect(() => {
    const nextSearch = initialSearch || '';
    setFilters(prev => (prev.search === nextSearch ? prev : { ...prev, search: nextSearch, page: 1 }));
  }, [initialSearch]);

  useEffect(() => {
    const controller = new AbortController();
    setIsLoading(true);
    setIsError(false);
    setErrorMessage('');
    void Promise.all([
      productService.getCategories(controller.signal),
      productService.getProducts({ ...filters, search: debouncedSearch }, controller.signal),
    ])
      .then(([catRes, prodRes]) => {
        if (controller.signal.aborted) return;
        setCategories(catRes.data);
        setProducts(prodRes.data.items);
        setTotalItems(prodRes.data.totalItems);
        setTotalPages(prodRes.data.totalPages);
        setIsLoading(false);
      })
      .catch(err => {
        if (controller.signal.aborted) return;
        setIsError(true);
        setErrorMessage(err instanceof Error ? err.message : 'Không thể tải danh sách sản phẩm từ máy chủ.');
        setIsLoading(false);
      });
    return () => controller.abort();
  }, [
    debouncedSearch, filters.categorySlug, filters.conditionType, filters.trustLevel,
    filters.minPrice, filters.maxPrice, filters.sortBy, filters.page, filters.pageSize, reloadTick,
  ]);

  const updateFilter = useCallback(<K extends keyof CatalogFilterState>(key: K, value: CatalogFilterState[K]) => {
    setFilters(prev => ({ ...prev, [key]: value, page: key === 'page' ? (value as number) : 1 }));
  }, []);

  const resetFilters = useCallback(() => { setFilters(DEFAULT_FILTERS); }, []);
  const navigateRoute = (hashRoute: string) => {
    if (onNavigateRoute) onNavigateRoute(hashRoute);
    else navigateToPath(hashRoute);
  };

  const handleOpenProduct = (productId: string) => {
    setSelectedProductId(productId);
    navigateRoute(`/buyer/product/${encodeURIComponent(productId)}`);
  };

  const handleSelectCategory = (categorySlug: string) => {
    setSelectedProductId(null);
    updateFilter('categorySlug', categorySlug);
    navigateRoute(categorySlug === 'ALL' ? '/buyer/products' : `/buyer/products?category=${encodeURIComponent(categorySlug)}`);
  };

  if (selectedProductId) {
    return (
      <BuyerProductDetailView
        renderPurchaseAction={renderPurchaseAction} productId={selectedProductId}
        onBack={() => { setSelectedProductId(null); navigateRoute('/buyer/products'); }}
        onSelectCategory={handleSelectCategory} onSelectProduct={handleOpenProduct} onAddToCart={addCartItem}
      />
    );
  }

  if (mode === 'home' && filters.categorySlug === 'ALL' && !filters.search.trim()) {
    return (
      <BuyerStorefrontHome
        categories={categories} products={products} isLoading={isLoading} isError={isError} errorMessage={errorMessage}
        onRetry={() => setReloadTick(t => t + 1)} onSelectCategory={handleSelectCategory}
        onViewProduct={handleOpenProduct} onNavigateRoute={navigateRoute}
      />
    );
  }

  const activeCategoryObj = categories.find(cat => cat.categorySlug === filters.categorySlug);
  const activeLabels: string[] = [
    ...(activeCategoryObj ? [activeCategoryObj.categoryName] : []),
    ...(filters.conditionType === 'NEW' ? ['Mới'] : filters.conditionType === 'USED' ? ['Đã qua sử dụng'] : []),
  ];

  return (
    <div data-ui="buyer-page catalog-page" className="max-w-[1440px] m-[auto] p-[22px_20px_45px] [@media(width<=1250px)]:max-w-[1180px]">
      <div data-ui="buyer-breadcrumb" className="[color:#8290a5] text-[8px] flex items-center gap-[4px] [&_span]:[color:#4c5b72]">
        <button type="button" onClick={() => navigateRoute('/buyer')} className="cursor-pointer [border:0] [background:transparent] [color:#8290a5] text-[8px] p-[0]">Trang chủ</button>
        <Icon name="chevron" size={10} /><span>{activeCategoryObj ? activeCategoryObj.categoryName : 'Sản phẩm'}</span>
      </div>
      <div data-ui="catalog-title" className="flex justify-between items-center m-[18px_0_24px] [&_h1]:text-[25px] [&_h1]:m-[0_0_7px] [&_h1]:tracking-[-.5px] [&_p]:[color:#758298] [&_p]:text-[10px] [&_p]:m-[0]">
        <div>
          <h1>{activeCategoryObj ? activeCategoryObj.categoryName : 'Khám phá sản phẩm'}</h1>
          <p>{activeCategoryObj?.description || 'Khám phá các sản phẩm chất lượng từ những người bán uy tín trên NEXUS.'}</p>
        </div>
        <Badge tone="neutral">Tổng số: <b>{totalItems} sản phẩm có sẵn</b></Badge>
      </div>
      <div data-ui="catalog-layout" className="grid [grid-template-columns:245px_minmax(0,1fr)] gap-[16px] [align-items:start]">
        <BuyerFilterSidebar filters={filters} categories={categories} totalAvailable={totalItems} onUpdateFilter={updateFilter} onResetFilters={resetFilters} />
        <section data-ui="catalog-results" className="min-w-[0]">
          <div data-ui="catalog-toolbar" className="h-[55px] [background:white] [border:1px_solid_#e1e6ee] rounded-[8px] p-[0_13px] flex items-center gap-[8px] mb-[12px] [box-shadow:var(--shadow-panel)] [&>strong]:text-[10px] [&>span:not([data-ui~=badge])]:ml-[auto] [&>span:not([data-ui~=badge])]:[color:#8490a4] [&>span:not([data-ui~=badge])]:text-[8px] [&_select]:[border:1px_solid_#dfe5ed] [&_select]:h-[30px] [&_select]:rounded-[5px] [&_select]:[color:#536078] [&_select]:p-[0_26px_0_8px] [&_select]:text-[8px] [&_select]:[background:white] [&>button]:w-[30px] [&>button]:h-[30px] [&>button]:grid [&>button]:[place-items:center] [&>button]:[background:white] [&>button]:[border:1px_solid_#dfe5ed] [&>button]:[color:#7a879b]">
            <strong>Tìm thấy {totalItems} sản phẩm</strong>
            {activeLabels.length > 0 ? activeLabels.slice(0, 2).map(label => <Badge tone="info" key={label}>{label}</Badge>) : <Badge tone="info">Tất cả bộ lọc</Badge>}
            <span>Sắp xếp theo</span>
            <select value={filters.sortBy} onChange={e => updateFilter('sortBy', e.target.value as CatalogSortOption)} aria-label="Sắp xếp sản phẩm">
              <option value="NEWEST">Mới nhất</option><option value="PRICE_ASC">Giá tăng dần</option><option value="PRICE_DESC">Giá giảm dần</option><option value="NAME_ASC">Tên A → Z</option><option value="REPUTATION_DESC">Uy tín người bán</option>
            </select>
            <button data-ui={viewMode === 'grid' ? 'active' : ''} className={`cursor-pointer ${tailwindClasses(viewMode === 'grid' ? 'active' : '')}`} onClick={() => setViewMode('grid')} aria-label="Dạng lưới"><Icon name="grid" /></button>
            <button data-ui={viewMode === 'list' ? 'active' : ''} className={`cursor-pointer ${tailwindClasses(viewMode === 'list' ? 'active' : '')}`} onClick={() => setViewMode('list')} aria-label="Dạng danh sách"><Icon name="more" /></button>
          </div>
          {isLoading ? (
            <div data-ui="catalog-skeleton" className="grid grid-cols-3 gap-4" role="status" aria-label="Đang tải danh sách sản phẩm">
              {SKELETON_KEYS.map(key => (
                <div key={key} className="h-[340px] rounded-[8px] border border-[#e1e6ee] bg-white p-3 animate-pulse flex flex-col gap-3">
                  <div className="h-[195px] rounded-[6px] bg-slate-200" /><div className="h-3 w-1/3 rounded bg-slate-200" /><div className="h-4 w-3/4 rounded bg-slate-200" /><div className="mt-auto h-6 w-1/2 rounded bg-slate-200" />
                </div>
              ))}
            </div>
          ) : isError ? (
            <div className="min-h-[300px] flex flex-col items-center justify-center gap-[10px] [background:white] [border:1px_solid_#e1e6ee] rounded-[8px] p-6" role="alert">
              <p className="[color:#cf3540] text-[10px] font-semibold">{errorMessage}</p><Button variant="secondary" onClick={() => setReloadTick(t => t + 1)}>Thử lại</Button>
            </div>
          ) : products.length === 0 ? (
            <EmptyState message="No Data" description="Không tìm thấy sản phẩm phù hợp với điều kiện lọc hiện tại." actionLabel="Xóa tất cả bộ lọc" onAction={resetFilters} />
          ) : (
            <div data-ui={`catalog-grid ${viewMode}`} className={tailwindClasses(`catalog-grid ${viewMode}`)}>
              {products.map(product => (
                <BuyerProductCard key={product.productId} product={product} viewMode={viewMode}
                  onViewDetail={handleOpenProduct} onSelectCategory={handleSelectCategory}
                  purchaseAction={product.listingType !== 'AUCTION' && renderPurchaseAction?.('', 1, product.availableQuantity > 0, product.productId, {
                    compact: true,
                    resolveSkuId: signal => resolveCatalogSku(product, signal),
                  })}
                />
              ))}
            </div>
          )}
          <div data-ui="catalog-pagination" className="flex justify-between items-center p-[22px_0] text-[8px] [color:#8793a5] [&_div]:flex [&_div]:gap-[4px] [&_button]:min-w-[28px] [&_button]:h-[28px] [&_button]:[border:0] [&_button]:[background:transparent] [&_button]:[color:#68758a] [&_button]:text-[8px] [&_button]:rounded-[4px]">
            <span>Hiển thị {products.length ? `1 - ${products.length}` : '0'} trong số {totalItems} sản phẩm phù hợp</span>
            <div>
              <button type="button" className="cursor-pointer" disabled={filters.page <= 1} onClick={() => updateFilter('page', filters.page - 1)}>Trước</button>
              <button type="button" data-ui="active" className="cursor-pointer [background:#16835d] [color:white]">{filters.page}</button>
              <button type="button" className="cursor-pointer" disabled={filters.page >= totalPages} onClick={() => updateFilter('page', filters.page + 1)}>Tiếp</button>
            </div>
          </div>
        </section>
      </div>
    </div>
  );
}
