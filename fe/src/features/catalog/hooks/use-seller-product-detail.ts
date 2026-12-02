import { useEffect, useState, useCallback } from 'react';
import { sellerProductService } from '../services/seller-product-service';
import type { SellerProductDetailData, UpdateSellerProductInput } from '../types/seller-product-types';

export function useSellerProductDetail(productId: string) {
  const [data, setData] = useState<SellerProductDetailData | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string>('');
  const [actionPending, setActionPending] = useState<boolean>(false);
  const [attempt, setAttempt] = useState<number>(0);

  useEffect(() => {
    if (!productId) {
      setError('Thiếu mã sản phẩm.');
      setLoading(false);
      return;
    }

    const controller = new AbortController();
    setLoading(true);
    setError('');

    sellerProductService
      .getDetail(productId, controller.signal)
      .then(res => {
        if (!controller.signal.aborted) {
          setData(res);
        }
      })
      .catch(e => {
        if (!controller.signal.aborted) {
          setError(e instanceof Error ? e.message : 'Không tải được chi tiết sản phẩm.');
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) {
          setLoading(false);
        }
      });

    return () => controller.abort();
  }, [productId, attempt]);

  const reload = useCallback(() => {
    setAttempt(n => n + 1);
  }, []);

  const toggleStatus = useCallback(async (newStatus: 'ACTIVE' | 'INACTIVE' | 'DRAFT') => {
    if (!productId) return;
    setActionPending(true);
    try {
      await sellerProductService.updateStatus(productId, newStatus);
      setData(prev => (prev ? { ...prev, status: newStatus } : null));
      return true;
    } catch (e) {
      const msg = e instanceof Error ? e.message : 'Không thể cập nhật trạng thái.';
      alert(msg);
      return false;
    } finally {
      setActionPending(false);
    }
  }, [productId]);

  const removeProduct = useCallback(async () => {
    if (!productId) return false;
    setActionPending(true);
    try {
      await sellerProductService.delete(productId);
      return true;
    } catch (e) {
      const msg = e instanceof Error ? e.message : 'Không thể xóa sản phẩm.';
      alert(msg);
      return false;
    } finally {
      setActionPending(false);
    }
  }, [productId]);

  const updateProduct = useCallback(async (input: UpdateSellerProductInput) => {
    if (!productId) return null;
    setActionPending(true);
    try {
      const updated = await sellerProductService.update(productId, input);
      setData(updated);
      return updated;
    } catch (e) {
      const msg = e instanceof Error ? e.message : 'Không thể cập nhật thông tin sản phẩm.';
      throw new Error(msg);
    } finally {
      setActionPending(false);
    }
  }, [productId]);

  return {
    data,
    loading,
    error,
    actionPending,
    reload,
    toggleStatus,
    removeProduct,
    updateProduct,
  };
}
