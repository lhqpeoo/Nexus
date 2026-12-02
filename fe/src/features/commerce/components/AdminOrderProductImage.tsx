import { useState } from 'react';

export interface AdminOrderProductImageProps { imageUrl?: string | null; productName: string }

export function AdminOrderProductImage({ imageUrl, productName }: AdminOrderProductImageProps) {
  const [failedUrl, setFailedUrl] = useState<string>();
  const frame = 'flex h-20 w-20 shrink-0 items-center justify-center rounded-xl border border-slate-200 bg-slate-50';
  if (!imageUrl || failedUrl === imageUrl) {
    return <div role="img" aria-label={`${productName} — ${imageUrl ? 'Ảnh chưa tải được' : 'Chưa có ảnh'}`}
      className={`${frame} px-2 text-center text-xs text-slate-400`}>
      {imageUrl ? 'Ảnh chưa tải được' : 'Chưa có ảnh'}
    </div>;
  }
  return <div className={frame}>
    <img src={imageUrl} alt={productName} width={80} height={80} loading="lazy" decoding="async"
      onError={() => setFailedUrl(imageUrl)} className="h-full w-full rounded-xl object-contain p-1.5" />
  </div>;
}
