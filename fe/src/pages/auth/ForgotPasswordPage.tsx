import { useState, type FormEvent } from 'react';
import { LoginShowcase } from '../../components/domains/user/LoginShowcase';
import { Icon } from '../../components/common/primitives';
import { authService } from '../../services/auth.service';
import { rememberPasswordReset } from '../../services/password-reset';

export function ForgotPasswordPage() {
  const [email, setEmail] = useState('');
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');
  async function submit(event: FormEvent) {
    event.preventDefault();
    if (pending) return;
    setPending(true); setError('');
    try {
      const normalized = email.trim().toLowerCase();
      const result = await authService.forgotPassword(normalized);
      rememberPasswordReset(normalized, result.message);
      window.location.hash = '/reset-password';
    } catch (e) { setError(e instanceof Error ? e.message : 'Không gửi được yêu cầu. Vui lòng thử lại.'); }
    finally { setPending(false); }
  }
  return <div className="grid min-h-svh min-w-0 bg-[#f5f8f6] font-sans text-slate-800 lg:grid-cols-[minmax(0,.95fr)_minmax(0,1.05fr)]">
    <LoginShowcase recovery/>
    <main className="relative isolate flex min-w-0 items-center justify-center px-5 py-10 sm:px-10 sm:py-14 lg:px-10 xl:px-20">
      <div aria-hidden="true" className="pointer-events-none absolute inset-0 -z-10 bg-[radial-gradient(ellipse_at_top_right,#dcefe3_0%,transparent_55%)]"/>
      <div className="w-full max-w-[440px]">
        <a href="#/login" className="mb-7 inline-flex items-center gap-2 rounded text-sm font-medium text-emerald-700 transition hover:text-emerald-900 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-emerald-700 motion-safe:animate-login-enter motion-reduce:transition-none"><span className="rotate-180"><Icon name="arrow" size={16}/></span><span>Quay về đăng nhập</span></a>
        <header className="mb-8 motion-safe:animate-login-enter motion-safe:[animation-delay:150ms]">
          <h2 className="text-3xl font-semibold tracking-tight sm:text-4xl">Quên mật khẩu</h2>
          <p className="mt-3 text-sm leading-6 text-slate-500">Nhận mã OTP qua email đã đăng ký.</p>
        </header>
        <div className="rounded-[28px] border border-white bg-white/90 p-6 shadow-[0_16px_60px_-20px_rgba(6,65,46,.2)] transition-shadow duration-500 hover:shadow-[0_20px_70px_-20px_rgba(6,65,46,.28)] motion-safe:animate-login-enter motion-safe:[animation-delay:250ms] motion-reduce:transition-none sm:p-8">
          <form onSubmit={submit} className="flex flex-col gap-5" aria-busy={pending}>
            {error && <p role="alert" className="rounded-xl border border-red-100 bg-red-50 p-3 text-sm leading-6 text-red-700">{error}</p>}
            <label className="flex flex-col gap-2.5 text-sm font-medium text-slate-700">Email đã đăng ký
              <span className="flex items-center gap-3 rounded-2xl border border-slate-200 bg-slate-50/80 px-4 text-slate-400 transition duration-200 hover:border-slate-300 focus-within:border-emerald-600 focus-within:bg-white focus-within:text-emerald-700 focus-within:ring-4 focus-within:ring-emerald-600/10 motion-reduce:transition-none"><input name="email" type="email" autoComplete="email" required maxLength={255} disabled={pending} value={email} onChange={e => setEmail(e.target.value)} className="min-w-0 flex-1 bg-transparent py-3.5 text-base font-normal text-slate-800 outline-none placeholder:text-slate-400 disabled:cursor-wait disabled:opacity-60"/></span>
            </label>
            <button type="submit" disabled={pending} className="group relative flex min-h-13 cursor-pointer items-center justify-center gap-3 overflow-hidden rounded-2xl bg-emerald-700 px-5 py-3.5 text-sm font-semibold text-white shadow-lg shadow-emerald-900/10 transition duration-200 hover:bg-emerald-800 hover:shadow-xl hover:shadow-emerald-900/15 active:translate-y-0 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-emerald-700 disabled:transform-none disabled:cursor-wait disabled:opacity-60 before:pointer-events-none before:absolute before:inset-y-0 before:left-0 before:w-1/3 before:-translate-x-[150%] before:bg-[linear-gradient(90deg,transparent,rgba(255,255,255,.25),transparent)] before:content-[''] motion-safe:hover:-translate-y-0.5 motion-safe:hover:before:animate-login-sheen disabled:before:hidden motion-reduce:transition-none">{pending ? <><span className="size-4 rounded-full border-2 border-white/30 border-t-white motion-safe:animate-spin"/>Đang gửi yêu cầu…</> : <>Gửi mã OTP<span className="transition-transform motion-safe:group-hover:translate-x-1 motion-reduce:transition-none"><Icon name="arrow" size={18}/></span></>}</button>
          </form>
        </div>
        <footer className="mt-6 flex items-start justify-center gap-2 px-3 text-center text-xs leading-5 text-slate-400 motion-safe:animate-login-enter motion-safe:[animation-delay:400ms]"><span className="mt-0.5 shrink-0"><Icon name="shield" size={14}/></span>NEXUS · Bảo vệ tài khoản của bạn</footer>
      </div>
    </main>
  </div>;
}
