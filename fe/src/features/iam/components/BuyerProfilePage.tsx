import { useState } from 'react';
import { useAuth } from '../../../context/AuthContext';
import { useBuyerProfile } from '../hooks/use-buyer-profile';
import { BuyerProfileForm, profileButtonClass } from './BuyerProfileForm';
import { BuyerChangePasswordForm } from './BuyerChangePasswordForm';
import { Icon } from '../../../components/common/primitives';

const cardClass = 'overflow-hidden rounded-2xl border border-slate-200/80 bg-white shadow-[0_4px_24px_-16px_rgba(15,55,43,.2)]';
const secondaryButtonClass = 'inline-flex items-center justify-center gap-2 rounded-xl border border-emerald-200 bg-white px-4 py-2.5 text-sm font-semibold text-emerald-700 transition hover:border-emerald-400 hover:bg-emerald-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-700 disabled:opacity-50 motion-reduce:transition-none';

function ProfileDetails({ items }: { items: [string, string | null | undefined][] }) {
  return <dl className="grid gap-x-10 sm:grid-cols-2">{items.map(([label, value]) =>
    <div key={label} className="min-w-0 border-b border-slate-100 py-4 last:border-0">
      <dt className="text-xs font-medium text-slate-500">{label}</dt>
      <dd className="mt-2 break-words text-sm font-medium leading-6 text-slate-800">{value || 'Chưa cập nhật'}</dd>
    </div>)}
  </dl>;
}

export function BuyerProfilePage() {
  const auth = useAuth();
  const state = useBuyerProfile();
  const [mode, setMode] = useState<'view' | 'edit' | 'password'>('view');
  const rawPermissions = auth.session?.user.permissions;
  const isBuyerRole = Boolean(auth.session?.user.roles?.includes('BUYER'));
  const hasPermission = (code: string) => (rawPermissions ? rawPermissions.includes(code) : isBuyerRole);
  const profile = state.profile;
  const genderLabels = {MALE:'Nam',FEMALE:'Nữ',OTHER:'Khác',UNSPECIFIED:'Không muốn tiết lộ'};
  return <div className="mx-auto max-w-[1440px] space-y-6 px-5 pb-24 pt-7 text-slate-800">
    <nav aria-label="Đường dẫn" className="flex items-center gap-2 text-xs text-slate-500"><a className="text-emerald-700 hover:underline" href="/buyer">Trang chủ</a><Icon name="chevron" size={12}/>Hồ sơ cá nhân</nav>
    <header className="pb-1"><h1 className="text-[28px] font-semibold tracking-tight">Hồ sơ cá nhân</h1><p className="mt-2 text-sm text-slate-500">Thông tin cá nhân, địa chỉ và bảo mật tài khoản.</p>
    </header>
    {state.error && <p role="alert" className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-800">{state.error}</p>}
    {state.notice && <p role="status" className="rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-800">{state.notice}</p>}
    {state.loading ? <p role="status" className="p-8 text-center">Đang tải thông tin tài khoản…</p> : state.passwordChanged ? <button onClick={state.login} className={profileButtonClass}>Đăng nhập lại</button> : !profile ? <div className={cardClass + ' p-8 text-center'}><p>No Data</p><button className={profileButtonClass + ' mt-4'} onClick={state.retry}>Thử lại</button></div> : <div className="grid items-start gap-6 md:grid-cols-[240px_minmax(0,1fr)]">
      <aside className={cardClass + ' md:sticky md:top-32'}>
        <div className="relative h-20 overflow-hidden bg-[linear-gradient(120deg,#064e3b,#16835d)]"><span aria-hidden="true" className="absolute -right-6 -top-12 size-40 rounded-full border border-white/10"/><span aria-hidden="true" className="absolute -right-1 -top-7 size-28 rounded-full border border-white/10"/></div>
        <div className="relative px-6 pb-6"><div className="-mt-8 mb-4 grid size-16 place-items-center rounded-2xl border-4 border-white bg-emerald-100 text-xl font-semibold text-emerald-800 shadow-sm">{profile.fullName.trim().split(/\s+/).map(part=>part[0]).slice(-2).join('')}</div><h2 className="break-words text-base font-semibold">{profile.fullName}</h2><p className="mt-1 break-all text-xs leading-5 text-slate-500">{profile.email}</p></div>
        <nav aria-label="Tài khoản cá nhân" className="grid gap-1 border-t border-slate-100 p-3 text-sm">
          <button type="button" aria-current={mode !== 'password' ? 'page' : undefined} disabled={state.busy} onClick={()=>setMode('view')} className={'flex items-center gap-3 rounded-xl px-3 py-3 text-left font-medium transition disabled:opacity-50 motion-reduce:transition-none ' + (mode !== 'password' ? 'bg-emerald-50 text-emerald-800' : 'text-slate-600 hover:bg-slate-50')}><Icon name="user" size={17}/>Thông tin cá nhân</button>
          {hasPermission('PROFILE.CHANGE_PASSWORD') && <button type="button" aria-current={mode === 'password' ? 'page' : undefined} disabled={state.busy} onClick={()=>setMode('password')} className={'flex items-center gap-3 rounded-xl px-3 py-3 text-left font-medium transition disabled:opacity-50 motion-reduce:transition-none ' + (mode === 'password' ? 'bg-emerald-50 text-emerald-800' : 'text-slate-600 hover:bg-slate-50')}><Icon name="lock" size={17}/>Bảo mật tài khoản</button>}
          <div className="mx-3 my-2 h-px bg-slate-100"/>
          <a href="/buyer/orders" className="flex items-center gap-3 rounded-xl px-3 py-3 text-slate-600 transition hover:bg-slate-50 hover:text-emerald-700"><Icon name="bag" size={17}/>Đơn hàng của tôi</a>
          <a href="/buyer/my-auctions" className="flex items-center gap-3 rounded-xl px-3 py-3 text-slate-600 transition hover:bg-slate-50 hover:text-emerald-700"><Icon name="gavel" size={17}/>Đấu giá của tôi</a>
          <a href="/buyer/notifications" className="flex items-center gap-3 rounded-xl px-3 py-3 text-slate-600 transition hover:bg-slate-50 hover:text-emerald-700"><Icon name="bell" size={17}/>Thông báo</a>
        </nav>
      </aside>
      <div className="min-w-0 space-y-5 motion-safe:animate-login-enter">
        <section className={cardClass}>
          <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-100 px-6 py-5 sm:px-7"><div className="flex items-center gap-3"><span className="grid size-10 place-items-center rounded-xl bg-emerald-50 text-emerald-700"><Icon name={mode === 'password' ? 'lock' : 'user'} size={19}/></span><div><h2 className="text-base font-semibold">{mode === 'password' ? 'Đổi mật khẩu' : mode === 'edit' ? 'Chỉnh sửa hồ sơ' : 'Thông tin cá nhân'}</h2><p className="mt-1 text-xs text-slate-500">{mode === 'password' ? 'Cập nhật mật khẩu cho tài khoản của bạn.' : 'Thông tin được sử dụng cho tài khoản của bạn.'}</p></div></div>
            {mode === 'view' && hasPermission('PROFILE.UPDATE') && <button className={secondaryButtonClass} onClick={()=>setMode('edit')}><Icon name="settings" size={15}/>Chỉnh sửa hồ sơ</button>}
          </div>
          <div className="px-6 pb-6 pt-2 sm:px-7">
            {mode === 'edit' ? <div className="pt-4"><BuyerProfileForm profile={profile} busy={state.busy} onSave={state.save} onCancel={()=>setMode('view')}/></div> : mode === 'password' ? <div className="max-w-xl pt-4"><BuyerChangePasswordForm busy={state.busy} onSubmit={state.changePassword} onCancel={()=>setMode('view')}/></div> : <ProfileDetails items={[
              ['Họ và tên',profile.fullName],['Tên đăng nhập',profile.username],['Email',profile.email],['Số điện thoại',profile.phone],
              ['Số giấy tờ định danh',profile.identityNumber],['Giới tính',genderLabels[profile.gender]],['Ngày sinh',profile.dateOfBirth?.split('-').reverse().join('/')],
            ]}/>}
          </div>
        </section>
        {mode === 'view' && <>
          <section className={cardClass}><div className="flex items-center gap-3 border-b border-slate-100 px-6 py-5 sm:px-7"><span className="grid size-10 place-items-center rounded-xl bg-emerald-50 text-emerald-700"><Icon name="truck" size={19}/></span><div><h2 className="text-base font-semibold">Địa chỉ mặc định</h2><p className="mt-1 text-xs text-slate-500">Thông tin liên hệ và nhận hàng.</p></div></div><div className="px-6 pb-6 pt-2 sm:px-7"><ProfileDetails items={[
            ['Người nhận',profile.address?.recipientName],['Điện thoại nhận hàng',profile.address?.phone],
          ]}/><div className="mt-4 rounded-xl border border-slate-100 bg-slate-50/80 p-4"><p className="text-xs text-slate-500">Địa chỉ</p><p className="mt-2 text-sm font-medium leading-6">{[profile.address?.addressLine,profile.address?.ward,profile.address?.district,profile.address?.province].filter(Boolean).join(', ') || 'Chưa cập nhật'}</p></div></div></section>
        </>}
      </div>
    </div>}
  </div>;
}
