import { startEmailVerification } from '../../services/email-verification';
import { useState, type FormEvent } from 'react';
import { Button } from '../../components/common/primitives';
import { AuthPageShell } from '../../components/domains/user/AuthPageShell';
import { authService } from '../../services/auth.service';

export function ResendVerificationPage({ initialUsername = '' }: { initialUsername?: string }) {
  const [username,setUsername] = useState(initialUsername);
  const [password,setPassword] = useState('');
  const [pending,setPending] = useState(false);
  const [message,setMessage] = useState('');
  const [error,setError] = useState('');
  async function submit(event: FormEvent) {
    event.preventDefault(); if (pending) return; setPending(true); setError(''); setMessage('');
    try { const result = await authService.resendVerification(username.trim(),password); if(result.emailDelivery==='failed')setError(result.message); else { setMessage(result.message); startEmailVerification(username.trim(),result.verificationChallenge,result.message); } }
    catch (e) { setError(e instanceof Error ? e.message : 'Chưa gửi được email.'); }
    finally { setPending(false); setPassword(''); }
  }
  return <AuthPageShell title="Gửi lại email xác minh" description="Dùng tên đăng nhập và mật khẩu bạn đã đăng ký">
    <form data-ui="auth-form registration-form" className={"p-[19px_22px_14px] flex flex-col gap-[13px] [@media(width<=620px)]:p-[17px_18px_13px] [&_label]:flex [&_label]:flex-col [&_label]:gap-[6px] [&_label>span]:flex [&_label>span]:items-center [&_label>span]:justify-between [&_label>span]:[color:#65738a] [&_label>span]:text-[7px] [&_label>span]:font-[850] [&_label>span>button]:p-[0] [&_label>span>button]:[color:#16835d] [&_label>span>button]:[background:transparent] [&_label>span>button]:[border:0] [&_label>span>button]:text-[inherit] [&_label>span>button]:font-[750] [&_label>div]:h-[41px] [&_label>div]:p-[0_10px] [&_label>div]:flex [&_label>div]:items-center [&_label>div]:gap-[8px] [&_label>div]:[color:#8290a4] [&_label>div]:[background:#fbfcfc] [&_label>div]:[border:1px_solid_#dce5e1] [&_label>div]:rounded-[7px] [&_label>div:focus-within]:[color:#16835d] [&_label>div:focus-within]:[background:white] [&_label>div:focus-within]:[border-color:#8fc9b1] [&_label>div:focus-within]:[box-shadow:0_0_0_3px_#edf8f3] [&_input]:min-w-[0] [&_input]:[flex:1] [&_input]:h-[100%] [&_input]:[color:#28364c] [&_input]:[background:transparent] [&_input]:[border:0] [&_input]:[outline:0] [&_input]:text-[9px] [&_label>div>button]:w-[28px] [&_label>div>button]:h-[28px] [&_label>div>button]:p-[0] [&_label>div>button]:grid [&_label>div>button]:[place-items:center] [&_label>div>button]:[color:#748197] [&_label>div>button]:[background:transparent] [&_label>div>button]:[border:0] [&_label>small]:[color:#c93640] [&_label>small]:text-[7px] [&_label>span]:text-[11px] [&_input]:text-[14px] [&_input]:w-[100%] [&_select]:text-[14px] [&_select]:w-[100%] [&_select]:min-w-[0] [&_select]:h-[100%] [&_select]:[border:0] [&_select]:[background:transparent] [&_select]:[color:#28364c] [&_select:focus-visible]:[outline:2px_solid_#16835d]"} onSubmit={submit}>
      {message && <p data-ui="auth-success" className={"min-h-[39px] p-[8px_10px] flex items-center gap-[7px] text-[7px] leading-[1.45] m-[13px_22px_0] [color:#087d57] [background:#eaf8f2] [border:1px_solid_#cfe9dd] rounded-[6px] [@media(width<=620px)]:[margin-inline:18px] [[data-ui~=registration-form]_&]:text-[13px]"} role="status">{message}</p>}{error && <p data-ui="auth-error-banner" className={"min-h-[39px] p-[8px_10px] flex items-center gap-[7px] text-[7px] leading-[1.45] [color:#a92d36] [background:#fff0f1] [border:1px_solid_#f2cfd3] rounded-[6px] [[data-ui~=registration-form]_&]:text-[13px]"} role="alert">{error}</p>}
      <label><span>TÊN ĐĂNG NHẬP</span><div><input name="username" autoComplete="username" required maxLength={100} disabled={pending} value={username} onChange={e=>setUsername(e.target.value)}/></div></label>
      <label><span>MẬT KHẨU</span><div><input name="password" type="password" autoComplete="current-password" required maxLength={256} disabled={pending} value={password} onChange={e=>setPassword(e.target.value)}/></div></label>
      <p data-ui="registration-hint" className={"[[data-ui~=registration-form]_label>&:is(small)]:[color:#65738a] [[data-ui~=registration-form]_label>&:is(small)]:text-[11px] [[data-ui~=registration-form]_label>&:is(small)]:leading-[1.5] [[data-ui~=registration-form]_&]:[color:#65738a] [[data-ui~=registration-form]_&]:text-[11px] [[data-ui~=registration-form]_&]:leading-[1.5]"}>Mỗi tài khoản được gửi tối đa 5 email mỗi giờ, cách nhau ít nhất 60 giây. OTP mới sẽ thay thế OTP cũ.</p>
      <Button type="submit" disabled={pending}>{pending?'Đang gửi…':'Gửi lại email xác minh'}</Button><p data-ui="auth-switch" className={"[&_button]:p-[0] [&_button]:[color:#16835d] [&_button]:[background:transparent] [&_button]:[border:0] [&_button]:text-[inherit] [&_button]:font-[750] m-[0] [color:#7d899c] text-[8px] text-center [&_a]:[color:#16835d] [&_a]:font-[600] [[data-ui~=registration-form]_&]:text-[12px]"}><a href="#/login">Về đăng nhập</a></p>
    </form>
  </AuthPageShell>;
}
