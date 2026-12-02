import { useState, type ReactNode } from 'react';
import type { InventoryItem } from '../types/seller-inventory-types';

export interface InventoryProductIdentityProps {
  item: Pick<InventoryItem, 'productName' | 'variantName' | 'skuCode' | 'imageUrl'>;
  compact?: boolean;
  children?: ReactNode;
}

export function InventoryProductIdentity({ item, compact = false, children }: InventoryProductIdentityProps) {
  const [failedImage, setFailedImage] = useState<string | null>(null);
  const shortCode = item.skuCode.length > 24 ? `${item.skuCode.slice(0, 12)}…${item.skuCode.slice(-4)}` : item.skuCode;
  return <div className={compact ? 'grid min-w-0 grid-cols-[112px_minmax(0,1fr)] items-start gap-4' : 'min-w-0 max-w-64 space-y-3'}>
    <div className="w-28 space-y-2">
    {item.imageUrl && failedImage !== item.imageUrl
      ? <img src={item.imageUrl} alt={item.productName} loading="lazy" decoding="async" onError={() => setFailedImage(item.imageUrl)}
        className="h-28 w-28 rounded-xl border border-slate-100 bg-slate-50/50 object-contain p-1.5" />
      : <div className="flex h-28 w-28 items-center justify-center rounded-xl border border-dashed border-slate-200 bg-slate-50 text-center text-xs text-slate-400">{item.imageUrl ? 'Ảnh chưa tải được' : 'Chưa có ảnh'}</div>}
    <details className="group/code text-center text-[10px] text-slate-400">
      <summary title={item.skuCode} className="cursor-pointer list-none rounded py-1 focus-visible:outline-2 focus-visible:outline-emerald-600 [&::-webkit-details-marker]:hidden">
        <span className="block text-[9px] font-medium uppercase tracking-wider">Mã hàng</span>
        <span className="mt-1 inline-flex items-center gap-1 font-mono text-slate-500 hover:text-emerald-700">{shortCode}<span aria-hidden="true" className="font-sans text-emerald-600 group-open/code:rotate-180">⌄</span></span>
      </summary>
      <code className="mt-1 block break-all rounded-lg bg-slate-50 p-2 leading-5 text-slate-600">{item.skuCode}</code>
    </details>
    </div>
    <div className="min-w-0 space-y-2 pt-1">
      <h3 className="break-words text-[15px] font-semibold leading-6 text-slate-800">{item.productName}</h3>
      {item.variantName && <p className="text-xs leading-5 text-slate-400">{item.variantName}</p>}
      {children}
    </div>
  </div>;
}
