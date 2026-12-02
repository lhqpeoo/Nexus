import { startEmailVerification } from '../../services/email-verification';
import { useState, type FormEvent } from 'react';
import { Icon } from '../../components/common/primitives';
import { navigateToPath } from '../../components/ui/RouterShim';
import { useAuth } from '../../context/AuthContext';
import { ApiError } from '../../api/client';
import { authService } from '../../services/auth.service';
import type { VerificationChallenge } from '../../types/auth';
import { LoginShowcase } from '../../components/domains/user/LoginShowcase';
const inputClass = 'min-w-0 flex-1 bg-transparent py-3.5 text-base text-slate-800 outline-none placeholder:text-slate-400 disabled:cursor-wait';
const fieldClass = 'flex items-center gap-3 rounded-2xl border border-slate-200 bg-slate-50/80 px-4 text-slate-400 transition duration-200 focus-within:border-emerald-600 focus-within:bg-white focus-within:text-emerald-700 focus-within:ring-4 focus-within:ring-emerald-600/10 hover:border-slate-300';
export function LoginPage() {
  const auth = useAuth();
  const [username, setUsername] = useState(''); const [password, setPassword] = useState('');
  const [visible, setVisible] = useState(false); const [pending, setPending] = useState(false); const [error, setError] = useState('');
  const [needsVerification,setNeedsVerification] = useState(false);
  const [challenge,setChallenge] = useState<VerificationChallenge | null>(null);
  const [resending,setResending] = useState(false);
  const [emailMessage,setEmailMessage] = useState('');
  async function submit(event: FormEvent) {
    event.preventDefault(); if (pending || resending) return; setError(''); setNeedsVerification(false); setChallenge(null); setEmailMessage(''); setPending(true);
    try {
      const rawQuery = window.location.search ? window.location.search.slice(1) : (window.location.hash.split('?')[1] ?? '');
      const returnTo = new URLSearchParams(rawQuery).get('returnTo');
      await auth.login(username.trim(), password);
      navigateToPath(returnTo && (returnTo === '/cart' || returnTo === '/buyer/cart' || /^\/buyer\/(products?|categories|auctions)(\/|\?|$)/.test(returnTo)) ? returnTo : '/');
    }
    catch (e) {
      setError(e instanceof Error ? e.message : 'Đăng nhập không thành công.');
      setNeedsVerification(e instanceof ApiError && e.code==='EMAIL_NOT_VERIFIED');
      if(e instanceof ApiError && e.verificationChallenge){setChallenge(e.verificationChallenge);startEmailVerification(username.trim(),e.verificationChallenge);}
    }
    finally { setPending(false); setPassword(''); }
  }
  async function resend() {
    if(pending || resending)return;
    if(!challenge)return;
    if(Date.parse(challenge.expiresAt)<=Date.now()){
      setChallenge(null);setNeedsVerification(false);setError('Lượt yêu cầu gửi lại đã hết hạn. Vui lòng nhập mật khẩu và đăng nhập lại.');return;
    }
    setResending(true);setEmailMessage('');setError('');
    try{
      const result=await authService.resendVerificationWithChallenge(challenge.resendToken);
      if(result.emailDelivery==='failed')setError(result.message);else setEmailMessage(result.message);
    }catch(e){
      setError(e instanceof Error?e.message:'Chưa gửi được email. Vui lòng thử lại sau.');
      if(e instanceof ApiError && e.code==='RESEND_CHALLENGE_INVALID'){setChallenge(null);setNeedsVerification(false);}
    }finally{setResending(false);}
  }
  const busy = pending || resending;
  return <div data-ui="auth-shell" className="grid min-h-svh min-w-0 bg-[#f5f8f6] font-sans text-slate-800 lg:grid-cols-[minmax(0,.95fr)_minmax(0,1.05fr)]">
    <LoginShowcase/>
    <main className="relative isolate flex min-w-0 items-center justify-center px-5 py-10 sm:px-10 sm:py-14 lg:px-10 xl:px-20">
      <div aria-hidden="true" className="pointer-events-none absolute inset-0 -z-10 bg-[radial-gradient(ellipse_at_top_right,#dcefe3_0%,transparent_55%)]"/>
      <div className="w-full max-w-[440px]">
        <div className="mb-7 flex items-center gap-2 text-xs font-medium text-emerald-700 motion-safe:animate-login-enter motion-safe:[animation-delay:100ms]"><span className="size-1.5 rounded-full bg-emerald-600"/>CHÀO MỪNG BẠN TRỞ LẠI</div>
        <header className="mb-8 motion-safe:animate-login-enter motion-safe:[animation-delay:200ms]"><h2 className="text-3xl font-semibold tracking-tight sm:text-4xl">Đăng nhập</h2><p className="mt-3 text-sm leading-6 text-slate-500">Tiếp tục hành trình của bạn cùng Nexus.</p></header>
        <div className="rounded-[28px] border border-white bg-white/90 p-6 shadow-[0_16px_60px_-20px_rgba(6,65,46,.2)] transition-shadow duration-500 hover:shadow-[0_20px_70px_-20px_rgba(6,65,46,.28)] motion-safe:animate-login-enter motion-safe:[animation-delay:300ms] motion-reduce:transition-none sm:p-8">
          {auth.expired && <p role="status" className="mb-5 rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm leading-6 text-amber-800">Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại.</p>}
          <form onSubmit={submit} className="flex flex-col gap-5" aria-busy={busy}>
            {error && <div role="alert" className="flex items-start gap-2 rounded-xl border border-red-100 bg-red-50 p-3 text-sm leading-6 text-red-700"><span className="mt-1 shrink-0"><Icon name="alert" size={16}/></span>{error}</div>}
            {emailMessage && <p role="status" className="rounded-xl border border-emerald-100 bg-emerald-50 p-3 text-sm leading-6 text-emerald-800">{emailMessage}</p>}
            <div className="flex flex-col gap-2.5"><label htmlFor="login-username" className="text-sm font-medium text-slate-700">Tên đăng nhập</label><div className={fieldClass}><Icon name="user" size={18}/><input id="login-username" name="username" autoComplete="username" autoCapitalize="none" spellCheck={false} required maxLength={100} value={username} onChange={e=>{setUsername(e.target.value);setChallenge(null);setNeedsVerification(false);setEmailMessage('');}} placeholder="Nhập tên đăng nhập" disabled={busy} className={inputClass}/></div></div>
            <div className="flex flex-col gap-2.5"><label htmlFor="login-password" className="text-sm font-medium text-slate-700">Mật khẩu</label><div className={fieldClass}><Icon name="lock" size={18}/><input id="login-password" name="password" type={visible?'text':'password'} autoComplete="current-password" required maxLength={256} value={password} onChange={e=>setPassword(e.target.value)} placeholder="Nhập mật khẩu" disabled={busy} className={inputClass}/><button type="button" disabled={busy} onClick={()=>setVisible(v=>!v)} aria-label={visible?'Ẩn mật khẩu':'Hiện mật khẩu'} aria-pressed={visible} className="grid size-9 shrink-0 cursor-pointer place-items-center rounded-lg transition hover:bg-emerald-50 hover:text-emerald-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-700 disabled:cursor-default"><Icon name={visible?'eye-off':'eye'} size={18}/></button></div></div>
            <a href="#/forgot-password" className="-mt-1 self-end rounded text-sm font-medium text-emerald-700 transition hover:text-emerald-900 hover:underline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-emerald-700">Quên mật khẩu?</a>
            <button type="submit" disabled={busy} className="group relative flex min-h-13 overflow-hidden cursor-pointer items-center justify-center gap-3 rounded-2xl bg-emerald-700 px-5 py-3.5 text-sm font-semibold text-white shadow-lg shadow-emerald-900/10 transition duration-200 motion-safe:hover:-translate-y-0.5 hover:bg-emerald-800 hover:shadow-xl hover:shadow-emerald-900/15 active:translate-y-0 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-emerald-700 disabled:transform-none disabled:cursor-wait disabled:opacity-60 before:pointer-events-none before:absolute before:inset-y-0 before:left-0 before:w-1/3 before:-translate-x-[150%] before:bg-[linear-gradient(90deg,transparent,rgba(255,255,255,.25),transparent)] before:content-[''] motion-safe:hover:before:animate-login-sheen disabled:before:hidden motion-reduce:transition-none">{pending ? <><span className="size-4 rounded-full border-2 border-white/30 border-t-white motion-safe:animate-spin"/>Đang đăng nhập…</> : <>Đăng nhập<span className="transition-transform motion-safe:group-hover:translate-x-1 motion-reduce:transition-none"><Icon name="arrow" size={18}/></span></>}</button>
            {needsVerification && challenge && <div className="flex flex-col gap-3 rounded-xl border border-emerald-100 bg-emerald-50/50 p-4"><p className="text-sm leading-6 text-slate-600">Chưa nhận được thư? Yêu cầu OTP xác minh mới để tiếp tục.</p><button type="button" disabled={busy} onClick={()=>void resend()} className="cursor-pointer rounded-lg border border-emerald-200 bg-white px-4 py-2.5 text-sm font-semibold text-emerald-800 transition hover:bg-emerald-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-700 disabled:cursor-wait disabled:opacity-60">{resending?'Đang gửi email…':'Gửi lại email xác minh'}</button></div>}
            <p className="pt-1 text-center text-sm leading-6 text-slate-500">Chưa có tài khoản? <a href="#/register" className="rounded font-semibold text-emerald-700 hover:underline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-emerald-700">Đăng ký ngay</a></p>
          </form>
        </div>
        <footer className="mt-6 flex items-start justify-center gap-2 px-3 text-center text-xs leading-5 text-slate-400 motion-safe:animate-login-enter motion-safe:[animation-delay:450ms]"><span className="mt-0.5 shrink-0"><Icon name="shield" size={14}/></span>Đăng xuất khi hoàn tất công việc trên thiết bị dùng chung.</footer>
      </div>
    </main>
  </div>;
}
