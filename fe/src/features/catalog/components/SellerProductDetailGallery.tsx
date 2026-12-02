import { useState } from 'react';
import type { SellerProductImage } from '../types/seller-product-types';

export interface SellerProductDetailGalleryProps {
  images: SellerProductImage[];
  fallbackUrl?: string | null;
  productName: string;
}

const DEFAULT_FALLBACK = 'https://images.unsplash.com/photo-1523275335684-37898b6baf30?auto=format&fit=crop&w=800&q=80';

export function SellerProductDetailGallery({
  images,
  fallbackUrl,
  productName,
}: SellerProductDetailGalleryProps) {
  const [selectedIdx, setSelectedIdx] = useState(0);

  const activeUrl = images[selectedIdx]?.imageUrl || fallbackUrl || DEFAULT_FALLBACK;

  return (
    <div className="space-y-3">
      <div className="relative aspect-square w-full overflow-hidden rounded-2xl border border-slate-200/80 bg-slate-50 flex items-center justify-center shadow-xs">
        <img
          src={activeUrl}
          alt={productName}
          className="h-full w-full object-cover transition-all duration-300"
          onError={e => {
            if (e.currentTarget.src !== DEFAULT_FALLBACK) {
              e.currentTarget.src = DEFAULT_FALLBACK;
            }
          }}
        />
        {images[selectedIdx]?.isPrimary && (
          <span className="absolute top-3 left-3 rounded-md bg-emerald-600/90 px-2 py-0.5 text-[10px] font-semibold text-white backdrop-blur-xs">
            Ảnh đại diện
          </span>
        )}
      </div>

      {images.length > 1 && (
        <div className="flex gap-2 overflow-x-auto pb-1">
          {images.map((img, idx) => (
            <button
              key={img.imageId || idx}
              type="button"
              onClick={() => setSelectedIdx(idx)}
              className={`relative h-16 w-16 shrink-0 overflow-hidden rounded-xl border-2 transition-all cursor-pointer ${
                selectedIdx === idx
                  ? 'border-emerald-600 ring-2 ring-emerald-600/20 shadow-xs'
                  : 'border-slate-200 hover:border-slate-400 opacity-70 hover:opacity-100'
              }`}
            >
              <img
                src={img.imageUrl}
                alt={img.altText || `${productName} ${idx + 1}`}
                className="h-full w-full object-cover"
                onError={e => {
                  if (e.currentTarget.src !== DEFAULT_FALLBACK) {
                    e.currentTarget.src = DEFAULT_FALLBACK;
                  }
                }}
              />
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
