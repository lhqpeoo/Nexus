import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Badge, Button, Icon } from '../../../components/common/primitives';
import { navigateToPath } from '../../../components/ui/RouterShim';
import { triggerOpenChat } from '../../chat/utils/chat-trigger';
import { formatVnd, parseSafeMoney } from '../../../utils/currency';
import { productService } from '../services/catalog-service';
import { getProductReviews, getProductVerifications } from '../services/product-trust-service';
import type { ProductDetailResponse, ProductImageResponse, ProductResponse } from '../types/catalog-types';
import type { ProductReviewSummary, ProductVerification } from '../types/product-trust-types';
import type { CartLine } from '../../checkout/types/checkout-types';
import { BuyerProductCard } from './BuyerProductCard';
import { ProductAuctionPanel } from './ProductAuctionPanel';

export interface BuyerProductDetailViewProps {
  productId: string;
  onBack: () => void;
  onSelectCategory?: (categorySlug: string) => void;
  onSelectProduct?: (productId: string) => void;
  onAddToCart?: (item: CartLine) => void;
  renderPurchaseAction?: (skuId: string, quantity: number, enabled: boolean, productId: string) => ReactNode;
}

type DetailTab = 'description' | 'verification' | 'reviews' | 'specifications';

const FALLBACK_IMG = 'https://images.unsplash.com/photo-1603302576837-37561b2e2302?auto=format&fit=crop&w=900&q=80';
const tabs: Array<{ id: DetailTab; label: string }> = [
  { id: 'description', label: 'Mô tả sản phẩm' },
  { id: 'verification', label: 'Thông số kiểm định' },
  { id: 'reviews', label: 'Đánh giá từ người mua' },
  { id: 'specifications', label: 'Thông số kỹ thuật' },
];

function displayAttribute(value: unknown): string {
  if (typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean') return String(value);
  return '';
}

function conditionLabel(condition: string): string {
  const labels: Record<string, string> = {
    NEW: 'Mới',
    LIKE_NEW: 'Như mới',
    USED: 'Đã qua sử dụng',
    REFURBISHED: 'Đã tân trang',
  };
  return labels[condition] ?? condition;
}

function verificationLabel(result: ProductVerification['result']): string {
  if (result === 'AUTHENTIC') return 'Đã xác thực';
  if (result === 'NOT_AUTHENTIC') return 'Không xác thực';
  return 'Chưa thể kết luận';
}

function ReviewStars({ rating }: { rating: number }) {
  return (
    <span aria-label={`${rating} trên 5 sao`} className="inline-flex gap-0.5 text-amber-500">
      {Array.from({ length: 5 }, (_, index) => <span key={index} aria-hidden="true">{index < rating ? '★' : '☆'}</span>)}
    </span>
  );
}

export function BuyerProductDetailView({
  productId, onBack, onSelectCategory, onSelectProduct, onAddToCart, renderPurchaseAction,
}: BuyerProductDetailViewProps) {
  const [detail, setDetail] = useState<ProductDetailResponse | null>(null);
  const [related, setRelated] = useState<ProductResponse[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isError, setIsError] = useState(false);
  const [errorMessage, setErrorMessage] = useState('');
  const [reloadTick, setReloadTick] = useState(0);
  const [selectedSkuId, setSelectedSkuId] = useState('');
  const [selectedImage, setSelectedImage] = useState('');
  const [quantity, setQuantity] = useState(1);
  const [tab, setTab] = useState<DetailTab>('description');
  const [reviews, setReviews] = useState<ProductReviewSummary | null>(null);
  const [verifications, setVerifications] = useState<ProductVerification[]>([]);
  const [trustLoading, setTrustLoading] = useState(true);
  const [reviewsError, setReviewsError] = useState('');
  const [verificationError, setVerificationError] = useState('');
  const [trustReload, setTrustReload] = useState(0);
  const [reviewPage, setReviewPage] = useState(1);
  const [notice, setNotice] = useState('');
  const noticeTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  useEffect(() => () => clearTimeout(noticeTimer.current), []);

  useEffect(() => {
    const controller = new AbortController();
    setIsLoading(true);
    setIsError(false);
    setErrorMessage('');
    void Promise.all([
      productService.getProductById(productId, controller.signal),
      productService.getProducts({ page: 1, limit: 8 }, controller.signal),
    ])
      .then(([productEnvelope, listEnvelope]) => {
        if (controller.signal.aborted) return;
        const productData = productEnvelope.data;
        const sortedImages = [...productData.images].sort((a, b) => Number(b.isPrimary) - Number(a.isPrimary) || a.sortOrder - b.sortOrder);
        setDetail({ ...productData, images: sortedImages });
        setSelectedSkuId(productData.skus[0]?.skuId ?? '');
        setSelectedImage(sortedImages[0]?.imageUrl || productData.primaryImageUrl || FALLBACK_IMG);
        setQuantity(1);
        setReviewPage(1);
        setRelated(listEnvelope.data.items.filter(item => item.productId !== productData.productId).slice(0, 4));
      })
      .catch(cause => {
        if (controller.signal.aborted) return;
        setIsError(true);
        setErrorMessage(cause instanceof Error ? cause.message : 'Không thể tải thông tin chi tiết sản phẩm.');
      })
      .finally(() => {
        if (!controller.signal.aborted) setIsLoading(false);
      });
    return () => controller.abort();
  }, [productId, reloadTick]);

  useEffect(() => {
    if (!detail) return;
    const controller = new AbortController();
    setTrustLoading(true);
    setReviewsError('');
    setVerificationError('');
    void Promise.allSettled([
      getProductReviews(productId, reviewPage, controller.signal),
      getProductVerifications(productId, controller.signal),
    ])
      .then(([reviewResult, verificationResult]) => {
        if (controller.signal.aborted) return;
        if (reviewResult.status === 'fulfilled') setReviews(reviewResult.value);
        else setReviewsError(reviewResult.reason instanceof Error ? reviewResult.reason.message : 'Không tải được đánh giá.');
        if (verificationResult.status === 'fulfilled') setVerifications(verificationResult.value);
        else setVerificationError(verificationResult.reason instanceof Error ? verificationResult.reason.message : 'Không tải được hồ sơ kiểm định.');
      })
      .finally(() => {
        if (!controller.signal.aborted) setTrustLoading(false);
      });
    return () => controller.abort();
  }, [detail, productId, reviewPage, trustReload]);

  const showToast = (message: string) => {
    setNotice(message);
    clearTimeout(noticeTimer.current);
    noticeTimer.current = setTimeout(() => setNotice(''), 2800);
  };

  if (isLoading) {
    return (
      <div data-ui="buyer-product-detail-loading" className="mx-auto max-w-[1180px] p-5 sm:p-8" role="status" aria-label="Đang tải chi tiết sản phẩm">
        <div className="grid animate-pulse gap-6 rounded-2xl border border-slate-200 bg-white p-5 md:grid-cols-2">
          <div className="h-[360px] rounded-xl bg-slate-200" />
          <div className="space-y-4"><div className="h-5 w-1/4 rounded bg-slate-200" /><div className="h-8 w-3/4 rounded bg-slate-200" /><div className="h-20 rounded bg-slate-200" /><div className="h-12 w-1/2 rounded bg-slate-200" /></div>
        </div>
      </div>
    );
  }

  if (isError || !detail) {
    return (
      <div className="mx-auto flex min-h-80 max-w-[1180px] flex-col items-center justify-center gap-4 p-6" role="alert">
        <p className="text-sm font-semibold text-rose-700">{errorMessage || 'Không tìm thấy sản phẩm.'}</p>
        <div className="flex gap-3"><Button variant="primary" onClick={() => setReloadTick(value => value + 1)}>Thử lại</Button><Button variant="secondary" onClick={onBack}>Quay lại danh sách</Button></div>
      </div>
    );
  }

  const activeSku = detail.skus.find(sku => sku.skuId === selectedSkuId) ?? detail.skus[0];
  const displayPrice = activeSku?.price ?? detail.basePrice;
  const availableStock = activeSku?.availableQuantity ?? detail.availableQuantity;
  const inStock = availableStock > 0 && (!activeSku || activeSku.status === 'ACTIVE');
  const maxOrderQty = Math.max(1, availableStock);
  const primaryImage = detail.images[0]?.imageUrl || detail.primaryImageUrl || FALLBACK_IMG;
  const galleryImages: ProductImageResponse[] = detail.images.length > 0
    ? detail.images
    : [{ imageId: `fallback-${detail.productId}`, productId: detail.productId, imageUrl: primaryImage, altText: detail.productName, sortOrder: 0, isPrimary: true }];
  const attributes = Object.entries(activeSku?.attributes ?? {})
    .map(([key, value]) => [key, displayAttribute(value)] as const)
    .filter(([, value]) => value.length > 0);
  const supportsAuction = detail.listingType === 'AUCTION' || detail.listingType === 'BOTH';
  const canBuyFixedPrice = detail.listingType !== 'AUCTION';
  const sellerTrusted = detail.sellerTrustLevel === 'HIGH' || detail.sellerTrustLevel === 'VERIFIED';

  const fallbackPurchaseAction = (): boolean => {
    if (!activeSku || !onAddToCart || !inStock) return false;
    try {
      onAddToCart({
        skuId: activeSku.skuId,
        quantity,
        productName: detail.productName,
        skuCode: activeSku.skuCode,
        sellerName: detail.sellerName,
        unitPrice: parseSafeMoney(activeSku.price),
        imageUrl: primaryImage,
      });
      showToast(`Đã thêm ${quantity} sản phẩm vào giỏ hàng.`);
      return true;
    } catch {
      showToast('Không lưu được giỏ hàng. Vui lòng thử lại.');
      return false;
    }
  };

  return (
    <main data-ui="buyer-page buyer-product-detail" className="mx-auto max-w-[1280px] space-y-6 p-4 pb-12 sm:p-6 lg:p-8">
      <nav aria-label="Đường dẫn" className="flex flex-wrap items-center gap-2 text-sm text-slate-500">
        <button type="button" onClick={onBack} className="transition hover:text-emerald-700">Trang chủ</button>
        <Icon name="chevron" size={12} />
        <button type="button" onClick={() => onSelectCategory ? onSelectCategory(detail.categorySlug) : onBack()} className="transition hover:text-emerald-700">{detail.categoryName}</button>
        <Icon name="chevron" size={12} />
        <span className="max-w-full truncate text-slate-800">{detail.productName}</span>
      </nav>

      <button type="button" onClick={onBack} className="inline-flex items-center gap-2 text-sm font-semibold text-emerald-700 hover:text-emerald-900">← Quay lại danh sách sản phẩm</button>

      <section data-ui="product-detail-hero" className="grid gap-6 rounded-2xl border border-[#dfe9e4] bg-white p-4 shadow-sm sm:p-6 lg:grid-cols-[minmax(0,1.05fr)_minmax(360px,.95fr)]">
        <div className="min-w-0">
          <div className="flex h-[320px] items-center justify-center overflow-hidden rounded-xl bg-[#edf4f1] sm:h-[440px]">
            <img src={selectedImage || primaryImage} alt={detail.productName} className="h-full w-full object-contain" onError={event => { if (event.currentTarget.src !== FALLBACK_IMG) event.currentTarget.src = FALLBACK_IMG; }} />
          </div>
          <div className="mt-3 grid grid-cols-4 gap-2 sm:grid-cols-5" aria-label="Danh sách hình ảnh sản phẩm">
            {galleryImages.map((image, index) => (
              <button key={image.imageId} type="button" onClick={() => setSelectedImage(image.imageUrl)} aria-label={`Xem ảnh ${index + 1}`} className={`h-16 overflow-hidden rounded-lg border-2 bg-[#edf4f1] transition sm:h-20 ${selectedImage === image.imageUrl ? 'border-emerald-600' : 'border-transparent hover:border-emerald-200'}`}>
                <img src={image.imageUrl} alt={image.altText || `${detail.productName} - ảnh ${index + 1}`} className="h-full w-full object-cover" />
              </button>
            ))}
          </div>
        </div>

        <div className="flex min-w-0 flex-col">
          <div className="flex flex-wrap items-center gap-2">
            <Badge tone="info">{detail.brand || 'NEXUS'}</Badge>
            <Badge tone={inStock ? 'success' : 'neutral'}>{inStock ? `Còn hàng · ${availableStock}` : 'Tạm hết hàng'}</Badge>
            {supportsAuction && <span className="rounded-full bg-amber-100 px-3 py-1 text-xs font-semibold text-amber-900">Có phiên đấu giá</span>}
          </div>
          <h1 className="mt-4 text-2xl font-extrabold leading-tight tracking-tight text-slate-900 sm:text-3xl">{detail.productName}</h1>
          <p className="mt-3 text-sm text-slate-500">{detail.categoryName}</p>

          {canBuyFixedPrice && (
            <div className="mt-5 rounded-xl bg-emerald-50 p-4 sm:p-5">
              <span className="text-xs font-bold uppercase tracking-wide text-emerald-800">{activeSku?.variantName || 'Giá bán'}</span>
              <div className="mt-1 text-3xl font-extrabold text-emerald-800">{formatVnd(displayPrice)}</div>
            </div>
          )}

          {detail.skus.length > 1 && (
            <label className="mt-5 block text-sm font-semibold text-slate-700">
              Phân loại sản phẩm
              <select value={selectedSkuId} onChange={event => { setSelectedSkuId(event.target.value); setQuantity(1); }} className="mt-2 block w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 font-normal outline-none focus:border-emerald-600 focus:ring-2 focus:ring-emerald-100">
                {detail.skus.map(sku => <option key={sku.skuId} value={sku.skuId}>{sku.variantName || 'Tiêu chuẩn'} — {formatVnd(sku.price)}</option>)}
              </select>
            </label>
          )}

          {canBuyFixedPrice && (
            <>
              <div className="mt-5 flex flex-wrap items-center justify-between gap-3">
                <label htmlFor="product-quantity" className="text-sm font-semibold text-slate-700">Số lượng</label>
                <div className="inline-grid h-11 grid-cols-[44px_56px_44px] overflow-hidden rounded-lg border border-slate-300">
                  <button type="button" aria-label="Giảm số lượng" disabled={quantity <= 1} onClick={() => setQuantity(value => Math.max(1, value - 1))} className="bg-slate-50 text-lg font-semibold text-emerald-800 hover:bg-emerald-50 disabled:opacity-40">−</button>
                  <input id="product-quantity" aria-label="Số lượng sản phẩm" type="number" min={1} max={maxOrderQty} value={quantity} onChange={event => setQuantity(Math.min(maxOrderQty, Math.max(1, Number(event.target.value) || 1)))} className="w-full border-x border-slate-200 text-center text-sm font-bold text-slate-900 outline-none" />
                  <button type="button" aria-label="Tăng số lượng" disabled={quantity >= maxOrderQty} onClick={() => setQuantity(value => Math.min(maxOrderQty, value + 1))} className="bg-slate-50 text-lg font-semibold text-emerald-800 hover:bg-emerald-50 disabled:opacity-40">+</button>
                </div>
              </div>
              <div className="mt-4">
                {renderPurchaseAction
                  ? renderPurchaseAction(activeSku?.skuId ?? '', quantity, inStock, detail.productId)
                  : onAddToCart
                    ? <div className="grid gap-3 sm:grid-cols-2">
                      <Button variant="secondary" disabled={!inStock || !activeSku} onClick={fallbackPurchaseAction}>Thêm vào giỏ hàng</Button>
                      <Button variant="primary" disabled={!inStock || !activeSku} onClick={() => {
                        if (!activeSku) return;
                        navigateToPath(`/buyer/checkout?buyNowSku=${encodeURIComponent(activeSku.skuId)}&buyNowProductId=${encodeURIComponent(detail.productId)}&buyNowQuantity=${quantity}`);
                      }}>Mua ngay</Button>
                    </div>
                    : <Button variant="secondary" disabled>Chưa kết nối giỏ hàng</Button>}
              </div>
            </>
          )}

          <section data-ui="product-detail-seller" className="mt-6 rounded-xl border border-slate-200 bg-slate-50 p-4 sm:p-5">
            <div className="flex flex-wrap items-center gap-3">
              <div className="grid h-12 w-12 shrink-0 place-items-center rounded-full bg-emerald-900 text-sm font-extrabold text-white">{detail.sellerName.slice(0, 2).toUpperCase()}</div>
              <div className="min-w-0 flex-1">
                <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Người bán</p>
                <p className="truncate font-bold text-slate-900">{detail.sellerName}</p>
                <p className="mt-1 text-xs text-slate-600">{sellerTrusted ? '✓ Shop uy tín' : 'Shop trên NEXUS'} · Uy tín {detail.sellerReputationScore}/100</p>
              </div>
              <div className="flex shrink-0 items-center gap-2">
                <button
                  type="button"
                  onClick={() => triggerOpenChat({ targetUserId: detail.sellerId || 'AUTO', roleHint: 'BUYER', contextType: 'PRODUCT', contextId: detail.productId })}
                  className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg bg-[#16835d] px-3.5 py-2 text-xs font-bold text-white shadow-xs transition hover:bg-[#0d5f45]"
                >
                  <Icon name="message" size={14} /> Chat ngay
                </button>
              </div>
            </div>
          </section>
        </div>
      </section>

      {supportsAuction && <ProductAuctionPanel productId={detail.productId} />}

      <section data-ui="product-detail-information" className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
        <div role="tablist" aria-label="Thông tin sản phẩm" className="flex overflow-x-auto border-b border-slate-200 bg-slate-50">
          {tabs.map(item => (
            <button key={item.id} id={`product-tab-${item.id}`} type="button" role="tab" aria-selected={tab === item.id} aria-controls="product-tab-panel" onClick={() => setTab(item.id)} className={`shrink-0 border-b-2 px-4 py-4 text-sm font-semibold transition sm:px-6 ${tab === item.id ? 'border-emerald-700 text-emerald-800' : 'border-transparent text-slate-500 hover:text-slate-800'}`}>
              {item.label}{item.id === 'reviews' && reviews?.totalItems ? ` (${reviews.totalItems})` : ''}
            </button>
          ))}
        </div>
        <div id="product-tab-panel" role="tabpanel" aria-labelledby={`product-tab-${tab}`} className="min-h-48 p-5 sm:p-7">
          {tab === 'description' && (
            <div className="max-w-4xl space-y-4 text-sm leading-7 text-slate-700">
              <h2 className="text-lg font-bold text-slate-900">Mô tả sản phẩm</h2>
              <p className="whitespace-pre-line">{detail.description || 'Người bán chưa cung cấp mô tả chi tiết cho sản phẩm này.'}</p>
              {attributes.length > 0 && (
                <div className="rounded-xl bg-slate-50 p-4">
                  <h3 className="font-semibold text-slate-900">Thông tin chất liệu, kích thước và biến thể</h3>
                  <dl className="mt-3 grid gap-x-8 sm:grid-cols-2">{attributes.map(([key, value]) => <div key={key} className="flex justify-between gap-4 border-b border-slate-200 py-2 text-sm"><dt className="text-slate-500">{key}</dt><dd className="text-right font-medium text-slate-800">{value}</dd></div>)}</dl>
                </div>
              )}
            </div>
          )}

          {tab === 'specifications' && (
            <div>
              <h2 className="mb-4 text-lg font-bold text-slate-900">Thông số kỹ thuật</h2>
              <dl className="grid gap-x-10 sm:grid-cols-2">
                <div className="flex justify-between gap-4 border-b border-slate-100 py-3 text-sm"><dt className="text-slate-500">Thương hiệu</dt><dd className="text-right font-semibold text-slate-800">{detail.brand || 'Chưa cập nhật'}</dd></div>
                <div className="flex justify-between gap-4 border-b border-slate-100 py-3 text-sm"><dt className="text-slate-500">Tình trạng</dt><dd className="text-right font-semibold text-slate-800">{conditionLabel(detail.conditionType)}</dd></div>
                <div className="flex justify-between gap-4 border-b border-slate-100 py-3 text-sm"><dt className="text-slate-500">Phân loại / biến thể</dt><dd className="text-right font-semibold text-slate-800">{activeSku?.variantName || 'Tiêu chuẩn'}</dd></div>
                <div className="flex justify-between gap-4 border-b border-slate-100 py-3 text-sm"><dt className="text-slate-500">Khối lượng</dt><dd className="text-right font-semibold text-slate-800">{activeSku?.weightGrams ?? detail.weightGrams ? `${activeSku?.weightGrams ?? detail.weightGrams} g` : 'Chưa cập nhật'}</dd></div>
                <div className="flex justify-between gap-4 border-b border-slate-100 py-3 text-sm"><dt className="text-slate-500">Kho hàng</dt><dd className="text-right font-semibold text-slate-800">{activeSku?.warehouseName || 'Chưa cập nhật'}</dd></div>
                <div className="flex justify-between gap-4 border-b border-slate-100 py-3 text-sm"><dt className="text-slate-500">Tồn kho khả dụng</dt><dd className="text-right font-semibold text-slate-800">{availableStock}</dd></div>
                {attributes.map(([key, value]) => <div key={key} className="flex justify-between gap-4 border-b border-slate-100 py-3 text-sm"><dt className="text-slate-500">{key}</dt><dd className="text-right font-semibold text-slate-800">{value}</dd></div>)}
              </dl>
            </div>
          )}

          {tab === 'verification' && (
            <div>
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div><h2 className="text-lg font-bold text-slate-900">Thông số kiểm định</h2><p className="mt-1 text-sm text-slate-500">Hồ sơ được cung cấp và quản lý bởi bộ phận NEXUS.</p></div>
                <Button variant="secondary" onClick={() => setTrustReload(value => value + 1)}>Làm mới</Button>
              </div>
              {trustLoading && <p role="status" className="mt-5 text-sm text-slate-600">Đang tải hồ sơ kiểm định…</p>}
              {!trustLoading && verificationError && <p role="alert" className="mt-5 rounded-lg bg-rose-50 p-4 text-sm text-rose-700">{verificationError}</p>}
              {!trustLoading && !verificationError && verifications.length === 0 && <p className="mt-5 rounded-xl border border-dashed border-slate-300 bg-slate-50 p-6 text-sm text-slate-600">Chưa có hồ sơ kiểm định được công bố cho sản phẩm này.</p>}
              {!trustLoading && !verificationError && verifications.length > 0 && <ul className="mt-5 space-y-3">{verifications.map(item => (
                <li key={item.verificationId} className="rounded-xl border border-slate-200 p-4 sm:p-5">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <h3 className="font-bold text-slate-900">{item.issuingOrganization}</h3>
                    <span className={`rounded-full px-3 py-1 text-xs font-bold ${item.result === 'AUTHENTIC' ? 'bg-emerald-100 text-emerald-800' : item.result === 'NOT_AUTHENTIC' ? 'bg-rose-100 text-rose-800' : 'bg-amber-100 text-amber-900'}`}>{verificationLabel(item.result)}</span>
                  </div>
                  <dl className="mt-3 grid gap-x-8 sm:grid-cols-2">
                    <div className="py-1 text-sm"><dt className="text-slate-500">Mã chứng nhận</dt><dd className="font-semibold text-slate-800">{item.certificateNumber}</dd></div>
                    <div className="py-1 text-sm"><dt className="text-slate-500">Ngày kiểm định</dt><dd className="font-semibold text-slate-800">{new Date(item.inspectedAt).toLocaleDateString('vi-VN')}</dd></div>
                  </dl>
                  <a href={item.documentUrl} target="_blank" rel="noreferrer" className="mt-3 inline-flex text-sm font-semibold text-emerald-800 underline">Mở giấy chứng nhận</a>
                </li>
              ))}</ul>}
            </div>
          )}

          {tab === 'reviews' && (
            <div>
              <div className="flex flex-wrap items-center gap-4">
                <div><h2 className="text-lg font-bold text-slate-900">Đánh giá từ người mua</h2><p className="mt-1 text-sm text-slate-500">Chỉ người mua có đơn hàng hoàn tất mới có thể gửi đánh giá.</p></div>
                {reviews && reviews.totalItems > 0 && <div className="rounded-xl bg-amber-50 px-4 py-3"><span className="text-xl font-extrabold text-slate-900">{reviews.averageRating.toFixed(1)}</span><span className="ml-2"><ReviewStars rating={Math.round(reviews.averageRating)} /></span><p className="mt-1 text-xs text-slate-600">{reviews.totalItems} đánh giá</p></div>}
                <Button variant="secondary" onClick={() => setTrustReload(value => value + 1)}>Làm mới</Button>
              </div>
              {trustLoading && <p role="status" className="mt-5 text-sm text-slate-600">Đang tải đánh giá…</p>}
              {!trustLoading && reviewsError && <p role="alert" className="mt-5 rounded-lg bg-rose-50 p-4 text-sm text-rose-700">{reviewsError}</p>}
              {!trustLoading && !reviewsError && reviews?.items.length === 0 && <p className="mt-5 rounded-xl border border-dashed border-slate-300 bg-slate-50 p-6 text-sm text-slate-600">Sản phẩm chưa có đánh giá từ người mua.</p>}
              {!trustLoading && !reviewsError && Boolean(reviews?.items.length) && <ol className="mt-5 divide-y divide-slate-100">{reviews?.items.map(review => (
                <li key={review.reviewId} className="py-5 first:pt-0">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div><strong className="text-sm text-slate-900">{review.reviewerName}</strong><div className="mt-1"><ReviewStars rating={review.rating} /></div></div>
                    <time className="text-xs text-slate-500">{new Date(review.createdAt).toLocaleDateString('vi-VN')}</time>
                  </div>
                  {review.reviewText && <p className="mt-3 whitespace-pre-line text-sm leading-6 text-slate-700">{review.reviewText}</p>}
                </li>
              ))}</ol>}
              {!trustLoading && !reviewsError && reviews && reviews.totalPages > 1 && <div className="mt-5 flex items-center justify-between border-t border-slate-100 pt-4">
                <button type="button" disabled={reviewPage <= 1} onClick={() => setReviewPage(page => Math.max(1, page - 1))} className="rounded-lg border border-slate-300 px-3 py-2 text-sm font-semibold text-slate-700 disabled:cursor-not-allowed disabled:opacity-40">Đánh giá trước</button>
                <span className="text-xs text-slate-500">Trang {reviews.page} / {reviews.totalPages}</span>
                <button type="button" disabled={reviewPage >= reviews.totalPages} onClick={() => setReviewPage(page => Math.min(reviews.totalPages, page + 1))} className="rounded-lg border border-slate-300 px-3 py-2 text-sm font-semibold text-slate-700 disabled:cursor-not-allowed disabled:opacity-40">Đánh giá tiếp</button>
              </div>}
            </div>
          )}
        </div>
      </section>

      {related.length > 0 && (
        <section data-ui="product-related">
          <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
            <div><h2 className="text-xl font-bold text-slate-900">Sản phẩm liên quan</h2><p className="mt-1 text-sm text-slate-500">Khám phá thêm sản phẩm cùng danh mục.</p></div>
            <button type="button" onClick={onBack} className="text-sm font-semibold text-emerald-800 hover:underline">Xem thêm sản phẩm →</button>
          </div>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {related.map(item => <BuyerProductCard key={item.productId} product={item} onViewDetail={id => onSelectProduct ? onSelectProduct(id) : onBack()} />)}
          </div>
        </section>
      )}

      {notice && <div role="status" data-ui="product-toast" className="fixed bottom-5 right-5 z-[90] flex items-center gap-3 rounded-xl border border-emerald-200 bg-white p-4 text-sm text-emerald-800 shadow-lg"><Icon name="check" size={18} /><span>{notice}</span></div>}
    </main>
  );
}
