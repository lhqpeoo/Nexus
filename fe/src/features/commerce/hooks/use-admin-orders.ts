import { useCallback, useEffect, useRef, useState } from 'react';
import { useOperatorOrderUpdates, type OrderPortal } from './use-operator-order-updates';
import { adminOrderService } from '../services/admin-order-service';
import type { AdminOrderDetail, AdminOrderPage, AdminOrderQuery } from '../types/admin-order-types';
import { navigateToPath, useRoutePath } from '../../../components/ui/RouterShim';

const initialQuery: AdminOrderQuery = { search: '', status: 'ALL', from: '', to: '', page: 1, pageSize: 10 };

export function useAdminOrders(portal: OrderPortal = 'admin') {
  const [query, setQuery] = useState(() => portal === 'support' ? { ...initialQuery, pageSize: 20 } : initialQuery);
  const [search, setSearch] = useState('');
  const [page, setPage] = useState<AdminOrderPage>();
  const path = useRoutePath();
  const selectedId = new URLSearchParams(path.split('?')[1] ?? '').get('id') || undefined;
  const [detail, setDetail] = useState<AdminOrderDetail>();
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [revision, setRevision] = useState(0);
  const revisionTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const refresh = useCallback(() => setRevision(value => value + 1), []);

  useEffect(() => {
    const timer = setTimeout(() => setQuery(value => ({ ...value, search: search.trim(), page: 1 })), 350);
    return () => clearTimeout(timer);
  }, [search]);

  const queueRefresh = useCallback(() => {
    clearTimeout(revisionTimer.current);
    revisionTimer.current = setTimeout(refresh, 250);
  }, [refresh]);
  const wsStatus = useOperatorOrderUpdates(portal, queueRefresh);
  useEffect(() => () => clearTimeout(revisionTimer.current), []);

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setError('');
    const load = async () => {
      try {
        if (selectedId) {
          const result = await adminOrderService.detail(selectedId, controller.signal);
          if (!controller.signal.aborted) setDetail(result);
        } else {
          const result = await adminOrderService.list(query, controller.signal);
          if (!controller.signal.aborted) setPage(result);
        }
      } catch (failure) {
        if (!controller.signal.aborted) setError(failure instanceof Error ? failure.message : 'Không thể tải đơn hàng.');
      } finally {
        if (!controller.signal.aborted) setLoading(false);
      }
    };
    if (query.from && query.to && query.from > query.to) {
      setError('Ngày kết thúc phải từ ngày bắt đầu trở đi.');
      setLoading(false);
    } else void load();
    return () => controller.abort();
  }, [query, revision, selectedId]);

  const filter = (patch: Partial<AdminOrderQuery>) => setQuery(value => ({ ...value, ...patch, page: 1 }));
  const open = (id: string) => { setDetail(undefined); navigateToPath(`/${portal}/orders?id=${encodeURIComponent(id)}`); };
  const back = () => { setDetail(undefined); navigateToPath(`/${portal}/orders`, { replace: true }); };
  return { query, search, setSearch, page, detail, selectedId, loading, error, wsStatus, refresh, filter, open, back,
    setPage: (number: number) => setQuery(value => ({ ...value, page: number })) };
}
