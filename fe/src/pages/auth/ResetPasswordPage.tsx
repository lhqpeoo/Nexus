import { useEffect, useRef, useState, type FormEvent } from 'react';
import { AuthPageShell } from '../../components/domains/user/AuthPageShell';
import { authService } from '../../services/auth.service';
import { clearPasswordReset, passwordResetContext, rememberPasswordReset } from '../../services/password-reset';
import { clearSession } from '../../api/client';

const inputClass = 'w-full rounded-lg border border-slate-200 bg-slate-50 px-4 py-3 text-base outline-none focus:border-emerald-600 focus:ring-2 focus:ring-emerald-100 disabled:opacity-60';
export function ResetPasswordPage() {
  const [context] = useState(passwordResetContext);
  const emailInput = useRef<HTMLInputElement>(null);
  const [email, setEmail] = useState(context?.email ?? '');
  const [code, setCode] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [pending, setPending] = useState(false);
  const [resending, setResending] = useState(false);
  const [done, setDone] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState(context?.message ?? 'Nhập email, mã OTP nhận được và mật khẩu mới.');
  const [retryAt, setRetryAt] = useState(context?.retryAt ?? 0);
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, []);
  const seconds = Math.max(0, Math.ceil((retryAt - now) / 1000));
  const busy = pending || resending;
  async function submit(event: FormEvent) {
    event.preventDefault();
    if (busy) return;
    setError('');
    if (password !== confirmPassword) { setError('Mật khẩu xác nhận không khớp.'); return; }
    if (new TextEncoder().encode(password).length > 72) { setError('Mật khẩu tối đa 72 byte UTF-8; ký tự có dấu có thể chiếm nhiều byte.'); return; }
    setPending(true);
    try {
      const result = await authService.resetPassword({ email: email.trim().toLowerCase(), code, password, confirmPassword });
      clearPasswordReset(); clearSession(); setDone(true); setMessage(result.message);
    } catch (e) { setError(e instanceof Error ? e.message : 'Chưa đặt lại được mật khẩu. Vui lòng thử lại.'); }
    finally { setPending(false); setPassword(''); setConfirmPassword(''); setCode(''); }
  }
  async function resend() {
    if (busy || seconds) return;
    if (!emailInput.current?.reportValidity()) return;
    setResending(true); setError('');
    try {
      const result = await authService.forgotPassword(email.trim().toLowerCase());
      rememberPasswordReset(email.trim().toLowerCase(), result.message);
      setRetryAt(Date.now() + 60000); setNow(Date.now()); setCode(''); setMessage(result.message);
    } catch (e) { setError(e instanceof Error ? e.message : 'Không gửi được yêu cầu. Vui lòng thử lại.'); }
    finally { setResending(false); }
  }
  return <AuthPageShell title={done ? 'Đặt lại mật khẩu thành công' : 'Đặt lại mật khẩu'} description={done ? 'Đăng nhập lại để tiếp tục sử dụng NEXUS.' : 'Xác nhận bằng mã OTP gửi đến email của bạn.'} recovery>
    <div className="flex flex-col gap-5 p-6 sm:p-8">
      <p role="status" className="rounded-lg border border-emerald-100 bg-emerald-50 p-3 text-sm leading-6 text-emerald-800">{message.replace('Nếu email hợp lệ và tài khoản được phép đặt lại mật khẩu, mã OTP sẽ được gửi. ', '')}</p>
      {error && <p role="alert" className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700">{error}</p>}
      {!done && <>
        <form onSubmit={submit} className="flex flex-col gap-4" aria-busy={busy}>
          <label className="flex flex-col gap-2 text-sm font-medium text-slate-700">Email đã đăng ký
            <input ref={emailInput} id="reset-email" name="email" type="email" autoComplete="email" required maxLength={255} disabled={busy} value={email} onChange={e => { setEmail(e.target.value); setCode(''); setError(''); }} className={inputClass}/>
          </label>
          <button type="button" onClick={() => void resend()} disabled={busy || seconds > 0} className="self-start cursor-pointer rounded px-1 py-2 text-sm font-semibold text-emerald-700 hover:text-emerald-900 focus-visible:outline-2 focus-visible:outline-emerald-700 disabled:cursor-default disabled:opacity-60">{resending ? 'Đang gửi yêu cầu…' : seconds ? `Gửi lại sau ${seconds} giây` : 'Gửi lại mã OTP'}</button>
          <label className="flex flex-col gap-2 text-sm font-medium text-slate-700">Mã OTP 6 số
            <input name="code" inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]{6}" required minLength={6} maxLength={6} disabled={busy} value={code} onChange={e => setCode(e.target.value.replace(/\D/g, '').slice(0, 6))} className={`${inputClass} text-center text-xl tracking-[.4em]`} aria-describedby="reset-otp-hint"/>
          </label>
          <p id="reset-otp-hint" className="text-sm leading-6 text-slate-500">Mã hết hạn sau 5 phút, tối đa 5 lần nhập sai. Yêu cầu mã mới sẽ vô hiệu mã cũ.</p>
          <label className="flex flex-col gap-2 text-sm font-medium text-slate-700">Mật khẩu mới
            <input name="password" type="password" autoComplete="new-password" required minLength={8} maxLength={72} pattern="(?=.*[a-z])(?=.*[A-Z])(?=.*[0-9]).{8,72}" disabled={busy} value={password} onChange={e => setPassword(e.target.value)} className={inputClass} aria-describedby="reset-password-hint"/>
          </label>
          <p id="reset-password-hint" className="text-sm leading-6 text-slate-500">Từ 8 ký tự, gồm chữ hoa, chữ thường và số.</p>
          <label className="flex flex-col gap-2 text-sm font-medium text-slate-700">Xác nhận mật khẩu mới
            <input name="confirmPassword" type="password" autoComplete="new-password" required minLength={8} maxLength={72} disabled={busy} value={confirmPassword} onChange={e => setConfirmPassword(e.target.value)} className={inputClass}/>
          </label>
          <button type="submit" disabled={busy || code.length !== 6 || !email.trim()} className="cursor-pointer rounded-lg bg-emerald-700 px-4 py-3 text-sm font-semibold text-white hover:bg-emerald-800 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-700 disabled:cursor-default disabled:opacity-60">{pending ? 'Đang đặt lại mật khẩu…' : 'Xác nhận mật khẩu mới'}</button>
        </form>
      </>}
      <a href="#/login" className="text-center text-sm">{done ? 'Đăng nhập bằng mật khẩu mới' : 'Quay về đăng nhập'}</a>
    </div>
  </AuthPageShell>;
}
