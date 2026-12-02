import { useCallback, useEffect, useRef, useState } from 'react';
import { sellerNotificationService } from '../services/seller-notification-service';
import { safeNotificationLink, type NotificationPage, type NotificationPreference, type NotificationQuery, type NotificationSettings, type SellerNotification } from '../types/seller-notification-types';
import { navigateToPath } from '../../../components/ui/RouterShim';

export function useSellerNotifications(version?: string, onChanged?: () => void) {
  const [query, setQuery] = useState<NotificationQuery>({ page: 1, q: '', group: 'ALL', read: 'ALL' });
  const [data, setData] = useState<NotificationPage>();
  const [loading, setLoading] = useState(true), [error, setError] = useState('');
  const [actionError, setActionError] = useState(''), [notice, setNotice] = useState('');
  const [selected, setSelected] = useState<SellerNotification>();
  const [settings, setSettings] = useState<NotificationSettings>();
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [busy, setBusy] = useState(false), [attempt, setAttempt] = useState(0);
  const locked = useRef(false), action = useRef<AbortController | null>(null), alive = useRef(true);
  useEffect(() => { alive.current = true; return () => { alive.current = false; action.current?.abort(); }; }, []);
  const refresh = useCallback(() => setAttempt(v => v + 1), []);
  useEffect(() => {
    const controller = new AbortController();
    setLoading(true); setError('');
    const timer = setTimeout(() => {
      void sellerNotificationService.list(query, controller.signal).then(value => {
        if (!controller.signal.aborted) setData(value);
      }).catch(e => { if (!controller.signal.aborted) { setData(undefined); setError(e instanceof Error ? e.message : 'Không tải được thông báo.'); } })
        .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    }, 300);
    return () => { clearTimeout(timer); controller.abort(); };
  }, [query, version, attempt]);
  async function mutate(work: () => Promise<void>) {
    if (locked.current) return;
    locked.current = true; setBusy(true); setActionError(''); setNotice('');
    try { await work(); } catch (e) { if (alive.current) setActionError(e instanceof Error ? e.message : 'Thao tác thất bại. Vui lòng thử lại.'); }
    finally { locked.current = false; if (alive.current) setBusy(false); }
  }
  function changed(message: string) { if (alive.current) { setNotice(message); refresh(); onChanged?.(); } }
  const open = (id: string) => mutate(async () => {
    action.current?.abort(); const controller = new AbortController(); action.current = controller;
    const item = await sellerNotificationService.detail(id, controller.signal);
    if (!item.readAt) await sellerNotificationService.read(id);
    const complaintPath = item.notificationType === 'OrderComplaintForwarded' && safeNotificationLink(item.relatedUrl);
    if (alive.current && complaintPath) {
      changed('');
      navigateToPath(complaintPath);
      return;
    }
    if (alive.current) { setSelected({ ...item, readAt: item.readAt ?? new Date().toISOString() }); changed(''); }
  });
  const markAll = () => mutate(async () => { await sellerNotificationService.read(); changed(''); });
  const openSettings = () => mutate(async () => {
    action.current?.abort(); const controller = new AbortController(); action.current = controller;
    const value = await sellerNotificationService.settings(controller.signal);
    if (alive.current) { setSettings(value); setSettingsOpen(true); }
  });
  const saveSettings = (preferences: NotificationPreference[]) => mutate(async () => {
    const value = await sellerNotificationService.saveSettings(preferences);
    if (alive.current) { setSettings(value); setSettingsOpen(false); changed('Đã lưu tùy chọn nhận thông báo.'); }
  });
  return { query, setQuery, data, loading, error, actionError, notice, selected, setSelected, settings, settingsOpen,
    setSettingsOpen, busy, open, markAll, openSettings, saveSettings, refresh };
}
