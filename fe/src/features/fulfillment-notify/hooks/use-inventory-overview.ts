import { useEffect, useState } from 'react';
import { sellerInventoryService } from '../services/seller-inventory-service';
import type { InventoryOverview } from '../types/seller-inventory-types';
export function useInventoryOverview() {
  const [data, setData] = useState<InventoryOverview>(), [loading, setLoading] = useState(true), [error, setError] = useState('');
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    const controller = new AbortController(); setLoading(true); setError('');
    void sellerInventoryService.overview(controller.signal).then(value => { if (!controller.signal.aborted) setData(value); })
      .catch(e => { if (!controller.signal.aborted) { setData(undefined); setError(e instanceof Error ? e.message : 'Không tải được thống kê kho.'); } })
      .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [attempt]);
  return { data, loading, error, retry: () => setAttempt(value => value + 1) };
}
