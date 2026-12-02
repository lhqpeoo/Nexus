import { useEffect, useRef, useState, useCallback } from 'react';
import { catalogService } from '../services/catalog-service';
import { sellerProductService } from '../services/seller-product-service';
import type { CategoryResponse } from '../types/catalog-types';
import type {
  EditProductFormData,
  EditProductFormErrors,
  SellerProductDetailData,
} from '../types/seller-product-types';

export interface EditableImage {
  id: string;
  url: string;
  altText: string;
  uploading?: boolean;
  error?: string;
}

export function useEditSellerProduct(
  productId: string,
  onUpdated?: (product: SellerProductDetailData) => void
) {
  const [product, setProduct] = useState<SellerProductDetailData | null>(null);
  const [categories, setCategories] = useState<CategoryResponse[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [errors, setErrors] = useState<EditProductFormErrors>({});
  const [images, setImages] = useState<EditableImage[]>([]);

  const [form, setForm] = useState<EditProductFormData>({
    productName: '',
    description: '',
    categoryId: '',
    conditionType: 'NEW',
    basePrice: '',
    brand: '',
    weightGrams: '',
    status: 'ACTIVE',
    images: [],
  });

  const alive = useRef(true);
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);

  useEffect(() => {
    if (!productId) return;
    const controller = new AbortController();
    setLoading(true);
    setError('');

    Promise.all([
      sellerProductService.getDetail(productId, controller.signal),
      catalogService.getCategories(controller.signal),
    ])
      .then(([detail, catsRes]) => {
        if (!alive.current || controller.signal.aborted) return;
        setProduct(detail);
        setCategories(catsRes.data);

        setForm({
          productName: detail.productName,
          description: detail.description || '',
          categoryId: detail.categoryId,
          conditionType: (detail.conditionType as any) || 'NEW',
          basePrice: detail.basePrice,
          brand: detail.brand || '',
          weightGrams: detail.weightGrams ? String(detail.weightGrams) : '500',
          status: (detail.status as any) || 'ACTIVE',
          images: detail.images.map(img => ({ imageUrl: img.imageUrl, altText: img.altText })),
        });

        setImages(
          detail.images.map((img, i) => ({
            id: img.imageId || `img-${i}`,
            url: img.imageUrl,
            altText: img.altText || detail.productName,
          }))
        );
      })
      .catch(e => {
        if (!alive.current || controller.signal.aborted) return;
        setError(e instanceof Error ? e.message : 'Không tải được thông tin sản phẩm.');
      })
      .finally(() => {
        if (alive.current && !controller.signal.aborted) {
          setLoading(false);
        }
      });

    return () => controller.abort();
  }, [productId]);

  const change = useCallback((field: keyof EditProductFormData, value: any) => {
    setForm(prev => ({ ...prev, [field]: value }));
    setErrors(prev => ({ ...prev, [field]: undefined }));
    setError('');
  }, []);

  const addImageFiles = useCallback(async (files: File[]) => {
    if (!files.length) return;
    const availableSlots = 5 - images.length;
    if (availableSlots <= 0) {
      setError('Chỉ được tải tối đa 5 hình ảnh.');
      return;
    }

    const validFiles = files.slice(0, availableSlots);
    for (const file of validFiles) {
      if (!['image/jpeg', 'image/png'].includes(file.type)) {
        setError('Vui lòng chọn ảnh JPG hoặc PNG.');
        continue;
      }
      if (file.size > 5 * 1024 * 1024) {
        setError('Kích thước ảnh tối đa 5 MB.');
        continue;
      }

      const tempId = crypto.randomUUID();
      const previewUrl = URL.createObjectURL(file);

      setImages(prev => [
        ...prev,
        { id: tempId, url: previewUrl, altText: file.name, uploading: true },
      ]);

      try {
        const uploadRes = await sellerProductService.uploadImage(file);
        setImages(prev =>
          prev.map(img =>
            img.id === tempId
              ? { ...img, url: uploadRes.imageUrl, uploading: false }
              : img
          )
        );
      } catch (err) {
        setImages(prev =>
          prev.map(img =>
            img.id === tempId
              ? { ...img, uploading: false, error: 'Tải ảnh thất bại' }
              : img
          )
        );
      }
    }
  }, [images.length]);

  const removeImage = useCallback((id: string) => {
    setImages(prev => prev.filter(img => img.id !== id));
  }, []);

  const validate = (): boolean => {
    const errs: EditProductFormErrors = {};
    if (!form.productName.trim() || form.productName.trim().length < 3) {
      errs.productName = 'Tên sản phẩm cần ít nhất 3 ký tự.';
    }
    if (!form.categoryId) {
      errs.categoryId = 'Vui lòng chọn danh mục.';
    }
    if (!form.description.trim()) {
      errs.description = 'Vui lòng nhập mô tả sản phẩm.';
    }
    const priceNum = parseInt(form.basePrice.replace(/\D/g, ''), 10);
    if (isNaN(priceNum) || priceNum <= 0) {
      errs.basePrice = 'Giá bán phải lớn hơn 0 VND.';
    }
    setErrors(errs);
    return Object.keys(errs).length === 0;
  };

  const save = async (): Promise<boolean> => {
    if (!validate()) {
      setError('Vui lòng kiểm tra lại các trường thông tin.');
      return false;
    }

    const uploadingImg = images.some(img => img.uploading);
    if (uploadingImg) {
      setError('Vui lòng chờ ảnh tải lên hoàn tất.');
      return false;
    }

    setSaving(true);
    setError('');

    try {
      const payload = {
        productName: form.productName.trim(),
        description: form.description.trim(),
        categoryId: form.categoryId,
        conditionType: form.conditionType,
        basePrice: form.basePrice.replace(/\D/g, ''),
        brand: form.brand.trim() || undefined,
        weightGrams: form.weightGrams ? parseInt(form.weightGrams, 10) : undefined,
        status: form.status,
        images: images
          .filter(img => !img.error && !img.uploading)
          .map(img => ({ imageUrl: img.url, altText: form.productName.trim() })),
      };

      const updated = await sellerProductService.update(productId, payload);
      if (onUpdated) onUpdated(updated);
      return true;
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không thể lưu thay đổi sản phẩm.');
      return false;
    } finally {
      setSaving(false);
    }
  };

  return {
    product,
    categories,
    form,
    images,
    loading,
    saving,
    error,
    errors,
    change,
    addImageFiles,
    removeImage,
    save,
  };
}
