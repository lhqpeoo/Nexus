import { useCallback, useEffect, useState } from 'react';
import { streamSellerNotifications } from '../services/seller-notification-service';
import type { NotificationSummary } from '../types/seller-notification-types';

export function useSellerNotificationSummary(sellerId?: string) {
  const [summary, setSummary] = useState<NotificationSummary>();
  const [connected, setConnected] = useState(false);
  const [error, setError] = useState('');
  const [attempt, setAttempt] = useState(0);
  const refresh = useCallback(() => setAttempt(value => value + 1), []);
  useEffect(() => {
    setSummary(undefined); setConnected(false); setError('');
    if (!sellerId) return;
    const controller = new AbortController();
    const update = (value: NotificationSummary) => { if (!controller.signal.aborted) { setSummary(value); setError(''); } };
    void streamSellerNotifications(controller.signal, update, value => { if (!controller.signal.aborted) setConnected(value); })
      .catch(e => { if (!controller.signal.aborted) { setConnected(false); setError(e instanceof Error ? e.message : 'Không nhận được thông báo.'); } });
    return () => controller.abort();
  }, [sellerId, attempt]);
  return { summary, connected, error, refresh };
}
