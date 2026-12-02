import { useCallback, useEffect, useState } from 'react';
import { sellerInventoryService } from '../services/seller-inventory-service';
import type { InventoryItem, MovementPage } from '../types/seller-inventory-types';
export function useSellerInventoryDetail(id: string) {
  const [item, setItem] = useState<InventoryItem>(), [movements, setMovements] = useState<MovementPage>();
  const [loading, setLoading] = useState(true), [error, setError] = useState('');
  const [ledgerLoading, setLedgerLoading] = useState(true), [ledgerError, setLedgerError] = useState('');
  const [page, setPage] = useState(1), [attempt, setAttempt] = useState(0);
  const refresh = useCallback(() => { setPage(1); setAttempt(value => value + 1); }, []);
  useEffect(() => { setPage(1); }, [id]);
  useEffect(() => {
    const controller = new AbortController(); setLoading(true); setError(''); setItem(undefined);
    void sellerInventoryService.detail(id, controller.signal).then(value => { if (!controller.signal.aborted) setItem(value); })
      .catch(e => { if (!controller.signal.aborted) setError(e instanceof Error ? e.message : 'Không tải được chi tiết kho.'); })
      .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [id, attempt]);
  useEffect(() => {
    const controller = new AbortController(); setLedgerLoading(true); setLedgerError(''); setMovements(undefined);
    void sellerInventoryService.movements(id, page, controller.signal).then(value => { if (!controller.signal.aborted) setMovements(value); })
      .catch(e => { if (!controller.signal.aborted) setLedgerError(e instanceof Error ? e.message : 'Không tải được lịch sử kho.'); })
      .finally(() => { if (!controller.signal.aborted) setLedgerLoading(false); });
    return () => controller.abort();
  }, [id, page, attempt]);
  return { item, movements, loading, error, ledgerLoading, ledgerError, page, setPage, refresh };
}
