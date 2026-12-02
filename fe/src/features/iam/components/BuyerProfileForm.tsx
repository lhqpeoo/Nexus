import { useState, type FormEvent } from 'react';
import type { BuyerProfile, ProfileUpdateInput } from '../types/profile-types';

export const profileInputClass = 'block w-full min-w-0 rounded-xl border border-slate-200 bg-slate-50/70 px-3.5 py-3 text-sm font-normal text-slate-800 outline-none transition duration-200 hover:border-slate-300 focus:border-emerald-600 focus:bg-white focus:ring-4 focus:ring-emerald-600/10 read-only:bg-slate-100 read-only:text-slate-500 disabled:bg-slate-50 disabled:text-slate-500 motion-reduce:transition-none';
export const profileButtonClass = 'inline-flex cursor-pointer items-center justify-center gap-2 rounded-xl bg-emerald-700 px-5 py-3 text-sm font-semibold text-white shadow-sm shadow-emerald-900/10 transition duration-200 hover:bg-emerald-800 hover:shadow-md focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-700 disabled:cursor-wait disabled:opacity-50 motion-reduce:transition-none';
export interface BuyerProfileFormProps {
  profile: BuyerProfile; busy: boolean; onSave: (input: ProfileUpdateInput) => Promise<boolean>; onCancel: () => void;
}
export function BuyerProfileForm({ profile, busy, onSave, onCancel }: BuyerProfileFormProps) {
  const [draft, setDraft] = useState<ProfileUpdateInput>({ fullName: profile.fullName, gender: profile.gender,
    dateOfBirth: profile.dateOfBirth ?? '', address: profile.address ?? {
      recipientName: profile.fullName, phone: profile.phone, addressLine: '', ward: '', district: '', province: '',
    } });
  async function submit(event: FormEvent) {
    event.preventDefault();
    if (busy) return;
    if (await onSave(draft)) onCancel();
  }
  return <form onSubmit={event => void submit(event)} aria-busy={busy} className="space-y-7">
    <fieldset disabled={busy} className="grid min-w-0 gap-x-6 gap-y-5 sm:grid-cols-2">
      <legend className="mb-5 text-sm font-semibold">Thông tin cá nhân</legend>
      <label className="flex flex-col gap-2 text-xs font-medium text-slate-600">Họ và tên<input className={profileInputClass} required minLength={2} maxLength={100} autoComplete="name" value={draft.fullName} onChange={e => setDraft({ ...draft, fullName: e.target.value })}/></label>
      <label className="flex flex-col gap-2 text-xs font-medium text-slate-600">Ngày sinh<input className={profileInputClass} required type="date" min="1900-01-01" max={new Date(Date.now()-86400000).toISOString().slice(0,10)} autoComplete="bday" value={draft.dateOfBirth} onChange={e => setDraft({ ...draft, dateOfBirth: e.target.value })}/></label>
      <label className="flex flex-col gap-2 text-xs font-medium text-slate-600">Giới tính<select className={profileInputClass} value={draft.gender} onChange={e => setDraft({ ...draft, gender: e.target.value as BuyerProfile['gender'] })}><option value="UNSPECIFIED">Không muốn tiết lộ</option><option value="MALE">Nam</option><option value="FEMALE">Nữ</option><option value="OTHER">Khác</option></select></label>
      <label className="flex flex-col gap-2 text-xs font-medium text-slate-600">Email<input className={profileInputClass} readOnly value={profile.email}/></label>
    </fieldset>
    <fieldset disabled={busy} className="grid min-w-0 gap-x-6 gap-y-5 border-t border-slate-100 pt-5 sm:grid-cols-2">
      <legend className="pr-3 text-sm font-semibold">Địa chỉ mặc định</legend>
      {(['recipientName','phone','addressLine','ward','district','province'] as const).map(key => <label key={key} className={'flex flex-col gap-2 text-xs font-medium text-slate-600 ' + (key === 'addressLine' ? 'sm:col-span-2' : '')}>
        {{recipientName:'Người nhận',phone:'Điện thoại nhận hàng',addressLine:'Số nhà, đường',ward:'Phường / Xã',district:'Quận / Huyện',province:'Tỉnh / Thành phố'}[key]}
        <input className={profileInputClass} required={['recipientName','phone','addressLine'].includes(key)} type={key === 'phone' ? 'tel' : 'text'} pattern={key === 'phone' ? '\\+?[0-9]{8,15}' : undefined} maxLength={key === 'addressLine' ? 255 : key === 'recipientName' ? 200 : key === 'phone' ? 16 : 100}
          value={draft.address[key]} onChange={e => setDraft({ ...draft, address: { ...draft.address, [key]: e.target.value } })}/>
      </label>)}
    </fieldset>
    <div className="flex flex-wrap justify-end gap-3 border-t border-slate-100 pt-5"><button type="button" disabled={busy} onClick={onCancel} className="cursor-pointer rounded-xl border border-slate-200 bg-white px-5 py-3 text-sm font-medium text-slate-600 transition hover:bg-slate-50 focus-visible:outline-2 focus-visible:outline-emerald-700 disabled:opacity-50">Hủy</button><button disabled={busy} className={profileButtonClass}>{busy ? 'Đang lưu…' : 'Lưu thay đổi'}</button></div>
  </form>;
}
