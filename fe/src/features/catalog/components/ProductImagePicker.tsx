import { Icon } from '../../../components/common/primitives';
import type { useProductImages } from '../hooks/use-product-images';
export interface ProductImagePickerProps { imagePicker: ReturnType<typeof useProductImages> }
export function ProductImagePicker({ imagePicker }: ProductImagePickerProps) {
  const { images, imageError, addFiles, retry, remove, maxImages } = imagePicker;
  const full = images.length >= maxImages;
  return <section className="space-y-4 rounded-xl border border-emerald-900/10 bg-white p-5">
    <div className="flex items-center justify-between"><h2 className="text-base font-bold">Ảnh sản phẩm</h2><span className="text-xs text-slate-500">{images.length}/{maxImages}</span></div>
    {!images.length && <div className="flex aspect-square flex-col items-center justify-center gap-3 rounded-lg border-2 border-dashed border-slate-200 bg-slate-50 text-slate-400"><Icon name="box" size={32} /><span className="text-sm">Chưa có ảnh</span></div>}
    {images.length > 0 && <div className="grid grid-cols-2 gap-3">{images.map((image, index) => <figure key={image.id} className="min-w-0 space-y-2">
      <div className="relative aspect-square overflow-hidden rounded-lg border border-slate-200 bg-slate-50">
        <img src={image.url} alt={image.name} referrerPolicy="no-referrer" className="h-full w-full object-contain" />
        <button type="button" onClick={() => remove(image.id)} aria-label={`Xóa ảnh ${index + 1}`} className="absolute right-1 top-1 flex h-7 w-7 items-center justify-center rounded-full bg-white text-lg text-red-700 shadow-sm hover:bg-red-50">×</button>
      </div>
      <figcaption className="space-y-1 text-[11px] text-slate-500"><p className="truncate" title={image.name}>{image.name}</p><p>{index === 0 ? 'Ảnh đại diện · ' : ''}{image.status === 'uploading' ? 'Đang tải lên…' : image.status === 'error' ? 'Tải ảnh thất bại' : 'Sẵn sàng lưu'}</p>
        {image.status === 'error' && <><p role="alert" className="text-red-700">{image.error}</p><button type="button" onClick={() => retry(image.id)} className="font-semibold text-emerald-700 underline">Tải lại</button></>}
      </figcaption>
    </figure>)}</div>}
    <div>
      <label htmlFor="product-image-files" className="mb-2 block text-sm font-semibold text-emerald-800">Chọn ảnh từ máy</label>
      <input id="product-image-files" type="file" accept="image/jpeg,image/png,image/webp" multiple disabled={full} aria-describedby="product-image-files-help" onChange={event => { addFiles(Array.from(event.target.files ?? [])); event.target.value = ''; }} className="block w-full text-xs text-slate-500 file:mr-2 file:rounded-lg file:border-0 file:bg-emerald-50 file:px-3 file:py-2.5 file:font-semibold file:text-emerald-800 hover:file:bg-emerald-100 disabled:opacity-50" />
      <p id="product-image-files-help" className="mt-2 text-xs leading-5 text-slate-500">JPG, PNG, WebP · Tối đa 5 MB/ảnh. Ảnh tự tải lên khi bạn chọn.</p>
    </div>
    <p className="text-xs leading-5 text-slate-500">Chọn tối đa {maxImages} ảnh. Ảnh đầu tiên là ảnh đại diện.</p>
    {imageError && <p role="alert" className="text-xs text-red-700">{imageError}</p>}
  </section>;
}
