import { useEffect, useRef, useState } from 'react';
import { ApiError } from '../../../api/api-client';
import { catalogService } from '../services/catalog-service';
import { sellerProductService } from '../services/seller-product-service';
import { emptyProductForm, productPayload, validateProductForm } from '../services/seller-product-validation';
import { useProductImages } from './use-product-images';
import type { CategoryResponse } from '../types/catalog-types';
import type { CreatedSellerProduct, ProductFormErrors, SellerProductFormData, SellerProductOptions } from '../types/seller-product-types';
export function useCreateSellerProduct(onCreated: (product: CreatedSellerProduct) => void) {
  const [form, setForm] = useState({ ...emptyProductForm });
  const [categories, setCategories] = useState<CategoryResponse[]>([]);
  const [options, setOptions] = useState<SellerProductOptions>();
  const imagePicker = useProductImages(options?.maxImages ?? 5);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [attempt, setAttempt] = useState(0);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');
  const [errors, setErrors] = useState<ProductFormErrors>({});
  const busy = useRef(false);
  const alive = useRef(true);
  const request = useRef({ payload: '', key: '' });
  useEffect(() => { alive.current = true; return () => { alive.current = false; }; }, []);
  useEffect(() => {
    const controller = new AbortController();
    setLoading(true); setLoadError('');
    void Promise.all([catalogService.getCategories(controller.signal), sellerProductService.options(controller.signal)])
      .then(([tree, data]) => {
        if (controller.signal.aborted) return;
        setCategories(tree.data); setOptions(data);
        if (data.warehouses.length === 1) setForm(f => ({ ...f, warehouseId: data.warehouses[0].warehouseId }));
      }).catch(e => { if (!controller.signal.aborted) setLoadError(e instanceof Error ? e.message : 'Không tải được danh mục và kho hàng.'); })
      .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [attempt]);
  function change(field: keyof SellerProductFormData, value: string) {
    setForm(f => ({ ...f, [field]: value })); setErrors(e => ({ ...e, [field]: undefined })); setError('');
  }
  async function submit(status: 'ACTIVE' | 'DRAFT') {
    if (busy.current || loading || loadError || !options) return;
    if (!imagePicker.canSubmit()) { setError('Vui lòng đợi tải ảnh hoàn tất. Nếu có ảnh lỗi, hãy bấm Tải lại hoặc xóa ảnh đó.'); return; }
    const invalid = validateProductForm(form, status); setErrors(invalid); setError('');
    if (Object.keys(invalid).length) { setError('Vui lòng kiểm tra các trường được đánh dấu.'); return; }
    const payload = { ...productPayload(form, status), images: imagePicker.images.map(image => ({ imageUrl: image.url, altText: form.productName.trim() })) };
    const serialized = JSON.stringify(payload);
    if (request.current.payload !== serialized) request.current = { payload: serialized, key: crypto.randomUUID() };
    busy.current = true; setPending(true);
    try { const created = await sellerProductService.create(payload, request.current.key); if (alive.current) onCreated(created); }
    catch (e) {
      if (!alive.current) return;
      setError(e instanceof Error ? e.message : 'Không thể tạo sản phẩm. Vui lòng thử lại.');
      if (e instanceof ApiError && e.errors) setErrors(Object.fromEntries(e.errors.map(item => [item.field, item.message])));
    } finally { busy.current = false; if (alive.current) setPending(false); }
  }
  return { form, change, categories, options, loading, loadError, pending, error, errors, submit, imagePicker, retry: () => setAttempt(n => n + 1) };
}
