import { useState, type FormEvent } from 'react';
import type { ChangePasswordInput } from '../types/profile-types';
import { profileButtonClass, profileInputClass } from './BuyerProfileForm';

export interface BuyerChangePasswordFormProps { busy: boolean; onSubmit: (input: ChangePasswordInput) => Promise<boolean>; onCancel: () => void }
export function BuyerChangePasswordForm({ busy, onSubmit, onCancel }: BuyerChangePasswordFormProps) {
  const [input, setInput] = useState<ChangePasswordInput>({ currentPassword: '', newPassword: '', confirmPassword: '' });
  const [error, setError] = useState('');
  async function submit(event: FormEvent) {
    event.preventDefault();
    if (busy) return;
    if (input.newPassword !== input.confirmPassword) { setError('Mật khẩu xác nhận không khớp.'); return; }
    if (input.newPassword === input.currentPassword) { setError('Mật khẩu mới phải khác mật khẩu hiện tại.'); return; }
    if (new TextEncoder().encode(input.newPassword).length > 72) { setError('Mật khẩu quá dài. Vui lòng chọn mật khẩu ngắn hơn.'); return; }
    setError('');
    await onSubmit(input);
    setInput({ currentPassword: '', newPassword: '', confirmPassword: '' });
  }
  return <form className="space-y-6" onSubmit={event => void submit(event)} aria-busy={busy}>
    <p className="rounded-xl border border-emerald-100 bg-emerald-50/60 p-4 text-sm leading-6 text-emerald-800">Sau khi đổi mật khẩu, tất cả phiên đăng nhập sẽ kết thúc. Bạn cần đăng nhập lại.</p>
    {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
    <fieldset disabled={busy} className="grid gap-5">
      {(['currentPassword','newPassword','confirmPassword'] as const).map(key => <label key={key} className="flex flex-col gap-2 text-xs font-medium text-slate-600">
        {{currentPassword:'Mật khẩu hiện tại',newPassword:'Mật khẩu mới',confirmPassword:'Xác nhận mật khẩu mới'}[key]}
        <input className={profileInputClass} name={key} type="password" required autoComplete={key === 'currentPassword' ? 'current-password' : 'new-password'} minLength={key === 'currentPassword' ? 1 : 8} maxLength={72}
          pattern={key === 'newPassword' ? '(?=.*[a-z])(?=.*[A-Z])(?=.*[0-9]).{8,}' : undefined} value={input[key]} onChange={e => setInput({ ...input, [key]: e.target.value })}/>
      </label>)}
    </fieldset>
    <p className="text-xs text-slate-500">Mật khẩu mới từ 8 ký tự, gồm chữ hoa, chữ thường và số.</p>
    <div className="flex flex-wrap justify-end gap-3 border-t border-slate-100 pt-5"><button type="button" disabled={busy} onClick={onCancel} className="cursor-pointer rounded-xl border border-slate-200 bg-white px-5 py-3 text-sm font-medium text-slate-600 transition hover:bg-slate-50 focus-visible:outline-2 focus-visible:outline-emerald-700 disabled:opacity-50">Hủy</button><button className={profileButtonClass} disabled={busy}>{busy ? 'Đang đổi mật khẩu…' : 'Cập nhật mật khẩu'}</button></div>
  </form>;
}
