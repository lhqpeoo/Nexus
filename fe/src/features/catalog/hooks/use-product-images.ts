import { useEffect, useRef, useState } from 'react';
import { sellerProductService } from '../services/seller-product-service';

export interface ProductImageDraft { id: string; url: string; name: string; status: 'uploading' | 'ready' | 'error'; file?: File; error?: string }

export function validateProductImageFile(file: Pick<File, 'type' | 'size'>): string | null {
  if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) return 'Chọn ảnh JPG, PNG hoặc WebP.';
  if (!file.size || file.size > 5 * 1024 * 1024) return 'Mỗi ảnh có dung lượng tối đa 5 MB và không được trống.';
  return null;
}

export function validateProductImageUrl(value: string): string | null {
  try {
    const url = new URL(value.trim());
    return url.protocol === 'https:' && value.trim().length <= 1000 ? value.trim() : null;
  } catch { return null; }
}

export function useProductImages(maxImages: number) {
  const [images, setImages] = useState<ProductImageDraft[]>([]);
  const [imageError, setImageError] = useState('');
  const alive = useRef(true);
  const currentImages = useRef<ProductImageDraft[]>([]);
  const requests = useRef(new Map<string, AbortController>());
  const previews = useRef(new Map<string, string>());
  useEffect(() => {
    alive.current = true;
    return () => { alive.current = false; requests.current.forEach(controller => controller.abort()); requests.current.clear(); previews.current.forEach(url => URL.revokeObjectURL(url)); previews.current.clear(); };
  }, []);

  function update(change: (current: ProductImageDraft[]) => ProductImageDraft[]) {
    currentImages.current = change(currentImages.current); setImages(currentImages.current);
  }
  async function upload(image: ProductImageDraft) {
    if (!image.file || requests.current.has(image.id)) return;
    const controller = new AbortController(); requests.current.set(image.id, controller);
    update(current => current.map(item => item.id === image.id ? { ...item, status: 'uploading', error: undefined } : item));
    try {
      const result = await sellerProductService.uploadImage(image.file, controller.signal);
      if (!alive.current || controller.signal.aborted) return;
      const url = validateProductImageUrl(result.imageUrl);
      if (!url) throw new Error('Máy chủ chưa trả về URL ảnh online hợp lệ. Vui lòng kiểm tra cấu hình Cloudinary.');
      update(current => current.map(item => item.id === image.id ? { ...item, url, status: 'ready', file: undefined } : item));
      const preview = previews.current.get(image.id);
      if (preview) URL.revokeObjectURL(preview);
      previews.current.delete(image.id);
    } catch (error) {
      if (alive.current && !controller.signal.aborted) update(current => current.map(item => item.id === image.id ? { ...item, status: 'error', error: error instanceof Error ? error.message : 'Không tải được ảnh.' } : item));
    } finally { requests.current.delete(image.id); }
  }
  function addFiles(files: File[]) {
    setImageError('');
    if (!files.length) return;
    if (currentImages.current.length + files.length > maxImages) { setImageError(`Chỉ thêm tối đa ${maxImages} ảnh.`); return; }
    const error = files.map(validateProductImageFile).find(Boolean);
    if (error) { setImageError(error); return; }
    const selected: ProductImageDraft[] = files.map(file => {
      const id = crypto.randomUUID(); const url = URL.createObjectURL(file); previews.current.set(id, url);
      return { id, url, name: file.name, status: 'uploading', file };
    });
    update(current => [...current, ...selected]);
    selected.forEach(image => { void upload(image); });
  }

  function remove(id: string) {
    requests.current.get(id)?.abort(); requests.current.delete(id);
    const preview = previews.current.get(id); if (preview) URL.revokeObjectURL(preview); previews.current.delete(id);
    update(current => current.filter(image => image.id !== id)); setImageError('');
  }
  function retry(id: string) { const image = currentImages.current.find(item => item.id === id); if (image) void upload(image); }
  return { images, imageError, addFiles, remove, retry, maxImages,
    uploading: images.some(image => image.status === 'uploading'), hasFailedImages: images.some(image => image.status === 'error'),
    canSubmit: () => currentImages.current.every(image => image.status === 'ready') };
}
