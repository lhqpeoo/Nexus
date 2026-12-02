import { useState } from 'react';
import { Icon } from '../../../components/common/primitives';
import { Link } from '../../../components/ui/RouterShim';
import { formatVnd } from '../../../utils/currency';
import type { BuyerOrderItem } from '../types/checkout-types';

export function BuyerOrderProductRow({ item, sellerName, linkToProduct = true }: { item: BuyerOrderItem; sellerName?: string; linkToProduct?: boolean }) {
  const [failedImage, setFailedImage] = useState<string>();
  const image = item.imageUrl;
  const rowClass = 'flex items-center gap-3 rounded-md px-2 py-2 sm:gap-4';
  const content = (
    <>
      <span className="flex size-14 shrink-0 items-center justify-center overflow-hidden rounded-md bg-white text-slate-400 ring-1 ring-slate-200/70 sm:size-16">
        {image && image !== failedImage ? (
          <img src={image} alt="" loading="lazy" className="size-full object-contain" onError={() => setFailedImage(image)} />
        ) : <Icon name="box" size={21} />}
      </span>
      <div className="min-w-0 flex-1">
        <p className={`break-words text-sm font-semibold ${item.productId ? 'text-emerald-800' : 'text-slate-800'}`}>{item.productName}</p>
        {sellerName && <p className="mt-1 break-words text-xs text-slate-500">{sellerName}</p>}
        <p className="mt-1 text-xs text-slate-600">Số lượng {item.quantity} · Đơn giá {formatVnd(item.unitPrice)}</p>
      </div>
      <div className="shrink-0 text-right">
        <span className="block text-xs text-slate-500">Thành tiền</span>
        <strong className="text-sm text-slate-800">{formatVnd(item.lineSubtotal ?? item.unitPrice * item.quantity)}</strong>
      </div>
    </>
  );

  return linkToProduct && item.productId ? (
    <Link to={`/buyer/product/${encodeURIComponent(item.productId)}`} aria-label={`Xem sản phẩm ${item.productName}`}
      className={`${rowClass} transition-colors hover:bg-emerald-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-600`}>
      {content}
    </Link>
  ) : <div className={rowClass}>{content}</div>;
}
