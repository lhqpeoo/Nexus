import { useState, type FormEvent } from 'react';
import { adminService } from '../../../services/admin.service';

export function AdminUserPasswordForm({ userId }: { userId: string }) {
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (busy) return;
    setError(''); setSuccess('');
    if (password !== confirm) { setError('Mật khẩu xác nhận không khớp.'); return; }
    setBusy(true);
    try {
      await adminService.changeUserPassword(userId, password);
      setPassword(''); setConfirm(''); setSuccess('Đã đặt lại mật khẩu thành công.');
    } catch (reason) {
      const message = reason instanceof Error ? reason.message : 'Không thể đặt lại mật khẩu.';
      setError(message.replace(/\s*\(PASSWORD_POLICY\s*=\s*[^)]+\)/gi, '').trim());
    }
    finally { setBusy(false); }
  };
  return <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
    <h2 className="font-semibold text-slate-900">Đặt lại mật khẩu</h2>
    <p className="mt-2 text-xs leading-relaxed text-slate-500">Các phiên đăng nhập cũ sẽ kết thúc sau khi đặt lại mật khẩu.</p>
    <form onSubmit={submit} className="mt-5 space-y-4">
      <fieldset disabled={busy} className="space-y-4 disabled:opacity-60">
        <label className="block text-sm">Mật khẩu mới<input required minLength={8} type="password" autoComplete="new-password" value={password} onChange={event => setPassword(event.target.value)} className="mt-2 w-full rounded-xl border border-slate-200 px-3 py-3" /></label>
        <label className="block text-sm">Xác nhận mật khẩu<input required type="password" autoComplete="new-password" value={confirm} onChange={event => setConfirm(event.target.value)} className="mt-2 w-full rounded-xl border border-slate-200 px-3 py-3" /></label>
        <button className="w-full rounded-xl bg-emerald-700 px-4 py-3 text-sm font-semibold text-white">{busy ? 'Đang lưu...' : 'Lưu mật khẩu mới'}</button>
      </fieldset>
      {error && <p role="alert" className="text-sm text-rose-700">{error}</p>}{success && <p role="status" className="text-sm text-emerald-700">{success}</p>}
    </form>
  </section>;
}
