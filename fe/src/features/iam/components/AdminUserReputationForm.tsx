import { useState, type FormEvent } from 'react';
import { adminService, type AdminUserDetailDto, type AdminUserItemDto, type AdjustAdminUserReputationInput } from '../../../services/admin.service';

const penalties = [
  { code: 'PAYMENT_TIMEOUT', label: 'Chậm thanh toán đấu giá quá 24 giờ', delta: -10, reason: 'Người thắng đấu giá không thanh toán đơn hàng trong 24 giờ.' },
  { code: 'CANCEL_ORDER', label: 'Hủy đơn đã xác nhận không có lý do chính đáng', delta: -15, reason: 'Hủy đơn hàng đã xác nhận mà không có lý do chính đáng.' },
  { code: 'SHILL_BIDDING', label: 'Đẩy giá đấu giá bất thường', delta: -30, reason: 'Vi phạm quy định đấu giá: sử dụng tài khoản phụ đẩy giá ảo.' },
  { code: 'COUNTERFEIT_ITEM', label: 'Sản phẩm không đúng mô tả cam kết', delta: -40, reason: 'Sản phẩm giao đến khách hàng không đúng mô tả và cam kết chất lượng.' },
] as const;

interface AdminUserReputationFormProps {
  user: AdminUserItemDto;
  heading?: string;
  onSaved: (user: AdminUserDetailDto) => void;
  onCancel?: () => void;
}

export function isReputationAdjustable(user: AdminUserItemDto) {
  return user.primaryRole !== 'ADMIN' && user.status !== 'DELETED';
}

export function AdminUserReputationForm({ user, heading = 'Cập nhật điểm uy tín', onSaved, onCancel }: AdminUserReputationFormProps) {
  const [form, setForm] = useState<{ mode: AdjustAdminUserReputationInput['mode'] | ''; penaltyCode?: AdjustAdminUserReputationInput['penaltyCode']; pointsDelta: number | ''; reason: string }>({ mode: '', pointsDelta: '', reason: '' });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const delta = form.mode === 'PENALTY' ? -Math.abs(Number(form.pointsDelta)) : Number(form.pointsDelta);
  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (busy || !isReputationAdjustable(user)) return;
    setError(''); setSuccess('');
    if (!form.mode || (form.mode === 'PENALTY' && !form.penaltyCode)) { setError('Vui lòng chọn hình thức và tình huống vi phạm tương ứng.'); return; }
    if (!Number.isInteger(delta) || delta === 0) { setError('Số điểm thay đổi phải là số nguyên khác 0.'); return; }
    if (form.reason.trim().length < 5) { setError('Vui lòng ghi rõ lý do điều chỉnh điểm (tối thiểu 5 ký tự).'); return; }
    setBusy(true);
    try {
      const updated = await adminService.adjustUserReputation(user.userId, { ...form, mode: form.mode, pointsDelta: delta, reason: form.reason.trim() });
      onSaved(updated); setSuccess(`Đã cập nhật uy tín: ${updated.reputationScore}/100 điểm.`); setForm({ mode: '', pointsDelta: '', reason: '' });
    } catch (reason) { setError(reason instanceof Error ? reason.message : 'Không thể cập nhật điểm uy tín.'); }
    finally { setBusy(false); }
  };
  if (!isReputationAdjustable(user)) return null;
  const inputClass = 'mt-2 w-full rounded-xl border border-slate-200 bg-white px-3 py-3 text-sm';
  return <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
    <div className="flex flex-wrap items-center justify-between gap-3"><h2 className="font-semibold">{heading}</h2><span className="rounded-full bg-emerald-50 px-3 py-1 text-sm font-semibold text-emerald-700">Hiện tại: {user.reputationScore}/100 điểm</span></div>
    <form onSubmit={submit} className="mt-5 space-y-4">
      <fieldset disabled={busy} className="grid gap-4 sm:grid-cols-2 disabled:opacity-60">
        <label className="text-sm">Hình thức<select required value={form.mode} onChange={event => { const mode = event.target.value as typeof form.mode; setError(''); setSuccess(''); setForm({ mode, pointsDelta: '', reason: mode === 'ADJUST' ? 'Cộng lại điểm uy tín sau khi xác minh giao dịch thành công.' : '' }); }} className={inputClass}><option value="" disabled hidden>Chọn hình thức...</option><option value="PENALTY">Ghi nhận vi phạm (trừ điểm)</option><option value="ADJUST">Cộng / điều chỉnh điểm</option></select></label>
        {form.mode === 'PENALTY' && <label className="text-sm">Tình huống vi phạm<select required value={form.penaltyCode || ''} onChange={event => { const penalty = penalties.find(item => item.code === event.target.value); if (penalty) setForm({ ...form, penaltyCode: penalty.code, pointsDelta: penalty.delta, reason: penalty.reason }); }} className={inputClass}><option value="" disabled hidden>Chọn tình huống vi phạm...</option>{penalties.map(item => <option key={item.code} value={item.code}>{item.label} ({item.delta} điểm)</option>)}</select></label>}
        <label className="text-sm">Số điểm thay đổi<input required disabled={!form.mode} type="number" step={1} value={form.pointsDelta} onChange={event => setForm({ ...form, pointsDelta: event.target.value === '' ? '' : Number(event.target.value) })} className={inputClass} /><span className="mt-1 block text-xs text-slate-500">{form.mode === 'PENALTY' ? 'Điểm được trừ vào uy tín hiện tại.' : 'Số dương để cộng, số âm để trừ điểm.'}</span></label>
        <label className="text-sm sm:col-span-2">Lý do điều chỉnh<textarea required minLength={5} rows={3} value={form.reason} onChange={event => setForm({ ...form, reason: event.target.value })} className={inputClass} /></label>
      </fieldset>
      {error && <p role="alert" className="text-sm text-rose-700">{error}</p>}{success && <p role="status" className="text-sm text-emerald-700">{success}</p>}
      <div className={onCancel ? 'flex flex-wrap justify-end gap-3 border-t border-slate-100 pt-4' : undefined}>
        {onCancel && (
          <button type="button" disabled={busy} onClick={onCancel} className="rounded-xl border border-slate-200 px-5 py-3 text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-60">
            Hủy
          </button>
        )}
        <button type="submit" disabled={busy} className="rounded-xl bg-emerald-700 px-5 py-3 text-sm font-semibold text-white disabled:opacity-60">{busy ? 'Đang lưu...' : 'Lưu cập nhật điểm'}</button>
      </div>
    </form>
  </section>;
}
