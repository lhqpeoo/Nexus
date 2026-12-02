import { useEffect, useState, type FormEvent } from 'react';
import { authService } from '../../services/auth.service';
import { clearEmailVerification, emailVerificationContext } from '../../services/email-verification';
import { ApiError } from '../../api/client';

export function VerifyEmailPage({ token = '' }: { token?: string }) {
  const [context] = useState(emailVerificationContext);
  const [username,setUsername] = useState(context?.username ?? '');
  const [code,setCode] = useState('');
  const [pending,setPending] = useState(false);
  const [resending,setResending] = useState(false);
  const [done,setDone] = useState(false);
  const [error,setError] = useState('');
  const [message,setMessage] = useState(context?.message ?? '');
  const [challenge,setChallenge] = useState(context?.challenge);
  const [retryAt,setRetryAt] = useState(context?.message ? Date.now()+60000 : 0);
  const [now,setNow] = useState(Date.now());
  useEffect(() => {
    if (token) window.history.replaceState(null,'',`${window.location.pathname}${window.location.search}#/verify-email`);
    const timer = window.setInterval(() => setNow(Date.now()),1000);
    return () => window.clearInterval(timer);
  },[token]);
  const seconds = Math.max(0,Math.ceil((retryAt-now)/1000));
  const canResend = challenge && Date.parse(challenge.expiresAt)>now;
  async function verify(event: FormEvent) {
    event.preventDefault(); if (pending || resending || done) return;
    setPending(true); setError(''); setMessage('');
    try { await authService.verifyEmail(username.trim(),code); setDone(true); setCode(''); setChallenge(undefined); clearEmailVerification(); }
    catch (e) { setError(e instanceof Error ? e.message : 'Không thể xác minh. Vui lòng thử lại.'); }
    finally { setPending(false); }
  }
  async function resend() {
    if (!canResend || !challenge || seconds || pending || resending) return;
    setResending(true); setError(''); setMessage('');
    try {
      const result = await authService.resendVerificationWithChallenge(challenge.resendToken);
      setCode(''); setRetryAt(Date.now()+60000); setNow(Date.now());
      if (result.emailDelivery==='failed') setError(result.message); else setMessage('Đã gửi mã OTP mới. Vui lòng kiểm tra cả thư rác.');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Chưa gửi được mã OTP.');
      if (e instanceof ApiError && e.code==='RESEND_CHALLENGE_INVALID') setChallenge(undefined);
      if (e instanceof ApiError && e.code==='VERIFICATION_RATE_LIMITED') setRetryAt(Date.now()+60000);
    } finally { setResending(false); }
  }
  const inputClass = 'mt-2 w-full rounded-xl border border-emerald-100 bg-slate-50 px-4 py-3 text-sm text-slate-800 outline-none focus:border-emerald-600 focus:ring-2 focus:ring-emerald-100 disabled:opacity-60';
  return <main className="flex min-h-svh flex-col bg-[#f4f8f6] px-5 py-7 text-slate-800 sm:px-10">
    <a href="#/login" className="flex w-fit items-center gap-3 text-sm font-extrabold tracking-widest"><span className="grid size-10 place-items-center rounded-xl bg-emerald-700 text-2xl text-white">N</span>NEXUS</a>
    <div className="flex flex-1 items-center justify-center py-10">
      <section className="w-full max-w-md rounded-3xl border border-emerald-100 bg-white p-7 shadow-xl shadow-emerald-950/5 sm:p-10" aria-labelledby="verification-title" aria-busy={pending || resending}>
        <div className="mx-auto mb-6 grid size-16 place-items-center rounded-2xl bg-emerald-50 text-emerald-700" aria-hidden="true"><svg width="32" height="32" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6">{done ? <path d="m5 12 4 4L19 6"/> : <><rect x="3" y="5" width="18" height="14" rx="3"/><path d="m4 7 8 6 8-6"/></>}</svg></div>
        <h1 id="verification-title" className="text-center text-2xl font-semibold tracking-tight">{done ? 'Xác minh thành công' : 'Xác minh email'}</h1>
        <p className="mt-3 text-center text-sm leading-6 text-slate-500">{done ? 'Tài khoản đã sẵn sàng. Bạn có thể đăng nhập để tiếp tục.' : 'Nhập mã OTP 6 số đã gửi đến email đăng ký. Mã có hiệu lực 5 phút và chỉ dùng một lần.'}</p>
        {token && !done && <p className="mt-4 rounded-xl bg-amber-50 p-3 text-sm text-amber-800" role="status">Hệ thống đã chuyển sang OTP. Vui lòng yêu cầu mã mới thay cho link trong email cũ.</p>}
        {error && <p role="alert" className="mt-4 rounded-xl border border-red-100 bg-red-50 p-3 text-sm leading-6 text-red-700">{error}</p>}
        {message && !done && <p role="status" className="mt-4 rounded-xl bg-emerald-50 p-3 text-sm leading-6 text-emerald-800">{message}</p>}
        {done ? <a href="#/login" className="mt-7 block rounded-xl bg-emerald-700 px-4 py-3 text-center text-sm font-semibold text-white hover:bg-emerald-800">Đăng nhập</a> : <>
          <form onSubmit={verify} className="mt-6 space-y-5">
            <label className="block text-sm font-medium">Tên đăng nhập<input className={inputClass} name="username" autoComplete="username" required maxLength={100} value={username} readOnly={!!context?.username} disabled={pending || resending} onChange={e=>setUsername(e.target.value)}/></label>
            <label className="block text-sm font-medium">Mã OTP<input className={`${inputClass} text-center text-2xl font-semibold tracking-[.4em]`} name="code" type="text" inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]{6}" minLength={6} maxLength={6} required value={code} disabled={pending || resending} onChange={e=>setCode(e.target.value.replace(/\D/g,'').slice(0,6))}/></label>
            <button type="submit" disabled={pending || resending || code.length!==6} className="w-full cursor-pointer rounded-xl bg-emerald-700 px-4 py-3 text-sm font-semibold text-white hover:bg-emerald-800 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-700 disabled:cursor-not-allowed disabled:opacity-50">{pending ? 'Đang xác minh…' : 'Xác minh tài khoản'}</button>
          </form>
          <div className="mt-5 text-center text-sm">{canResend ? <button type="button" onClick={()=>void resend()} disabled={!!seconds || pending || resending} className="cursor-pointer text-emerald-700 hover:underline disabled:cursor-not-allowed disabled:text-slate-400">{resending ? 'Đang gửi…' : seconds ? `Gửi lại mã sau ${seconds}s` : 'Gửi lại mã OTP'}</button> : <a href="#/login" className="text-emerald-700 hover:underline">Đăng nhập để yêu cầu mã OTP mới</a>}</div>
          <p className="mt-5 text-center text-xs leading-5 text-slate-400">Kiểm tra cả hộp thư rác. Mã mới sẽ thay thế mã cũ.</p>
        </>}
      </section>
    </div>
    <footer className="text-center text-xs text-slate-400">NEXUS · Marketplace & Auction</footer>
  </main>;
}
