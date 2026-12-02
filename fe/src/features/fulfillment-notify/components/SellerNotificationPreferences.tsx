import { useState } from 'react';
import { NotificationDialog } from './NotificationDialog';
import { groupLabels, notificationGroups, type NotificationPreference, type NotificationSettings } from '../types/seller-notification-types';
export interface SellerNotificationPreferencesProps {
  settings: NotificationSettings; busy: boolean; error: string; onSave: (preferences: NotificationPreference[]) => void; onClose: () => void;
}
export function SellerNotificationPreferences({ settings, busy, error, onSave, onClose }: SellerNotificationPreferencesProps) {
  const [preferences, setPreferences] = useState(settings.preferences);
  return <NotificationDialog title="Tùy chọn nhận thông báo" onClose={onClose} busy={busy}>
    <form onSubmit={event => { event.preventDefault(); onSave(preferences); }} className="space-y-5 p-6 text-sm">
      <p className="leading-6 text-slate-500">Chọn các nội dung bạn muốn nhận. Đơn hàng và thanh toán là thông báo bắt buộc.</p>
      {!settings.emailAvailable && <p className="rounded-lg bg-amber-50 p-3 text-xs leading-5 text-amber-800">Email chưa được bật trên máy chủ. Hiện bạn nhận thông báo trong ứng dụng.</p>}
      {!settings.pushAvailable && <p role="alert" className="rounded-lg bg-amber-50 p-3 text-xs text-amber-800">Thông báo trong ứng dụng hiện đang tắt ở cấu hình hệ thống.</p>}
      <fieldset disabled={busy || !settings.canManage} className="disabled:opacity-70">
        <table className="w-full text-left text-xs">
          <thead><tr className="border-b border-slate-200 text-slate-500"><th className="py-3 font-medium">Nội dung</th><th className="text-center font-medium">Ứng dụng</th><th className="text-center font-medium">Email</th></tr></thead>
          <tbody>{notificationGroups.map(group => <tr key={group} className="border-b border-slate-100">
            <th className="py-4 pr-3 font-medium">{groupLabels[group]}{group === 'ORDER' && <span className="mt-1 block text-[11px] font-normal text-emerald-700">Bắt buộc</span>}</th>
            {(['PUSH', 'EMAIL'] as const).map(channel => <td key={channel} className="text-center">
              <input type="checkbox" aria-label={`${groupLabels[group]} qua ${channel === 'PUSH' ? 'ứng dụng' : 'email'}`}
                checked={preferences.find(p => p.group === group && p.channel === channel)?.enabled ?? true}
                disabled={group === 'ORDER' || (channel === 'EMAIL' ? !settings.emailAvailable : !settings.pushAvailable)}
                onChange={event => setPreferences(current => current.map(p => p.group === group && p.channel === channel ? { ...p, enabled: event.target.checked } : p))}
                className="size-4 accent-emerald-700 disabled:cursor-not-allowed" />
            </td>)}
          </tr>)}</tbody>
        </table>
      </fieldset>
      {!settings.canManage && <p role="alert" className="text-amber-800">Bạn chưa được cấp quyền thay đổi tùy chọn.</p>}
      {error && <p role="alert" className="rounded-lg bg-rose-50 p-3 text-rose-700">{error}</p>}
      <div className="flex justify-end gap-3">
        <button type="button" disabled={busy} onClick={onClose} className="rounded-lg border border-slate-200 px-4 py-2 disabled:opacity-50">Hủy</button>
        <button type="submit" disabled={busy || !settings.canManage} className="rounded-lg bg-emerald-700 px-4 py-2 font-semibold text-white disabled:opacity-50">{busy ? 'Đang lưu…' : 'Lưu tùy chọn'}</button>
      </div>
    </form>
  </NotificationDialog>;
}
