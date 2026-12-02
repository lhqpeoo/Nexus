import { useEffect, useState } from 'react';
import { apiClient } from '../../../api/api-client';
import { Badge, Button } from '../../../components/common/primitives';
import { navigateToPath } from '../../../components/ui/RouterShim';
import { formatVnd } from '../../../utils/currency';
import type {
  ApiResponseEnvelope,
  ProductDetailResponse,
  ProductImageResponse,
  ProductSkuResponse,
} from '../types/catalog-types';

export interface ProductDetailProps {
  productId?: string;
  onBack?: () => void;
}

const FALLBACK_IMAGE = 'https://images.unsplash.com/photo-1603302576837-37561b2e2302?auto=format&fit=crop&w=900&q=80';

/**
 * Extracts `:id` parameter from URL hash or pathname (`/product/:id`, `/buyer/product/:id`, or `?id=...`).
 */
export function useParams(): { id: string } {
  const [id, setId] = useState<string>(() => resolveProductIdFromLocation());

  useEffect(() => {
    const sync = () => setId(resolveProductIdFromLocation());
    window.addEventListener('hashchange', sync);
    window.addEventListener('popstate', sync);
    window.addEventListener('nexus:navigate', sync);
    return () => {
      window.removeEventListener('hashchange', sync);
      window.removeEventListener('popstate', sync);
      window.removeEventListener('nexus:navigate', sync);
    };
  }, []);

  return { id };
}

function resolveProductIdFromLocation(): string {
  if (typeof window === 'undefined') return '';
  const rawHash = window.location.hash.replace(/^#/, '');
  const [hashPath = '', hashQuery = ''] = rawHash.split('?');
  const pathTarget = hashPath || window.location.pathname;
  const match = pathTarget.match(/\/(?:buyer\/)?products?\/([^/?#]+)/i);
  if (match?.[1]) return decodeURIComponent(match[1]);
  const searchParams = new URLSearchParams(hashQuery || window.location.search);
  return searchParams.get('id') ?? '';
}

export function ProductDetail({ productId: propProductId, onBack }: ProductDetailProps) {
  const { id: routeId } = useParams();
  const targetId = propProductId || routeId;

  const [product, setProduct] = useState<ProductDetailResponse | null>(null);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [isError, setIsError] = useState<boolean>(false);
  const [errorMessage, setErrorMessage] = useState<string>('');
  const [selectedSkuId, setSelectedSkuId] = useState<string>('');
  const [activeImageUrl, setActiveImageUrl] = useState<string>('');
  const [reloadKey, setReloadKey] = useState<number>(0);

  useEffect(() => {
    if (!targetId) {
      setIsLoading(false);
      setIsError(true);
      setErrorMessage('Không tìm thấy mã sản phẩm trên đường dẫn URL.');
      return;
    }

    const controller = new AbortController();
    setIsLoading(true);
    setIsError(false);
    setErrorMessage('');

    apiClient
      .get<ApiResponseEnvelope<ProductDetailResponse>>(
        `/products/${encodeURIComponent(targetId)}`,
        { signal: controller.signal },
      )
      .then(response => {
        if (controller.signal.aborted) return;
        const data = response.data.data;
        const sortedImages = [...data.images].sort(
          (a, b) => Number(b.isPrimary) - Number(a.isPrimary) || a.sortOrder - b.sortOrder,
        );
        const primaryImg = sortedImages.find(img => img.isPrimary) ?? sortedImages[0];
        setProduct({ ...data, images: sortedImages });
        setSelectedSkuId(data.skus[0]?.skuId ?? '');
        setActiveImageUrl(primaryImg?.imageUrl ?? data.primaryImageUrl ?? FALLBACK_IMAGE);
        setIsLoading(false);
      })
      .catch(err => {
        if (controller.signal.aborted) return;
        setIsError(true);
        setErrorMessage(err instanceof Error ? err.message : 'Không thể tải thông tin chi tiết sản phẩm.');
        setIsLoading(false);
      });

    return () => controller.abort();
  }, [targetId, reloadKey]);

  const handleGoBack = () => {
    if (onBack) {
      onBack();
      return;
    }
    navigateToPath('/buyer/products');
  };

  if (isLoading) {
    return (
      <div className="max-w-[1180px] mx-auto p-6" role="status" aria-label="Đang tải chi tiết sản phẩm">
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6 rounded-xl border border-slate-200 bg-white p-6 animate-pulse">
          <div>
            <div className="h-[380px] w-full rounded-lg bg-slate-200" />
            <div className="mt-3 grid grid-cols-4 gap-2"><div className="h-20 rounded bg-slate-200" /><div className="h-20 rounded bg-slate-200" /><div className="h-20 rounded bg-slate-200" /><div className="h-20 rounded bg-slate-200" /></div>
          </div>
          <div className="flex flex-col gap-4"><div className="h-5 w-1/4 rounded bg-slate-200" /><div className="h-8 w-3/4 rounded bg-slate-200" /><div className="h-20 w-full rounded bg-slate-200" /><div className="h-12 w-1/2 rounded bg-slate-200" /></div>
        </div>
      </div>
    );
  }

  if (isError || !product) {
    return (
      <div className="max-w-[1180px] mx-auto p-6 min-h-[320px] flex flex-col items-center justify-center gap-3 rounded-xl border border-red-200 bg-white" role="alert">
        <p className="text-xs font-semibold text-red-600">{errorMessage || 'Không tìm thấy sản phẩm.'}</p>
        <div className="flex gap-2">
          <Button variant="primary" onClick={() => setReloadKey(k => k + 1)}>Thử lại</Button>
          <Button variant="secondary" onClick={handleGoBack}>← Quay lại danh sách</Button>
        </div>
      </div>
    );
  }

  const activeSku: ProductSkuResponse | undefined =
    product.skus.find(sku => sku.skuId === selectedSkuId) ?? product.skus[0];
  const skuPrice = activeSku ? activeSku.price : product.basePrice;
  const primaryImageUrl = activeImageUrl || product.primaryImageUrl || FALLBACK_IMAGE;
  const secondaryImages: ProductImageResponse[] = product.images;

  return (
    <div data-ui="product-detail-page" className="max-w-[1180px] mx-auto p-6">
      <button type="button" onClick={handleGoBack} className="mb-4 cursor-pointer border-0 bg-transparent text-xs font-semibold text-[#16835d]">
        ← Quay lại danh sách sản phẩm
      </button>
      <section className="grid grid-cols-1 md:grid-cols-2 gap-6 rounded-xl border border-[#dfe9e4] bg-white p-6 shadow-sm">
        <div>
          <div className="h-[380px] w-full overflow-hidden rounded-lg bg-[#edf4f1] flex items-center justify-center">
            <img src={primaryImageUrl} alt={product.productName} className="h-full w-full object-cover" onError={e => { if (e.currentTarget.src !== FALLBACK_IMAGE) e.currentTarget.src = FALLBACK_IMAGE; }} />
          </div>
          {secondaryImages.length > 0 && (
            <div className="mt-3 grid grid-cols-5 gap-2" aria-label="Danh sách hình ảnh sản phẩm">
              {secondaryImages.map((img, idx) => (
                <button
                  key={img.imageId} type="button" onClick={() => setActiveImageUrl(img.imageUrl)}
                  className={`cursor-pointer h-20 overflow-hidden rounded-md border-2 p-1 bg-[#edf4f1] ${primaryImageUrl === img.imageUrl ? 'border-[#16835d]' : 'border-transparent'}`}
                >
                  <img src={img.imageUrl} alt={img.altText || `${product.productName} - ảnh ${idx + 1}`} className="h-full w-full rounded object-cover" />
                </button>
              ))}
            </div>
          )}
        </div>
        <div className="flex flex-col gap-3">
          <div className="flex items-center gap-2">
            <Badge tone="info">{product.brand || 'NEXUS'}</Badge>
            <Badge tone={(activeSku?.availableQuantity ?? product.availableQuantity) > 0 ? 'success' : 'neutral'}>
              {(activeSku?.availableQuantity ?? product.availableQuantity) > 0 ? `Còn hàng (${activeSku?.availableQuantity ?? product.availableQuantity})` : 'Hết hàng'}
            </Badge>
          </div>
          <h1 className="text-xl font-bold text-slate-900">{product.productName}</h1>
          <p className="text-xs text-slate-500">Mã SKU: <b>{activeSku?.skuCode || `SP-${product.productId}`}</b> · Danh mục: <b>{product.categoryName}</b></p>
          <div className="rounded-lg bg-[#edf8f3] p-4">
            <span className="block text-[10px] font-bold uppercase text-slate-500">Giá bán ({activeSku?.variantName || 'Tiêu chuẩn'})</span>
            <strong className="text-2xl font-extrabold text-[#16835d]">{formatVnd(skuPrice)}</strong>
          </div>
          {product.skus.length > 0 && (
            <div className="flex flex-col gap-2">
              <span className="text-xs font-semibold text-slate-700">Chọn phiên bản (SKU):</span>
              <div className="flex flex-wrap gap-2">
                {product.skus.map(sku => (
                  <button
                    key={sku.skuId} type="button" onClick={() => setSelectedSkuId(sku.skuId)}
                    className={`cursor-pointer rounded-md border px-3 py-1.5 text-xs font-medium transition ${activeSku?.skuId === sku.skuId ? 'border-[#16835d] bg-[#edf8f3] text-[#16835d]' : 'border-slate-200 bg-white text-slate-700'}`}
                  >
                    {sku.variantName || sku.skuCode} — {formatVnd(sku.price)}
                  </button>
                ))}
              </div>
            </div>
          )}
          <p className="mt-2 text-xs leading-relaxed text-slate-600">{product.description || 'Sản phẩm chính hãng được phân phối và kiểm định trên sàn giao dịch NEXUS.'}</p>
        </div>
      </section>
    </div>
  );
}
