import type { EditableImage } from '../hooks/use-edit-seller-product';

export interface SellerEditImageSectionProps {
  images: EditableImage[];
  onAddFiles: (files: File[]) => void;
  onRemove: (id: string) => void;
  disabled?: boolean;
}

export function SellerEditImageSection({
  images,
  onAddFiles,
  onRemove,
  disabled,
}: SellerEditImageSectionProps) {
  const full = images.length >= 5;

  return (
    <section className="space-y-3 rounded-2xl border border-slate-200/80 bg-white p-5 shadow-xs">
      <div className="flex items-center justify-between">
        <h2 className="text-sm font-bold text-slate-800">Hình ảnh sản phẩm</h2>
        <span className="text-xs text-slate-400">{images.length}/5</span>
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
        {images.map((img, idx) => (
          <div
            key={img.id}
            className="group relative aspect-square overflow-hidden rounded-xl border border-slate-200 bg-slate-50 flex items-center justify-center"
          >
            <img src={img.url} alt={img.altText} className="h-full w-full object-cover" />
            {idx === 0 && (
              <span className="absolute top-1.5 left-1.5 rounded-md bg-emerald-600/90 px-1.5 py-0.5 text-[9px] font-semibold text-white">
                Ảnh chính
              </span>
            )}
            {img.uploading ? (
              <div className="absolute inset-0 flex items-center justify-center bg-white/70 backdrop-blur-xs text-[10px] font-medium text-emerald-800">
                Đang tải…
              </div>
            ) : (
              <button
                type="button"
                disabled={disabled}
                onClick={() => onRemove(img.id)}
                className="absolute top-1.5 right-1.5 flex h-6 w-6 items-center justify-center rounded-full bg-white/90 text-sm font-bold text-rose-600 shadow-xs hover:bg-rose-50 cursor-pointer"
                title="Xóa ảnh này"
              >
                ×
              </button>
            )}
          </div>
        ))}
      </div>

      <div>
        <label
          htmlFor="edit-image-upload"
          className={`block w-full rounded-xl border-2 border-dashed border-slate-200 p-3 text-center text-xs font-medium text-slate-600 hover:border-emerald-600 hover:text-emerald-700 transition-colors cursor-pointer ${
            full || disabled ? 'opacity-50 pointer-events-none' : ''
          }`}
        >
          {full ? 'Đã đạt tối đa 5 hình ảnh' : '+ Chọn ảnh từ máy tính (JPG, PNG)'}
        </label>
        <input
          id="edit-image-upload"
          type="file"
          accept="image/jpeg,image/png"
          multiple
          disabled={full || disabled}
          onChange={e => {
            onAddFiles(Array.from(e.target.files ?? []));
            e.target.value = '';
          }}
          className="hidden"
        />
        <p className="mt-1 text-[11px] text-slate-400">Tối đa 5 ảnh, mỗi ảnh không quá 5 MB. Ảnh đầu tiên làm ảnh đại diện.</p>
      </div>
    </section>
  );
}
