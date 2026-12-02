import { useEffect, useState } from 'react';
import { subscribeAdminRealtime, type AdminWsStatus } from '../../../services/admin.service';

export type OrderPortal = 'admin' | 'support';

// Support has order permissions, but does not have access to the Admin stream.
export function useOperatorOrderUpdates(portal: OrderPortal, refresh: () => void) {
  const [status, setStatus] = useState<AdminWsStatus>('DISCONNECTED');
  useEffect(() => {
    if (portal === 'admin') return subscribeAdminRealtime(['orders'], refresh, setStatus);
    const update = () => { if (document.visibilityState !== 'hidden') refresh(); };
    const timer = window.setInterval(update, 30_000);
    window.addEventListener('focus', update);
    document.addEventListener('visibilitychange', update);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener('focus', update);
      document.removeEventListener('visibilitychange', update);
    };
  }, [portal, refresh]);
  return status;
}
