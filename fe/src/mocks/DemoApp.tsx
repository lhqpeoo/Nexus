import { tailwindClasses } from "../styles/tailwind-variants";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { type MockAccount, type MockSession, type AuthView } from "./types";
import { type Role, type IconName } from "../types/presentation";
import { Badge, Icon, Button } from "../components/common/primitives";
import { nav } from "../constants/navigation";
import { AdminDashboard } from "./pages/admin-home";
import { DataWorkspace } from "./pages/workspace";
import { Storefront } from "./pages/buyer";
import { PortalDashboard } from "./pages/portal";
import { Sidebar, Header } from "./chrome";
import { DemoBuyerPortal } from "./DemoBuyerPortal";

export const demoAccounts: MockAccount[] = [
  {id:"USR-DEMO-BUYER",name:"Nguyễn Văn An",email:"buyer@nexus.demo",password:"123",role:"Buyer",demo:true},
  {id:"USR-DEMO-SELLER",name:"Luxury Saigon",email:"seller@nexus.demo",password:"123",role:"Seller",demo:true},
  {id:"USR-DEMO-ADMIN",name:"Quản trị viên Nexus",email:"admin@nexus.demo",password:"123",role:"Administrator",demo:true},
  {id:"USR-DEMO-SUPPORT",name:"Nhân viên hỗ trợ Nexus",email:"support@nexus.demo",password:"123",role:"Support",demo:true},
];

export const roleLabels: Record<Role,string> = {Buyer:"Người mua",Seller:"Người bán",Administrator:"Quản trị viên",Support:"Nhân viên hỗ trợ"};

export const roleIcons: Record<Role,IconName> = {Buyer:"cart",Seller:"warehouse",Administrator:"shield",Support:"message"};

export const sessionStorageKey="nexus_mock_session";

export const accountStorageKey="nexus_mock_accounts";

export function readMockAccounts(): MockAccount[] {
  try {
    const stored=localStorage.getItem(accountStorageKey);
    if(!stored)return demoAccounts;
    const parsed=JSON.parse(stored) as MockAccount[];
    return demoAccounts.map(account=>parsed.find(item=>item.id===account.id)??account).concat(parsed.filter(item=>!item.demo&&!demoAccounts.some(demo=>demo.id===item.id)));
  } catch {
    return demoAccounts;
  }
}

export function readMockSession(): MockSession|null {
  try {
    const raw=localStorage.getItem(sessionStorageKey)??sessionStorage.getItem(sessionStorageKey);
    if(!raw)return null;
    const session=JSON.parse(raw) as MockSession;
    if(session.expiresAt<=Date.now()){
      localStorage.removeItem(sessionStorageKey);
      sessionStorage.removeItem(sessionStorageKey);
      return null;
    }
    return session;
  } catch {
    return null;
  }
}

export function AuthBrand() {
  return <div data-ui="auth-brand" className={"relative z-[1] flex items-center gap-[10px] [&>span]:w-[39px] [&>span]:h-[39px] [&>span]:grid [&>span]:[place-items:center] [&>span]:[color:#0d5f45] [&>span]:[background:white] [&>span]:rounded-[10px] [&>span]:text-[20px] [&>span]:font-[900] [&>span]:[box-shadow:0_7px_18px_rgba(0,0,0,.16)] [&>div]:flex [&>div]:flex-col [&>div]:gap-[3px] [&_strong]:[color:inherit] [&_strong]:text-[14px] [&_strong]:tracking-[.7px] [&_small]:[color:#95d6bc] [&_small]:text-[7px] [&_small]:font-[800] [&_small]:tracking-[.8px] [@media(width<=900px)]:[[data-ui~=auth-mobile-brand]_&>span]:[color:white] [@media(width<=900px)]:[[data-ui~=auth-mobile-brand]_&>span]:[background:#16835d] [@media(width<=900px)]:[[data-ui~=auth-mobile-brand]_&_small]:[color:#16835d]"}><span>N</span><div><strong>PROJECT NEXUS</strong><small>MARKETPLACE & AUCTION</small></div></div>;
}

export function AuthenticationModule({ view, setView, accounts, setAccounts, onAuthenticated }: { view: AuthView; setView: (view:AuthView)=>void; accounts: MockAccount[]; setAccounts: (accounts:MockAccount[])=>void; onAuthenticated: (account:MockAccount,remember:boolean)=>void }) {
  const [email,setEmail]=useState("");
  const [password,setPassword]=useState("");
  const [showPassword,setShowPassword]=useState(false);
  const [remember,setRemember]=useState(true);
  const [loading,setLoading]=useState(false);
  const [loginErrors,setLoginErrors]=useState<{email?:string;password?:string;form?:string}>({});
  const [register,setRegister]=useState({name:"",email:"",password:"",confirm:"",accepted:false});
  const [registerErrors,setRegisterErrors]=useState<Record<string,string>>({});
  const [success,setSuccess]=useState("");
  const [resetEmail,setResetEmail]=useState("");
  const [resetPasswords,setResetPasswords]=useState({password:"",confirm:""});
  const [resetErrors,setResetErrors]=useState<Record<string,string>>({});
  const emailValid=(value:string)=>/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);
  const chooseDemo=(account:MockAccount)=>{setEmail(account.email);setPassword("123");setLoginErrors({});setSuccess(`Đã điền tài khoản ${roleLabels[account.role]}.`)};
  const submitLogin=(event:React.FormEvent)=>{
    event.preventDefault();
    const errors:{email?:string;password?:string;form?:string}={};
    if(!email.trim())errors.email="Vui lòng nhập email.";
    else if(!emailValid(email))errors.email="Email không đúng định dạng.";
    if(!password)errors.password="Vui lòng nhập mật khẩu.";
    if(Object.keys(errors).length){setLoginErrors(errors);return}
    setLoading(true);setLoginErrors({});setSuccess("");
    window.setTimeout(()=>{
      const account=accounts.find(item=>item.email.toLowerCase()===email.trim().toLowerCase()&&item.password===password);
      setLoading(false);
      if(!account){setLoginErrors({form:"Email hoặc mật khẩu không chính xác"});return}
      onAuthenticated(account,remember);
    },650);
  };
  const submitRegister=(event:React.FormEvent)=>{
    event.preventDefault();
    const errors:Record<string,string>={};
    if(!register.name.trim())errors.name="Vui lòng nhập họ và tên.";
    if(!register.email.trim())errors.email="Vui lòng nhập email.";
    else if(!emailValid(register.email))errors.email="Email không đúng định dạng.";
    else if(accounts.some(item=>item.email.toLowerCase()===register.email.trim().toLowerCase()))errors.email="Email này đã tồn tại trong hệ thống mock.";
    if(!register.password)errors.password="Vui lòng nhập mật khẩu.";
    if(!register.confirm)errors.confirm="Vui lòng xác nhận mật khẩu.";
    else if(register.password!==register.confirm)errors.confirm="Mật khẩu xác nhận không khớp.";
    if(!register.accepted)errors.accepted="Bạn cần đồng ý với Điều khoản sử dụng và Chính sách bảo mật.";
    setRegisterErrors(errors);
    if(Object.keys(errors).length)return;
    setLoading(true);
    window.setTimeout(()=>{
      const account:MockAccount={id:`USR-MOCK-${Date.now()}`,name:register.name.trim(),email:register.email.trim().toLowerCase(),password:register.password,role:"Buyer"};
      const next=[...accounts,account];
      setAccounts(next);localStorage.setItem(accountStorageKey,JSON.stringify(next));
      setEmail(account.email);setPassword(account.password);setRegister({name:"",email:"",password:"",confirm:"",accepted:false});setLoading(false);setView("login");setSuccess("Tạo tài khoản Buyer mock thành công. Bạn có thể đăng nhập ngay.");
    },650);
  };
  const submitForgot=(event:React.FormEvent)=>{
    event.preventDefault();
    const errors:Record<string,string>={};
    if(!resetEmail.trim())errors.email="Vui lòng nhập email.";
    else if(!emailValid(resetEmail))errors.email="Email không đúng định dạng.";
    else if(!accounts.some(item=>item.email.toLowerCase()===resetEmail.trim().toLowerCase()))errors.email="Không tìm thấy tài khoản mock với email này.";
    setResetErrors(errors);
    if(Object.keys(errors).length)return;
    setSuccess("Hệ thống prototype đã tiếp nhận yêu cầu. Không có email thật nào được gửi.");
  };
  const submitReset=(event:React.FormEvent)=>{
    event.preventDefault();
    const errors:Record<string,string>={};
    if(!resetPasswords.password)errors.password="Vui lòng nhập mật khẩu mới.";
    if(!resetPasswords.confirm)errors.confirm="Vui lòng xác nhận mật khẩu mới.";
    else if(resetPasswords.password!==resetPasswords.confirm)errors.confirm="Mật khẩu xác nhận không khớp.";
    setResetErrors(errors);
    if(Object.keys(errors).length)return;
    setLoading(true);
    window.setTimeout(()=>{
      const next=accounts.map(item=>item.email.toLowerCase()===resetEmail.trim().toLowerCase()?{...item,password:resetPasswords.password}:item);
      setAccounts(next);localStorage.setItem(accountStorageKey,JSON.stringify(next));setEmail(resetEmail);setPassword("");setResetPasswords({password:"",confirm:""});setLoading(false);setView("login");setSuccess("Mật khẩu mock đã được cập nhật. Vui lòng đăng nhập lại.");
    },600);
  };
  if(view==="expired")return <SessionExpired onLogin={()=>{setView("login");setSuccess("")}}/>;
  const title=view==="register"?"Tạo tài khoản":view==="forgot"?"Quên mật khẩu?":view==="reset"?"Đặt lại mật khẩu":"Đăng nhập";
  const description=view==="register"?"Tạo tài khoản người mua mới trên Project Nexus.":view==="forgot"?"Nhập email tài khoản để bắt đầu luồng khôi phục mô phỏng.":view==="reset"?"Thiết lập mật khẩu mới cho phiên prototype.":"Truy cập cổng làm việc phù hợp với vai trò của bạn.";
  return <div data-ui="auth-shell" className={"min-h-[100vh] grid [grid-template-columns:minmax(390px,.9fr)_minmax(570px,1.1fr)] [color:#172033] [background:#f4f8f6] [@media(width<=900px)]:[grid-template-columns:1fr]"}>
    <section data-ui="auth-showcase" className={"min-h-[100vh] p-[34px_42px] relative overflow-hidden flex flex-col [color:white] [background:linear-gradient(145deg,#0d2d23,#0d5f45_58%,#16835d)] [@media(width<=900px)]:hidden [&:before]:[content:''] [&:before]:absolute [&:before]:[border:1px_solid_rgba(255,255,255,.09)] [&:before]:rounded-[50%] [&:before]:w-[480px] [&:before]:h-[480px] [&:before]:right-[-240px] [&:before]:top-[-160px] [&:after]:[content:''] [&:after]:absolute [&:after]:[border:1px_solid_rgba(255,255,255,.09)] [&:after]:rounded-[50%] [&:after]:w-[330px] [&:after]:h-[330px] [&:after]:left-[-180px] [&:after]:bottom-[-150px] [&>footer]:relative [&>footer]:z-[1] [&>footer]:[color:#82af9e] [&>footer]:text-[8px]"}><AuthBrand/><div data-ui="auth-showcase-copy" className={"max-w-[570px] m-[auto_0] relative z-[1] [&_h1]:m-[18px_0_13px] [&_h1]:[color:white] [&_h1]:text-[42px] [&_h1]:leading-[1.08] [&_h1]:tracking-[-1.5px] [&>p]:max-w-[510px] [&>p]:m-[0] [&>p]:[color:#c0ddd2] [&>p]:text-[12px] [&>p]:leading-[1.7] [&>div]:mt-[34px] [&>div]:flex [&>div]:flex-col [&>div]:gap-[17px] [&>div>span]:flex [&>div>span]:items-center [&>div>span]:gap-[12px] [&>div>span>i]:w-[38px] [&>div>span>i]:h-[38px] [&>div>span>i]:[flex:0_0_auto] [&>div>span>i]:grid [&>div>span>i]:[place-items:center] [&>div>span>i]:[color:#8ee0bf] [&>div>span>i]:[background:rgba(255,255,255,.1)] [&>div>span>i]:[border:1px_solid_rgba(255,255,255,.08)] [&>div>span>i]:rounded-[9px] [&>div>span>span]:flex [&>div>span>span]:flex-col [&>div>span>span]:gap-[4px] [&>div_strong]:[color:white] [&>div_strong]:text-[10px] [&>div_small]:[color:#a8cfc0] [&>div_small]:text-[8px]"}><Badge tone="success">SRS VERSION 1.0 · PROTOTYPE</Badge><h1>Một tài khoản.<br/>Toàn bộ hệ sinh thái Nexus.</h1><p>Trải nghiệm mua sắm, bán hàng, vận hành và hỗ trợ trên một nền tảng thương mại điện tử và đấu giá minh bạch.</p><div>{[["shield","Phân quyền theo vai trò","Mỗi tài khoản chỉ truy cập đúng portal được cấp."],["activity","Phiên làm việc dùng chung","Trạng thái đăng nhập mock được duy trì trong trình duyệt."],["lock","Minh bạch phạm vi bảo mật","Đây là mô phỏng frontend, không thay thế xác thực máy chủ."]].map(item=><span key={item[1]}><i><Icon name={item[0] as IconName}/></i><span><strong>{item[1]}</strong><small>{item[2]}</small></span></span>)}</div></div><footer>© 2025 Project Nexus · Môi trường trải nghiệm frontend</footer></section>
    <main data-ui="auth-main" className={"min-h-[100vh] p-[32px] flex items-center justify-center overflow-auto [@media(width<=620px)]:p-[0] [@media(width<=620px)]:items-stretch [@media(620px<width<=900px)]:p-[20px] [[data-ui~=registration-shell]_&]:items-start [[data-ui~=registration-shell]_&]:pt-[32px]"}><div data-ui={`auth-card auth-card-${view}`} className={tailwindClasses(`auth-card auth-card-${view}`)}><div data-ui="auth-mobile-brand" className={"hidden [@media(width<=900px)]:min-h-[73px] [@media(width<=900px)]:p-[15px_20px] [@media(width<=900px)]:flex [@media(width<=900px)]:items-center [@media(width<=900px)]:[color:#17382f] [@media(width<=900px)]:[background:#f3faf7] [@media(width<=900px)]:[border-bottom:1px_solid_#e0ebe5]"}><AuthBrand/></div><header><span><Icon name={view==="register"?"user":view==="forgot"||view==="reset"?"lock":"shield"} size={21}/></span><div><h2>{title}</h2><p>{description}</p></div></header>
      {success&&<div data-ui="auth-success" className={"min-h-[39px] p-[8px_10px] flex items-center gap-[7px] text-[7px] leading-[1.45] m-[13px_22px_0] [color:#087d57] [background:#eaf8f2] [border:1px_solid_#cfe9dd] rounded-[6px] [@media(width<=620px)]:[margin-inline:18px] [[data-ui~=registration-form]_&]:text-[13px]"}><Icon name="check" size={14}/><span>{success}</span></div>}
      {view==="login"&&<form data-ui="auth-form" className={"p-[19px_22px_14px] flex flex-col gap-[13px] [@media(width<=620px)]:p-[17px_18px_13px] [&_label]:flex [&_label]:flex-col [&_label]:gap-[6px] [&_label>span]:flex [&_label>span]:items-center [&_label>span]:justify-between [&_label>span]:[color:#65738a] [&_label>span]:text-[7px] [&_label>span]:font-[850] [&_label>span>button]:p-[0] [&_label>span>button]:[color:#16835d] [&_label>span>button]:[background:transparent] [&_label>span>button]:[border:0] [&_label>span>button]:text-[inherit] [&_label>span>button]:font-[750] [&_label>div]:h-[41px] [&_label>div]:p-[0_10px] [&_label>div]:flex [&_label>div]:items-center [&_label>div]:gap-[8px] [&_label>div]:[color:#8290a4] [&_label>div]:[background:#fbfcfc] [&_label>div]:[border:1px_solid_#dce5e1] [&_label>div]:rounded-[7px] [&_label>div:focus-within]:[color:#16835d] [&_label>div:focus-within]:[background:white] [&_label>div:focus-within]:[border-color:#8fc9b1] [&_label>div:focus-within]:[box-shadow:0_0_0_3px_#edf8f3] [&_input]:min-w-[0] [&_input]:[flex:1] [&_input]:h-[100%] [&_input]:[color:#28364c] [&_input]:[background:transparent] [&_input]:[border:0] [&_input]:[outline:0] [&_input]:text-[9px] [&_label>div>button]:w-[28px] [&_label>div>button]:h-[28px] [&_label>div>button]:p-[0] [&_label>div>button]:grid [&_label>div>button]:[place-items:center] [&_label>div>button]:[color:#748197] [&_label>div>button]:[background:transparent] [&_label>div>button]:[border:0] [&_label>small]:[color:#c93640] [&_label>small]:text-[7px]"} onSubmit={submitLogin}>
        {loginErrors.form&&<div data-ui="auth-error-banner" className={"min-h-[39px] p-[8px_10px] flex items-center gap-[7px] text-[7px] leading-[1.45] [color:#a92d36] [background:#fff0f1] [border:1px_solid_#f2cfd3] rounded-[6px] [[data-ui~=registration-form]_&]:text-[13px]"}><Icon name="alert" size={14}/>{loginErrors.form}</div>}
        <label><span>ĐỊA CHỈ EMAIL</span><div data-ui={loginErrors.email?"error":""} className={tailwindClasses(loginErrors.email?"error":"")}><Icon name="message" size={15}/><input type="email" value={email} onChange={event=>setEmail(event.target.value)} placeholder="ten@nexus.vn" autoComplete="email"/></div>{loginErrors.email&&<small>{loginErrors.email}</small>}</label>
        <label><span>MẬT KHẨU <button className={"cursor-pointer"} type="button" onClick={()=>setView("forgot")}>Quên mật khẩu?</button></span><div data-ui={loginErrors.password?"error":""} className={tailwindClasses(loginErrors.password?"error":"")}><Icon name="lock" size={15}/><input type={showPassword?"text":"password"} value={password} onChange={event=>setPassword(event.target.value)} placeholder="Nhập mật khẩu" autoComplete="current-password"/><button className={"cursor-pointer"} type="button" onClick={()=>setShowPassword(value=>!value)} aria-label={showPassword?"Ẩn mật khẩu":"Hiện mật khẩu"}><Icon name={showPassword?"eye-off":"eye"} size={15}/></button></div>{loginErrors.password&&<small>{loginErrors.password}</small>}</label>
        <label data-ui="auth-remember" className={"flex-row! items-start gap-[7px]! [color:#65738a] cursor-pointer [&_input]:w-[14px] [&_input]:h-[14px] [&_input]:[flex:0_0_auto] [&_input]:[accent-color:#16835d] [&>span]:block! [&>span]:[color:#65738a]! [&>span]:text-[7px]! [&>span]:font-[500]! [&>span]:leading-[1.5] [&_b]:[color:#16835d]"}><input type="checkbox" checked={remember} onChange={event=>setRemember(event.target.checked)}/><span>Ghi nhớ đăng nhập trên trình duyệt này</span></label>
        <Button type="submit" disabled={loading}>{loading?<><span data-ui="auth-button-spinner" className={"w-[13px] h-[13px] [border:2px_solid_rgba(255,255,255,.45)] [border-top-color:white] rounded-[50%] animate-seller-notification-spin"}/>Đang đăng nhập...</>:"Đăng nhập"}</Button>
        <p data-ui="auth-switch" className={"[&_button]:p-[0] [&_button]:[color:#16835d] [&_button]:[background:transparent] [&_button]:[border:0] [&_button]:text-[inherit] [&_button]:font-[750] m-[0] [color:#7d899c] text-[8px] text-center [&_a]:[color:#16835d] [&_a]:font-[600] [[data-ui~=registration-form]_&]:text-[12px]"}>Chưa có tài khoản? <button className={"cursor-pointer"} type="button" onClick={()=>{setView("register");setSuccess("")}}>Đăng ký ngay</button></p>
      </form>}
      {view==="register"&&<form data-ui="auth-form" className={"p-[19px_22px_14px] flex flex-col gap-[13px] [@media(width<=620px)]:p-[17px_18px_13px] [&_label]:flex [&_label]:flex-col [&_label]:gap-[6px] [&_label>span]:flex [&_label>span]:items-center [&_label>span]:justify-between [&_label>span]:[color:#65738a] [&_label>span]:text-[7px] [&_label>span]:font-[850] [&_label>span>button]:p-[0] [&_label>span>button]:[color:#16835d] [&_label>span>button]:[background:transparent] [&_label>span>button]:[border:0] [&_label>span>button]:text-[inherit] [&_label>span>button]:font-[750] [&_label>div]:h-[41px] [&_label>div]:p-[0_10px] [&_label>div]:flex [&_label>div]:items-center [&_label>div]:gap-[8px] [&_label>div]:[color:#8290a4] [&_label>div]:[background:#fbfcfc] [&_label>div]:[border:1px_solid_#dce5e1] [&_label>div]:rounded-[7px] [&_label>div:focus-within]:[color:#16835d] [&_label>div:focus-within]:[background:white] [&_label>div:focus-within]:[border-color:#8fc9b1] [&_label>div:focus-within]:[box-shadow:0_0_0_3px_#edf8f3] [&_input]:min-w-[0] [&_input]:[flex:1] [&_input]:h-[100%] [&_input]:[color:#28364c] [&_input]:[background:transparent] [&_input]:[border:0] [&_input]:[outline:0] [&_input]:text-[9px] [&_label>div>button]:w-[28px] [&_label>div>button]:h-[28px] [&_label>div>button]:p-[0] [&_label>div>button]:grid [&_label>div>button]:[place-items:center] [&_label>div>button]:[color:#748197] [&_label>div>button]:[background:transparent] [&_label>div>button]:[border:0] [&_label>small]:[color:#c93640] [&_label>small]:text-[7px]"} onSubmit={submitRegister}>
        <label><span>HỌ VÀ TÊN</span><div data-ui={registerErrors.name?"error":""} className={tailwindClasses(registerErrors.name?"error":"")}><Icon name="user" size={15}/><input value={register.name} onChange={event=>setRegister(current=>({...current,name:event.target.value}))} placeholder="Nhập họ và tên"/></div>{registerErrors.name&&<small>{registerErrors.name}</small>}</label>
        <label><span>ĐỊA CHỈ EMAIL</span><div data-ui={registerErrors.email?"error":""} className={tailwindClasses(registerErrors.email?"error":"")}><Icon name="message" size={15}/><input type="email" value={register.email} onChange={event=>setRegister(current=>({...current,email:event.target.value}))} placeholder="ten@email.com"/></div>{registerErrors.email&&<small>{registerErrors.email}</small>}</label>
        <div data-ui="auth-form-row" className={"grid [grid-template-columns:1fr_1fr] gap-[10px] [@media(width<=620px)]:[grid-template-columns:1fr]"}><label><span>MẬT KHẨU</span><div data-ui={registerErrors.password?"error":""} className={tailwindClasses(registerErrors.password?"error":"")}><Icon name="lock" size={15}/><input type="password" value={register.password} onChange={event=>setRegister(current=>({...current,password:event.target.value}))} placeholder="Nhập mật khẩu"/></div>{registerErrors.password&&<small>{registerErrors.password}</small>}</label><label><span>XÁC NHẬN MẬT KHẨU</span><div data-ui={registerErrors.confirm?"error":""} className={tailwindClasses(registerErrors.confirm?"error":"")}><Icon name="lock" size={15}/><input type="password" value={register.confirm} onChange={event=>setRegister(current=>({...current,confirm:event.target.value}))} placeholder="Nhập lại mật khẩu"/></div>{registerErrors.confirm&&<small>{registerErrors.confirm}</small>}</label></div>
        <label data-ui="auth-remember" className={"flex-row! items-start gap-[7px]! [color:#65738a] cursor-pointer [&_input]:w-[14px] [&_input]:h-[14px] [&_input]:[flex:0_0_auto] [&_input]:[accent-color:#16835d] [&>span]:block! [&>span]:[color:#65738a]! [&>span]:text-[7px]! [&>span]:font-[500]! [&>span]:leading-[1.5] [&_b]:[color:#16835d]"}><input type="checkbox" checked={register.accepted} onChange={event=>setRegister(current=>({...current,accepted:event.target.checked}))}/><span>Tôi đồng ý với <b>Điều khoản sử dụng</b> và <b>Chính sách bảo mật</b>.</span></label>{registerErrors.accepted&&<small data-ui="auth-standalone-error" className={"[color:#c93640] text-[7px]"}>{registerErrors.accepted}</small>}
        <Button type="submit" disabled={loading}>{loading?"Đang tạo tài khoản...":"Tạo tài khoản"}</Button><p data-ui="auth-switch" className={"[&_button]:p-[0] [&_button]:[color:#16835d] [&_button]:[background:transparent] [&_button]:[border:0] [&_button]:text-[inherit] [&_button]:font-[750] m-[0] [color:#7d899c] text-[8px] text-center [&_a]:[color:#16835d] [&_a]:font-[600] [[data-ui~=registration-form]_&]:text-[12px]"}>Đã có tài khoản? <button className={"cursor-pointer"} type="button" onClick={()=>setView("login")}>Quay lại đăng nhập</button></p>
      </form>}
      {view==="forgot"&&<form data-ui="auth-form" className={"p-[19px_22px_14px] flex flex-col gap-[13px] [@media(width<=620px)]:p-[17px_18px_13px] [&_label]:flex [&_label]:flex-col [&_label]:gap-[6px] [&_label>span]:flex [&_label>span]:items-center [&_label>span]:justify-between [&_label>span]:[color:#65738a] [&_label>span]:text-[7px] [&_label>span]:font-[850] [&_label>span>button]:p-[0] [&_label>span>button]:[color:#16835d] [&_label>span>button]:[background:transparent] [&_label>span>button]:[border:0] [&_label>span>button]:text-[inherit] [&_label>span>button]:font-[750] [&_label>div]:h-[41px] [&_label>div]:p-[0_10px] [&_label>div]:flex [&_label>div]:items-center [&_label>div]:gap-[8px] [&_label>div]:[color:#8290a4] [&_label>div]:[background:#fbfcfc] [&_label>div]:[border:1px_solid_#dce5e1] [&_label>div]:rounded-[7px] [&_label>div:focus-within]:[color:#16835d] [&_label>div:focus-within]:[background:white] [&_label>div:focus-within]:[border-color:#8fc9b1] [&_label>div:focus-within]:[box-shadow:0_0_0_3px_#edf8f3] [&_input]:min-w-[0] [&_input]:[flex:1] [&_input]:h-[100%] [&_input]:[color:#28364c] [&_input]:[background:transparent] [&_input]:[border:0] [&_input]:[outline:0] [&_input]:text-[9px] [&_label>div>button]:w-[28px] [&_label>div>button]:h-[28px] [&_label>div>button]:p-[0] [&_label>div>button]:grid [&_label>div>button]:[place-items:center] [&_label>div>button]:[color:#748197] [&_label>div>button]:[background:transparent] [&_label>div>button]:[border:0] [&_label>small]:[color:#c93640] [&_label>small]:text-[7px]"} onSubmit={submitForgot}>
        <div data-ui="auth-mock-note" className={"min-h-[54px] p-[9px_10px] flex items-center gap-[8px] [color:#16835d] [background:#edf8f3] [border:1px_solid_#d7ebe2] rounded-[7px] [&_span]:flex [&_span]:flex-col [&_span]:gap-[4px] [&_strong]:[color:#354258] [&_strong]:text-[8px] [&_small]:[color:#71877d] [&_small]:text-[6px]"}><Icon name="activity" size={14}/><span><strong>Luồng khôi phục mô phỏng</strong><small>Hệ thống không gửi email thật hoặc gọi nhà cung cấp bên ngoài.</small></span></div>
        <label><span>EMAIL TÀI KHOẢN</span><div data-ui={resetErrors.email?"error":""} className={tailwindClasses(resetErrors.email?"error":"")}><Icon name="message" size={15}/><input type="email" value={resetEmail} onChange={event=>{setResetEmail(event.target.value);setSuccess("")}} placeholder="Nhập email đã đăng ký"/></div>{resetErrors.email&&<small>{resetErrors.email}</small>}</label>
        <Button type="submit">Gửi yêu cầu đặt lại mật khẩu</Button>{success&&<Button type="button" variant="secondary" onClick={()=>{setView("reset");setResetErrors({});setSuccess("")}}>Tiếp tục đặt lại mật khẩu</Button>}<p data-ui="auth-switch" className={"[&_button]:p-[0] [&_button]:[color:#16835d] [&_button]:[background:transparent] [&_button]:[border:0] [&_button]:text-[inherit] [&_button]:font-[750] m-[0] [color:#7d899c] text-[8px] text-center [&_a]:[color:#16835d] [&_a]:font-[600] [[data-ui~=registration-form]_&]:text-[12px]"}><button className={"cursor-pointer"} type="button" onClick={()=>{setView("login");setSuccess("")}}>← Quay lại đăng nhập</button></p>
      </form>}
      {view==="reset"&&<form data-ui="auth-form" className={"p-[19px_22px_14px] flex flex-col gap-[13px] [@media(width<=620px)]:p-[17px_18px_13px] [&_label]:flex [&_label]:flex-col [&_label]:gap-[6px] [&_label>span]:flex [&_label>span]:items-center [&_label>span]:justify-between [&_label>span]:[color:#65738a] [&_label>span]:text-[7px] [&_label>span]:font-[850] [&_label>span>button]:p-[0] [&_label>span>button]:[color:#16835d] [&_label>span>button]:[background:transparent] [&_label>span>button]:[border:0] [&_label>span>button]:text-[inherit] [&_label>span>button]:font-[750] [&_label>div]:h-[41px] [&_label>div]:p-[0_10px] [&_label>div]:flex [&_label>div]:items-center [&_label>div]:gap-[8px] [&_label>div]:[color:#8290a4] [&_label>div]:[background:#fbfcfc] [&_label>div]:[border:1px_solid_#dce5e1] [&_label>div]:rounded-[7px] [&_label>div:focus-within]:[color:#16835d] [&_label>div:focus-within]:[background:white] [&_label>div:focus-within]:[border-color:#8fc9b1] [&_label>div:focus-within]:[box-shadow:0_0_0_3px_#edf8f3] [&_input]:min-w-[0] [&_input]:[flex:1] [&_input]:h-[100%] [&_input]:[color:#28364c] [&_input]:[background:transparent] [&_input]:[border:0] [&_input]:[outline:0] [&_input]:text-[9px] [&_label>div>button]:w-[28px] [&_label>div>button]:h-[28px] [&_label>div>button]:p-[0] [&_label>div>button]:grid [&_label>div>button]:[place-items:center] [&_label>div>button]:[color:#748197] [&_label>div>button]:[background:transparent] [&_label>div>button]:[border:0] [&_label>small]:[color:#c93640] [&_label>small]:text-[7px]"} onSubmit={submitReset}>
        <div data-ui="auth-reset-account" className={"min-h-[54px] p-[9px_10px] flex items-center gap-[8px] [color:#16835d] [background:#edf8f3] [border:1px_solid_#d7ebe2] rounded-[7px] [&_span]:flex [&_span]:flex-col [&_span]:gap-[4px] [&_strong]:[color:#354258] [&_strong]:text-[8px] [&_small]:[color:#71877d] [&_small]:text-[6px]"}><Icon name="user" size={14}/><span><small>TÀI KHOẢN ĐANG KHÔI PHỤC</small><strong>{resetEmail}</strong></span></div>
        <label><span>MẬT KHẨU MỚI</span><div data-ui={resetErrors.password?"error":""} className={tailwindClasses(resetErrors.password?"error":"")}><Icon name="lock" size={15}/><input type="password" value={resetPasswords.password} onChange={event=>setResetPasswords(current=>({...current,password:event.target.value}))} placeholder="Nhập mật khẩu mới"/></div>{resetErrors.password&&<small>{resetErrors.password}</small>}</label>
        <label><span>XÁC NHẬN MẬT KHẨU MỚI</span><div data-ui={resetErrors.confirm?"error":""} className={tailwindClasses(resetErrors.confirm?"error":"")}><Icon name="lock" size={15}/><input type="password" value={resetPasswords.confirm} onChange={event=>setResetPasswords(current=>({...current,confirm:event.target.value}))} placeholder="Nhập lại mật khẩu mới"/></div>{resetErrors.confirm&&<small>{resetErrors.confirm}</small>}</label>
        <Button type="submit" disabled={loading}>{loading?"Đang cập nhật...":"Cập nhật mật khẩu"}</Button><p data-ui="auth-switch" className={"[&_button]:p-[0] [&_button]:[color:#16835d] [&_button]:[background:transparent] [&_button]:[border:0] [&_button]:text-[inherit] [&_button]:font-[750] m-[0] [color:#7d899c] text-[8px] text-center [&_a]:[color:#16835d] [&_a]:font-[600] [[data-ui~=registration-form]_&]:text-[12px]"}><button className={"cursor-pointer"} type="button" onClick={()=>setView("login")}>← Quay lại đăng nhập</button></p>
      </form>}
      {view==="login"&&<section data-ui="auth-demo" className={"m-[0_22px_18px] p-[14px] [background:#f5f9f7] [border:1px_solid_#e0eae5] rounded-[9px] [@media(width<=620px)]:[margin-inline:18px] [&>div:first-child]:mb-[10px] [&>div:first-child]:flex [&>div:first-child]:items-center [&>div:first-child]:justify-between [@media(width<=620px)]:[&>div:first-child]:items-start [@media(width<=620px)]:[&>div:first-child]:flex-col [@media(width<=620px)]:[&>div:first-child]:gap-[4px] [&>div:first-child_strong]:[color:#354258] [&>div:first-child_strong]:text-[9px] [&>div:first-child_small]:[color:#8491a5] [&>div:first-child_small]:text-[6px] [&>div:nth-child(2)]:grid [&>div:nth-child(2)]:[grid-template-columns:1fr_1fr] [&>div:nth-child(2)]:gap-[7px] [@media(width<=620px)]:[&>div:nth-child(2)]:[grid-template-columns:1fr] [&_article]:min-h-[57px] [&_article]:p-[7px_8px] [&_article]:grid [&_article]:[grid-template-columns:29px_1fr_auto] [&_article]:items-center [&_article]:gap-[7px] [&_article]:[background:white] [&_article]:[border:1px_solid_#e0e7e3] [&_article]:rounded-[7px] [&_article>i]:w-[28px] [&_article>i]:h-[28px] [&_article>i]:grid [&_article>i]:[place-items:center] [&_article>i]:[color:#16835d] [&_article>i]:[background:#e8f7f0] [&_article>i]:rounded-[7px] [&_article>span]:min-w-[0] [&_article>span]:flex [&_article>span]:flex-col [&_article>span]:gap-[4px] [&_article_strong]:[color:#354258] [&_article_strong]:text-[7px] [&_article_small]:overflow-hidden [&_article_small]:[color:#7d899c] [&_article_small]:text-[6px] [&_article_small]:[text-overflow:ellipsis] [&_article_button]:p-[4px_6px] [&_article_button]:[color:#16835d] [&_article_button]:[background:#edf8f3] [&_article_button]:[border:0] [&_article_button]:rounded-[5px] [&_article_button]:text-[5px] [&_article_button]:font-[800] [&_article_button:hover]:[color:white] [&_article_button:hover]:[background:#16835d] [&>p]:m-[10px_0_0] [&>p]:[color:#7d899c] [&>p]:text-[6px] [&>p]:text-center [&>p_b]:[color:#16835d]"}><div><strong>Tài khoản dùng thử</strong><small>Chọn một tài khoản để tự động điền thông tin</small></div><div>{demoAccounts.map(demo=>accounts.find(account=>account.id===demo.id)??demo).map(account=><article key={account.id}><i><Icon name={roleIcons[account.role]} size={16}/></i><span><strong>{roleLabels[account.role]}</strong><small>{account.email}</small></span><button className={"cursor-pointer"} onClick={()=>chooseDemo(account)}>Dùng tài khoản này</button></article>)}</div><p>Mật khẩu mặc định cho cả 4 tài khoản dùng thử: <b>123</b></p></section>}
      <footer><Icon name="shield" size={12}/> Phiên và tài khoản chỉ được lưu cục bộ để phục vụ prototype.</footer>
    </div></main>
  </div>;
}

export function SessionExpired({ onLogin }: { onLogin: () => void }) {
  return <div data-ui="auth-status-page" className={"min-h-[100vh] p-[24px] grid [place-items:center] [background:radial-gradient(circle_at_50%_20%,#edf8f3,#f4f8f6_55%)] [@media(width<=620px)]:p-[14px] [&>div]:w-[min(480px,100%)] [&>div]:p-[34px] [&>div]:flex [&>div]:flex-col [&>div]:items-center [&>div]:gap-[11px] [&>div]:[background:white] [&>div]:[border:1px_solid_#dfe8e3] [&>div]:rounded-[14px] [&>div]:[box-shadow:0_18px_45px_rgba(18,58,44,.12)] [&>div]:text-center [@media(width<=620px)]:[&>div]:p-[25px_18px] [&>div>span:first-child]:w-[57px] [&>div>span:first-child]:h-[57px] [&>div>span:first-child]:grid [&>div>span:first-child]:[place-items:center] [&>div>span:first-child]:[color:#16835d] [&>div>span:first-child]:[background:#e8f7f0] [&>div>span:first-child]:rounded-[50%] [&_h1]:m-[3px_0_0] [&_h1]:[color:#17243a] [&_h1]:text-[22px] [&_p]:max-w-[390px] [&_p]:m-[0] [&_p]:[color:#718096] [&_p]:text-[9px] [&_p]:leading-[1.65] [&_p_b]:[color:#354258] [&>div>div]:flex [&>div>div]:gap-[7px] [&>div>small]:[color:#8a96a8] [&>div>small]:text-[6px] [&>div>small]:leading-[1.5]"}><div><span><Icon name="clock" size={27}/></span><Badge tone="warning">PHIÊN KHÔNG CÒN HIỆU LỰC</Badge><h1>Phiên đăng nhập đã hết hạn</h1><p>Phiên làm việc mock không còn hiệu lực hoặc đã bị xóa. Vui lòng đăng nhập lại để tiếp tục sử dụng Project Nexus.</p><Button icon="lock" onClick={onLogin}>Đăng nhập lại</Button><small>Đây là trạng thái mô phỏng phía frontend, không phải xác nhận từ máy chủ.</small></div></div>;
}

export function AccessDenied({ currentRole, requestedRole, onBack, onLogout }: { currentRole:Role; requestedRole:Role; onBack:()=>void; onLogout:()=>void }) {
  return <div data-ui="auth-status-page" className={"min-h-[100vh] p-[24px] grid [place-items:center] [background:radial-gradient(circle_at_50%_20%,#edf8f3,#f4f8f6_55%)] [@media(width<=620px)]:p-[14px] [&>div]:w-[min(480px,100%)] [&>div]:p-[34px] [&>div]:flex [&>div]:flex-col [&>div]:items-center [&>div]:gap-[11px] [&>div]:[background:white] [&>div]:[border:1px_solid_#dfe8e3] [&>div]:rounded-[14px] [&>div]:[box-shadow:0_18px_45px_rgba(18,58,44,.12)] [&>div]:text-center [@media(width<=620px)]:[&>div]:p-[25px_18px] [&>div>span:first-child]:w-[57px] [&>div>span:first-child]:h-[57px] [&>div>span:first-child]:grid [&>div>span:first-child]:[place-items:center] [&>div>span:first-child]:[color:#16835d] [&>div>span:first-child]:[background:#e8f7f0] [&>div>span:first-child]:rounded-[50%] [&_h1]:m-[3px_0_0] [&_h1]:[color:#17243a] [&_h1]:text-[22px] [&_p]:max-w-[390px] [&_p]:m-[0] [&_p]:[color:#718096] [&_p]:text-[9px] [&_p]:leading-[1.65] [&_p_b]:[color:#354258] [&>div>div]:flex [&>div>div]:gap-[7px] [&>div>small]:[color:#8a96a8] [&>div>small]:text-[6px] [&>div>small]:leading-[1.5]"}><div><span data-ui="danger" className={"[[data-ui~=row-action-popover]_&:is(button)]:[color:#cf3540] [[data-ui~=row-action-popover]_&:is(button):hover]:[color:#b5222d] [[data-ui~=row-action-popover]_&:is(button):hover]:[background:#fff0f1] [[data-ui~=my-auction-kpis]_&_strong]:[color:#cf3540] [[data-ui~=my-auction-kpis]_&_span_i]:[color:#cf3540] [[data-ui~=my-auction-kpis]_&_span_i]:[background:#ffe9eb] [[data-ui~=my-auction-kpis]_&:after]:[background:#dc3c45] [[data-ui~=admin-trust-score]>&:is(i)]:[border-color:#df3945] [[data-ui~=admin-trust-score]>&:is(i)+span_b]:[color:#cf3540] [[data-ui~=seller-reputation-kpis]_&_strong]:[color:#cf3540] [[data-ui~=seller-reputation-kpis]_&:after]:[background:#dc3c45] [[data-ui~=seller-shipment-kpis]_&_strong]:[color:#cf3540] [[data-ui~=seller-shipment-kpis]_&:after]:[background:#dc3c45] [[data-ui~=seller-order-kpis]_&_strong]:[color:#cf3540] [[data-ui~=seller-order-kpis]_&:after]:[background:#dc3c45] [[data-ui~=shipping-kpis]_&_strong]:[color:#cf3540] [[data-ui~=shipping-kpis]_&>b]:[color:#cf3540] [[data-ui~=shipping-kpis]_&_span_i]:[color:#cf3540] [[data-ui~=shipping-kpis]_&_span_i]:[background:#ffe9eb] [[data-ui~=shipping-kpis]_&:after]:[background:#dc3541] [[data-ui~=reputation-engine-grid]_&_strong]:[color:#b72c36] [[data-ui~=reputation-engine-grid]_&_strong]:text-[14px] [[data-ui~=reputation-engine-grid]_&_b]:[color:#b72c36] [[data-ui~=reputation-engine-grid]_&_b]:[background:#ffe9eb] [[data-ui~=auth-status-page]>div>&:is(span)]:[color:#c93640] [[data-ui~=auth-status-page]>div>&:is(span)]:[background:#fff0f1]"}><Icon name="shield" size={27}/></span><Badge tone="danger">TRUY CẬP BỊ TỪ CHỐI</Badge><h1>Bạn không có quyền truy cập</h1><p>Tài khoản <b>{roleLabels[currentRole]}</b> không được phép mở portal dành cho <b>{roleLabels[requestedRole]}</b>.</p><div><Button icon="home" onClick={onBack}>Quay lại trang của tôi</Button><Button variant="secondary" icon="logout" onClick={onLogout}>Đăng xuất</Button></div><small>Phân quyền này chỉ được mô phỏng ở frontend và không thay thế RBAC phía máy chủ.</small></div></div>;
}

export function App() {
  const [accounts,setAccounts]=useState<MockAccount[]>(readMockAccounts);
  const [session,setSession]=useState<MockSession|null>(readMockSession);
  const [authView,setAuthView]=useState<AuthView>("login");
  const [role, setRole] = useState<Role>(()=>readMockSession()?.role??"Administrator");
  const [active, setActive] = useState(()=>{const stored=readMockSession();return stored?nav[stored.role][0].items[0][0]:"Tổng quan"});
  const [query, setQuery] = useState("");
  const [sellerOrderTarget,setSellerOrderTarget]=useState("");
  const [sellerShipmentTarget,setSellerShipmentTarget]=useState("");
  const [deniedRole,setDeniedRole]=useState<Role|null>(null);
  const clearStoredSession=()=>{localStorage.removeItem(sessionStorageKey);sessionStorage.removeItem(sessionStorageKey)};
  const logout=()=>{clearStoredSession();setSession(null);setDeniedRole(null);setAuthView("login");setSellerOrderTarget("");setSellerShipmentTarget("")};
  const expireSession=()=>{clearStoredSession();setSession(null);setDeniedRole(null);setAuthView("expired")};
  const authenticate=(account:MockAccount,remember:boolean)=>{
    const nextSession:MockSession={id:account.id,name:account.name,email:account.email,role:account.role,expiresAt:Date.now()+8*60*60*1000};
    clearStoredSession();
    (remember?localStorage:sessionStorage).setItem(sessionStorageKey,JSON.stringify(nextSession));
    setSession(nextSession);setRole(account.role);setActive(nav[account.role][0].items[0][0]);setDeniedRole(null);setSellerOrderTarget("");setSellerShipmentTarget("");
  };
  useEffect(()=>{
    if(!session)return;
    const remaining=session.expiresAt-Date.now();
    if(remaining<=0){expireSession();return}
    const timer=window.setTimeout(expireSession,remaining);
    return()=>window.clearTimeout(timer);
  },[session]);
  const switchRole = (next: Role) => {
    if(!session)return;
    if(next!==session.role){setDeniedRole(next);return}
    setRole(next);setActive(nav[next][0].items[0][0]);setSellerOrderTarget("");setSellerShipmentTarget("");
  };
  if(!session)return <AuthenticationModule view={authView} setView={setAuthView} accounts={accounts} setAccounts={setAccounts} onAuthenticated={authenticate}/>;
  if(deniedRole||role!==session.role)return <AccessDenied currentRole={session.role} requestedRole={deniedRole??role} onBack={()=>{setDeniedRole(null);setRole(session.role);setActive(nav[session.role][0].items[0][0])}} onLogout={logout}/>;
  let content: ReactNode;
  if (role === "Administrator") content = active === "Tổng quan" ? <AdminDashboard onNavigate={setActive}/> : <DataWorkspace page={active} query={query} admin/>;
  else if (role === "Buyer") content = <Storefront page={active} onNavigate={setActive} onLogout={logout} onExpire={expireSession}/>;
  else content = <PortalDashboard role={role} page={active} sellerOrderTarget={sellerOrderTarget} sellerShipmentTarget={sellerShipmentTarget} onClearSellerOrderTarget={()=>setSellerOrderTarget("")} onClearSellerShipmentTarget={()=>setSellerShipmentTarget("")} onNavigate={(page,targetId)=>{if(page==="Fulfillment & Shipping"){setSellerShipmentTarget(targetId??"");setSellerOrderTarget("")}else{setSellerOrderTarget(targetId??"");setSellerShipmentTarget("")}setActive(page)}}/>;
  if (role === "Buyer") return <DemoBuyerPortal key={session.id} active={active} onNavigate={setActive} user={session} onLogout={logout} onRoleChange={switchRole}>{content}</DemoBuyerPortal>;
  return <div data-ui={`app-shell ${role==="Administrator"?"admin-shell-theme":""} ${role==="Administrator"&&active==="Cấu hình hệ thống"?"system-config-shell":""} ${role==="Administrator"&&active==="Event Logs"?"event-logs-shell":""}`} className={tailwindClasses(`app-shell ${role==="Administrator"?"admin-shell-theme":""} ${role==="Administrator"&&active==="Cấu hình hệ thống"?"system-config-shell":""} ${role==="Administrator"&&active==="Event Logs"?"event-logs-shell":""}`)}><Sidebar role={role} active={active} setActive={value=>{setActive(value);if(value!=="Đơn hàng")setSellerOrderTarget("");if(value!=="Fulfillment & Shipping")setSellerShipmentTarget("")}} user={session} onLogout={logout} onExpire={expireSession}/><main data-ui="main" className={"ml-[242px] w-[calc(100%_-_242px)] [@media(width<=1250px)]:ml-[210px] [@media(width<=1250px)]:w-[calc(100%_-_210px)] [[data-ui~=admin-shell-theme]_&]:min-h-[100vh] [[data-ui~=admin-shell-theme]_&]:[background:#f4f8f6] [[data-ui~=event-logs-shell]_&]:[background:#f6f7fb] [@media(width<=900px)]:[[data-ui~=live-shell]_&]:ml-[0] [@media(width<=900px)]:[[data-ui~=live-shell]_&]:w-[100%]"}><Header role={role} setRole={switchRole} onSearch={setQuery} onNotifications={()=>setActive("Thông báo")}/>{content}</main></div>;
}

export default App;
