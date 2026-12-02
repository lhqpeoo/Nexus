import { startEmailVerification } from '../../services/email-verification';
import { useState, type FormEvent, type HTMLInputTypeAttribute } from 'react';
import { LoginShowcase } from '../../components/domains/user/LoginShowcase';
import { authService } from '../../services/auth.service';
import type { RegistrationInput } from '../../types/auth';

const initial: RegistrationInput = { username: '', name: '', email: '', phone: '', identityNumber: '', gender: 'UNSPECIFIED', dateOfBirth: '', address: '', password: '', confirmPassword: '' };
export function RegisterPage() {
  const [input,setInput] = useState<RegistrationInput>(initial);
  const [genderChosen,setGenderChosen] = useState(false);
  const [pending,setPending] = useState(false);
  const [error,setError] = useState('');
  function update(key: keyof RegistrationInput, value: string) { setInput(current => ({ ...current, [key]: value })); }
  async function submit(event: FormEvent) {
    event.preventDefault(); if (pending) return;
    setError('');
    if (input.password !== input.confirmPassword) { setError('Mật khẩu xác nhận không khớp.'); return; }
    if (new TextEncoder().encode(input.password).length > 72) { setError('Mật khẩu tối đa 72 byte; ký tự có dấu có thể chiếm nhiều byte.'); return; }
    setPending(true);
    try { const result = await authService.register(input); startEmailVerification(input.username,result.verificationChallenge,result.message); }
    catch (e) { setError(e instanceof Error ? e.message : 'Không thể đăng ký. Vui lòng thử lại.'); }
    finally { setPending(false); setInput(current => ({ ...current, password: '', confirmPassword: '' })); }
  }
  const controlClass = 'w-full min-w-0 rounded-2xl border border-slate-200 bg-slate-50/80 px-4 py-3 text-base font-normal text-slate-800 outline-none transition duration-200 hover:border-slate-300 focus:border-emerald-600 focus:bg-white focus:ring-4 focus:ring-emerald-600/10 disabled:cursor-wait disabled:opacity-60 motion-reduce:transition-none';
  function field(key: keyof RegistrationInput, label: string, options: { type?: HTMLInputTypeAttribute; maxLength?: number; minLength?: number; autoComplete?: string; pattern?: string; max?: string } = {}) {
    return <label className="flex min-w-0 flex-col gap-2 text-sm font-medium text-slate-700"><span>{label}</span><div><input className={controlClass} name={key} type={options.type ?? 'text'} required disabled={pending} value={input[key]} onChange={e => update(key,e.target.value)} maxLength={options.maxLength} minLength={options.minLength} max={options.max} min={key==='dateOfBirth'?'1900-01-01':undefined} pattern={options.pattern} autoComplete={options.autoComplete}/></div></label>;
  }
  return <div className="grid min-h-svh min-w-0 bg-[#f5f8f6] font-sans text-slate-800 lg:grid-cols-[minmax(0,.95fr)_minmax(0,1.05fr)]">
    <LoginShowcase/>
    <main className="relative isolate flex min-w-0 items-start justify-center px-5 py-10 sm:px-10 sm:py-14 lg:px-8 xl:px-12">
      <div aria-hidden="true" className="pointer-events-none absolute inset-0 -z-10 bg-[radial-gradient(ellipse_at_top_right,#dcefe3_0%,transparent_55%)]"/>
      <div className="w-full max-w-[620px]">
        <header className="mb-8 motion-safe:animate-login-enter"><h2 className="text-3xl font-semibold tracking-tight sm:text-4xl">Đăng ký tài khoản</h2><p className="mt-3 text-sm leading-6 text-slate-500">Tài khoản người mua · Xác minh email trước khi đăng nhập</p></header>
    <form data-ui="auth-form registration-form" className="flex min-w-0 flex-col gap-5 rounded-[28px] border border-white bg-white/90 p-6 shadow-[0_16px_60px_-20px_rgba(6,65,46,.2)] transition-shadow duration-500 hover:shadow-[0_20px_70px_-20px_rgba(6,65,46,.28)] motion-safe:animate-login-enter motion-safe:[animation-delay:200ms] motion-reduce:transition-none sm:p-8" aria-busy={pending} onSubmit={submit}>
      {error && <p role="alert" data-ui="auth-error-banner" className={"min-h-[39px] p-[8px_10px] flex items-center gap-[7px] text-[7px] leading-[1.45] [color:#a92d36] [background:#fff0f1] [border:1px_solid_#f2cfd3] rounded-[6px] [[data-ui~=registration-form]_&]:text-[13px]"}>{error}</p>}
      <div data-ui="auth-form-row" className="grid min-w-0 gap-5 sm:grid-cols-2">{field('name','HỌ VÀ TÊN',{maxLength:200,autoComplete:'name'})}{field('username','TÊN ĐĂNG NHẬP',{minLength:3,maxLength:100,autoComplete:'username',pattern:'[A-Za-z0-9_][A-Za-z0-9_.\\-]*'})}</div>
      <div data-ui="auth-form-row" className="grid min-w-0 gap-5 sm:grid-cols-2">{field('email','EMAIL',{type:'email',maxLength:255,autoComplete:'email'})}{field('phone','SỐ ĐIỆN THOẠI',{type:'tel',maxLength:16,autoComplete:'tel',pattern:'\\+?[0-9]{8,15}'})}</div>
      <div data-ui="auth-form-row" className="grid min-w-0 gap-5 sm:grid-cols-2">{field('identityNumber','SỐ GIẤY TỜ ĐỊNH DANH',{minLength:6,maxLength:50,pattern:'[A-Za-z0-9\\-]{6,50}'})}{field('dateOfBirth','NGÀY SINH',{type:'date',autoComplete:'bday',max:new Date().toISOString().slice(0,10)})}</div>
      <label className="flex min-w-0 flex-col gap-2 text-sm font-medium text-slate-700"><span>GIỚI TÍNH</span><div><select className={controlClass} name="gender" required disabled={pending} value={genderChosen ? input.gender : ""} onChange={e => { update('gender',e.target.value); setGenderChosen(true); }}><option value="" disabled>Chọn giới tính</option><option value="UNSPECIFIED">Không muốn tiết lộ</option><option value="MALE">Nam</option><option value="FEMALE">Nữ</option><option value="OTHER">Khác</option></select></div></label>
      {field('address','ĐỊA CHỈ',{maxLength:255,autoComplete:'street-address'})}
      <div data-ui="auth-form-row" className="grid min-w-0 gap-5 sm:grid-cols-2">{field('password','MẬT KHẨU',{type:'password',minLength:8,maxLength:72,autoComplete:'new-password',pattern:'(?=.*[a-z])(?=.*[A-Z])(?=.*[0-9]).{8,}'})}{field('confirmPassword','XÁC NHẬN MẬT KHẨU',{type:'password',maxLength:72,autoComplete:'new-password'})}</div>
      <button type="submit" disabled={pending} className="min-h-13 rounded-2xl bg-emerald-700 px-5 py-3.5 text-sm font-semibold text-white shadow-lg transition hover:bg-emerald-800 motion-safe:hover:-translate-y-0.5 disabled:cursor-wait disabled:opacity-60 motion-reduce:transition-none">{pending?'Đang tạo tài khoản…':'Đăng ký và gửi email xác minh'}</button>
      <p data-ui="auth-switch" className={"[&_button]:p-[0] [&_button]:[color:#16835d] [&_button]:[background:transparent] [&_button]:[border:0] [&_button]:text-[inherit] [&_button]:font-[750] m-[0] [color:#7d899c] text-[8px] text-center [&_a]:[color:#16835d] [&_a]:font-[600] [[data-ui~=registration-form]_&]:text-[12px]"}>Đã có tài khoản? <a href="#/login">Đăng nhập</a></p>
    </form>
      </div>
    </main>
  </div>;
}
