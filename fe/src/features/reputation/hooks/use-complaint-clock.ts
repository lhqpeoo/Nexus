import { useEffect, useState } from 'react';
import type { OrderComplaint } from '../services/order-complaint-service';

export function useComplaintClock(items?: OrderComplaint[]) {
  const [, setTick] = useState(0);
  const now = Date.now();
  const nextDeadline = Math.min(...(items ?? [])
    .flatMap(item => item.status === 'WAITING_SELLER' && item.sellerResponseDueAt ? [Date.parse(item.sellerResponseDueAt)] : [])
    .filter(deadline => deadline > now));

  useEffect(() => {
    if (!Number.isFinite(nextDeadline)) return;
    const timer = window.setTimeout(() => setTick(value => value + 1), Math.max(0, nextDeadline - Date.now() + 1));
    return () => window.clearTimeout(timer);
  }, [nextDeadline]);

  return now;
}

export function isSellerReplyOverdue(item: OrderComplaint, now: number) {
  return item.status === 'WAITING_SELLER' && item.sellerResponseDueAt !== null && Date.parse(item.sellerResponseDueAt) <= now;
}
