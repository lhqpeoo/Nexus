import { useEffect, useState } from 'react';
import { sellerProductService } from '../services/seller-product-service';
import type { SellerProductPageData } from '../types/seller-product-types';
export function useSellerProducts() {
  const [query, setQuery] = useState({ page: 1, q: '', status: 'ALL' });
  const [data, setData] = useState<SellerProductPageData>();
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    const controller = new AbortController(); setLoading(true); setError(''); setData(undefined);
    const timer = setTimeout(() => {
      void sellerProductService.list(query, controller.signal).then(result => {
        if (!controller.signal.aborted) setData(result);
      }).catch(e => { if (!controller.signal.aborted) setError(e instanceof Error ? e.message : 'Không tải được sản phẩm.'); })
        .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    }, 300);
    return () => { clearTimeout(timer); controller.abort(); };
  }, [query, attempt]);
  return { query, setQuery, data, loading, error, retry: () => setAttempt(n => n + 1) };
}
