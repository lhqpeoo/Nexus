import { useEffect, useState } from 'react';
import { useDebounce } from '../../../hooks/use-debounce';
import { adminNotificationService, type AdminNotificationRecipient } from '../services/admin-notification-service';

interface AdminNotificationRecipientPickerProps {
  value: AdminNotificationRecipient | null;
  onChange: (value: AdminNotificationRecipient | null) => void;
}

export function AdminNotificationRecipientPicker({ value, onChange }: AdminNotificationRecipientPickerProps) {
  const [search, setSearch] = useState('');
  const query = useDebounce(search.trim());
  const [result, setResult] = useState<{ query: string; items: AdminNotificationRecipient[]; error?: string }>();

  useEffect(() => {
    if (value || query.length < 2) return;
    const controller = new AbortController();
    void adminNotificationService.recipients(query, controller.signal).then(items => {
      if (!controller.signal.aborted) setResult({ query, items });
    }).catch(error => {
      if (!controller.signal.aborted) setResult({ query, items: [], error: error instanceof Error ? error.message : 'Không thể tìm tài khoản.' });
    });
    return () => controller.abort();
  }, [query, value]);

  if (value) return (
    <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2.5 sm:col-span-2">
      <span className="min-w-0 break-words text-sm text-emerald-900"><strong>{value.name}</strong> <span className="text-xs">@{value.username}</span></span>
      <button type="button" className="text-xs font-semibold text-emerald-800 hover:underline" onClick={() => { setSearch(''); setResult(undefined); onChange(null); }}>Đổi người nhận</button>
    </div>
  );

  const ready = result?.query === search.trim() && result.query === query;
  return (
    <div className="space-y-2 sm:col-span-2">
      <label className="grid gap-1.5 text-xs text-slate-600">Tìm tài khoản nhận
        <input type="search" className="min-h-10 rounded-xl border border-slate-200 px-3 text-sm text-slate-800 outline-none focus:border-emerald-500"
          placeholder="Nhập họ tên hoặc tên đăng nhập" value={search} maxLength={150} onChange={event => setSearch(event.target.value)} />
      </label>
      {search.trim().length >= 2 && (ready ? result.error ? (
        <p role="alert" className="text-xs text-rose-700">{result.error}</p>
      ) : result.items.length ? (
        <ul className="max-h-56 divide-y divide-slate-100 overflow-y-auto rounded-xl border border-slate-200">
          {result.items.map(item => <li key={item.id}>
            <button type="button" onClick={() => onChange(item)} className="flex w-full flex-wrap items-center gap-x-2 px-3 py-2.5 text-left text-sm text-slate-800 hover:bg-emerald-50">
              <span className="font-medium">{item.name}</span><span className="text-xs text-slate-500">@{item.username}</span>
            </button>
          </li>)}
        </ul>
      ) : <p role="status" className="text-xs text-slate-500">Không tìm thấy tài khoản đang hoạt động.</p>
      : <p role="status" className="text-xs text-slate-500">Đang tìm tài khoản…</p>)}
    </div>
  );
}
