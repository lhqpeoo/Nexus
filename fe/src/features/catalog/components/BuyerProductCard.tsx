import type { MouseEvent, ReactNode } from 'react';
import { Badge, Button } from '../../../components/common/primitives';
import { navigateToPath } from '../../../components/ui/RouterShim';
import { formatVnd } from '../../../utils/currency';
import type { ProductResponse } from '../types/catalog-types';

export interface BuyerProductCardProps {
  product: ProductResponse;
  viewMode?: 'grid' | 'list';
  onViewDetail?: (productId: string) => void;
  onSelectCategory?: (categorySlug: string) => void;
  purchaseAction?: ReactNode;
}

const fallbackImage = 'https://images.unsplash.com/photo-1603302576837-37561b2e2302?auto=format&fit=crop&w=900&q=80';

function formatConditionVi(conditionType: string): string {
  const upper = conditionType.toUpperCase();
  if (upper === 'NEW') return 'Mới';
  if (upper === 'USED') return 'Đã qua sử dụng';
  if (upper === 'LIKE_NEW') return 'Như mới';
  if (upper === 'REFURBISHED') return 'Tân trang';
  return conditionType;
}

function formatTrustVi(trustLevel: string): string {
  const upper = trustLevel.toUpperCase();
  if (upper === 'HIGH') return 'Cao';
  if (upper === 'STANDARD') return 'Tiêu chuẩn';
  if (upper === 'VERIFIED') return 'Xác thực';
  return trustLevel;
}

export function BuyerProductCard({
  product,
  onViewDetail,
  onSelectCategory,
  purchaseAction,
}: BuyerProductCardProps) {
  const brandLabel = (product.brand || product.categoryName || 'NEXUS').toUpperCase();
  const imageSrc = product.primaryImageUrl || fallbackImage;
  const productUrl = `/buyer/product/${encodeURIComponent(product.productId)}`;

  const handleNavigateDetail = (e?: MouseEvent<HTMLElement>) => {
    if (e) {
      e.stopPropagation();
      if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      e.preventDefault();
    }
    if (onViewDetail) {
      onViewDetail(product.productId);
      return;
    }
    navigateToPath(productUrl);
  };

  return (
    <article
      data-ui="catalog-card"
      onClick={() => handleNavigateDetail()}
      className="cursor-pointer [[data-ui~=buyer-shell]_[data-ui~=storefront]_&]:[border-color:#deebe5] [[data-ui~=buyer-shell]_[data-ui~=storefront]_&:hover]:[border-color:#9bcfb9] [[data-ui~=buyer-shell]_[data-ui~=storefront]_&:hover]:[box-shadow:0_8px_20px_rgba(18,103,74,.1)] [[data-ui~=catalog-grid][data-ui~=list]_&]:grid [[data-ui~=catalog-grid][data-ui~=list]_&]:[grid-template-columns:240px_1fr] min-w-[0] [background:white] [border:1px_solid_#e1e6ee] rounded-[8px] overflow-hidden [box-shadow:var(--shadow-panel)] [[data-ui~=product-related]_&]:[border-color:#dfe9e4]"
    >
      <a
        href={productUrl}
        data-ui="catalog-image"
        onClick={handleNavigateDetail}
        className="block [[data-ui~=featured-products]_&]:h-[180px] [[data-ui~=buyer-shell]_[data-ui~=storefront]_&]:[background:#f1f8f5] [[data-ui~=catalog-grid][data-ui~=list]_&]:h-[230px] h-[205px] [background:#f6f8fb] m-[10px_10px_0] rounded-[6px] relative overflow-hidden [@media(width<=1250px)]:h-[175px] [&_img]:w-[100%] [&_img]:h-[100%] [&_img]:[object-fit:cover] [[data-ui~=product-related]_&]:h-[155px]"
      >
        <img
          src={imageSrc}
          alt={product.productName}
          onError={e => {
            if (e.currentTarget.src !== fallbackImage) {
              e.currentTarget.src = fallbackImage;
            }
          }}
        />
      </a>

      <div
        data-ui="catalog-content"
        className="p-[11px_12px_12px] [&>span]:[color:#8390a5] [&>span]:text-[7px] [&_h3]:h-[32px] [&_h3]:text-[10px] [&_h3]:leading-[1.45] [&_h3]:m-[4px_0] [&_h3]:overflow-hidden [&>p]:[color:#8b97aa] [&>p]:text-[7px] [&>p]:m-[0_0_12px] [&>div:nth-of-type(1)]:flex [&>div:nth-of-type(1)]:justify-between [&>div:nth-of-type(1)]:items-center [&>div:nth-of-type(1)_small]:[color:#9aa5b5] [&>div:nth-of-type(1)_small]:text-[7px] [&>strong]:block [&>strong]:text-[14px] [&>strong]:m-[5px_0_9px] [[data-ui~=product-related]_&_h3]:h-[31px]"
      >
        <span
          onClick={e => {
            e.stopPropagation();
            onSelectCategory?.(product.categorySlug);
          }}
          className="cursor-pointer hover:text-[#16835d]"
        >
          {brandLabel} · {product.categoryName}
        </span>
        <h3 className="hover:text-[#16835d]">
          <a href={productUrl} onClick={handleNavigateDetail} className="no-underline text-inherit">
            {product.productName}
          </a>
        </h3>
        <p>
          Chính hãng · Bảo hành tiêu chuẩn
        </p>
        <div>
          <small>Giá niêm yết</small>
          <Badge tone="neutral">Tình trạng: {formatConditionVi(product.conditionType)}</Badge>
        </div>
        <strong>{formatVnd(product.basePrice)}</strong>
        <div
          data-ui="catalog-seller"
          className="[[data-ui~=buyer-shell]_[data-ui~=storefront]_&_b]:[color:var(--home-green)] flex justify-between [color:#68758a] text-[7px] mb-[10px] [&_b]:[color:#16835d]"
        >
          <span>
            {product.sellerName} <b>●</b>
          </span>
          <span>
            Điểm: {product.sellerReputationScore} · {formatTrustVi(product.sellerTrustLevel)}
          </span>
        </div>
        {purchaseAction ? (
          <div onClick={event => event.stopPropagation()} className="cursor-default">{purchaseAction}</div>
        ) : (
          <Button variant="primary" onClick={() => handleNavigateDetail()}>Xem chi tiết</Button>
        )}
      </div>
    </article>
  );
}
