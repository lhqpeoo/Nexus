import { useEffect, useState } from 'react';
import { sellerInventoryService } from '../services/seller-inventory-service';
import type { InventoryOptions, InventoryPage, InventoryQuery } from '../types/seller-inventory-types';
export function useInventoryOptions() {
  const [options, setOptions] = useState<InventoryOptions>();
  const [error, setError] = useState(''), [attempt, setAttempt] = useState(0);
  useEffect(() => {
    const controller = new AbortController(); setError('');
    void sellerInventoryService.options(controller.signal).then(value => { if (!controller.signal.aborted) setOptions(value); })
      .catch(e => { if (!controller.signal.aborted) { setOptions(undefined); setError(e instanceof Error ? e.message : 'Không tải được cấu hình kho.'); } });
    return () => controller.abort();
  }, [attempt]);
  return { options, error, retry: () => setAttempt(value => value + 1) };
}
export function useSellerInventory() {
  const [query, setQuery] = useState<InventoryQuery>({ page: 1, q: '', status: 'ALL' });
  const [data, setData] = useState<InventoryPage>(), [loading, setLoading] = useState(true), [error, setError] = useState('');
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    const controller = new AbortController(); setLoading(true); setError(''); setData(undefined);
    const timer = setTimeout(() => {
      void sellerInventoryService.list(query, controller.signal).then(value => { if (!controller.signal.aborted) setData(value); })
        .catch(e => { if (!controller.signal.aborted) setError(e instanceof Error ? e.message : 'Không tải được tồn kho.'); })
        .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    }, 300);
    return () => { clearTimeout(timer); controller.abort(); };
  }, [query, attempt]);
  return { query, setQuery, data, loading, error, revision: attempt, retry: () => setAttempt(value => value + 1) };
}
