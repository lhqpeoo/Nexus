import { useEffect, useState } from 'react';
import { Link } from '../../../components/ui/RouterShim';
import { adminService, type AdminUserDetailDto } from '../../../services/admin.service';
import { roleLabels } from '../../../types/auth';
import { AdminUserProfileForm } from './AdminUserProfileForm';
import { AdminUserPasswordForm } from './AdminUserPasswordForm';
import { AdminUserReputationForm } from './AdminUserReputationForm';
import { AdminUserDeactivateButton } from './AdminUserDeactivateButton';

export function AdminUserProfilePage({ userId, viewOnly = false }: { userId: string; viewOnly?: boolean }) {
  const [user, setUser] = useState<AdminUserDetailDto | null>(null);
  const [error, setError] = useState('');
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let current = true;
    setUser(null);
    setError('');
    adminService.getUserDetail(userId).then(value => { if (current) setUser(value); })
      .catch(reason => { if (current) setError(reason instanceof Error ? reason.message : 'Không thể tải hồ sơ.'); });
    return () => { current = false; };
  }, [userId, attempt]);
  return <div className="max-w-7xl mx-auto space-y-6">
    <nav className="text-xs text-slate-500">Người dùng / <Link to="/admin/users" className="text-emerald-700">Quản lý người dùng</Link> / Hồ sơ người dùng</nav>
    <header className="flex flex-wrap items-center justify-between gap-4">
      <h1 className="text-2xl font-semibold text-slate-900">Hồ sơ người dùng</h1>
      <div className="flex items-center gap-2">
        <Link to="/admin/users" aria-label="Quay lại danh sách người dùng" title="Quay lại danh sách" className="grid size-10 place-items-center rounded-xl border border-slate-200 bg-white text-slate-600 shadow-sm transition-colors hover:border-emerald-200 hover:bg-emerald-50 hover:text-emerald-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-600">
          <svg aria-hidden="true" className="size-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="m12 19-7-7 7-7M5 12h14" /></svg>
        </Link>
        {user && !viewOnly && <AdminUserDeactivateButton user={user} />}
      </div>
    </header>
    {error ? <div role="alert" className="rounded-2xl border border-rose-200 bg-rose-50 p-5 text-rose-700">{error} <button onClick={() => setAttempt(value => value + 1)} className="underline">Thử lại</button></div>
      : !user ? <p role="status" className="p-6 text-slate-500">Đang tải hồ sơ...</p> : <>
        <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
          <div className="flex items-center gap-4"><div className="grid size-14 shrink-0 place-items-center rounded-2xl bg-emerald-100 text-lg font-semibold text-emerald-800">{user.fullName.slice(0, 1)}</div><div><h2 className="text-xl font-semibold text-slate-900">{user.fullName}</h2><p className="text-sm text-slate-500">@{user.username}</p></div></div>
          <dl className="mt-6 grid gap-5 text-sm sm:grid-cols-2 lg:grid-cols-4">
            {Object.entries({ 'Ngày tạo': new Date(user.createdAt).toLocaleDateString('vi-VN'), 'Xác minh email': user.emailVerified ? 'Đã xác minh' : 'Chưa xác minh', 'Phiên đăng nhập': user.activeSessionCount, 'Uy tín': user.primaryRole === 'ADMIN' ? 'Không áp dụng' : `${user.reputationScore} điểm` }).map(([label, value]) => <div key={label} className="min-w-0"><dt className="mb-1 text-xs text-slate-500">{label}</dt><dd className="break-words text-slate-900">{value ?? 'Chưa cập nhật'}</dd></div>)}
          </dl>
        </section>
        {viewOnly ? (
          <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
            <h2 className="mb-4 font-semibold">Thông tin tài khoản</h2>
            <dl className="grid gap-5 text-sm sm:grid-cols-2">
              {Object.entries({
                Email: user.email,
                'Vai trò': roleLabels[user.primaryRole],
                'Trạng thái': { ACTIVE: 'Đang hoạt động', LOCKED: 'Đang tạm khóa', PENDING: 'Chờ xác minh', DELETED: 'Ngừng hoạt động' }[user.status],
                'Số điện thoại': user.phone,
                'Giấy tờ định danh': user.identityNumber,
                'Ngày sinh': user.dateOfBirth?.slice(0, 10).split('-').reverse().join('/'),
                'Giới tính': user.gender === 'MALE' ? 'Nam' : user.gender === 'FEMALE' ? 'Nữ' : 'Không muốn tiết lộ',
                'Địa chỉ': user.addressSummary,
              }).map(([label, value]) => (
                <div key={label}><dt className="text-xs text-slate-500">{label}</dt><dd className="mt-1 break-words">{value || 'Chưa cập nhật'}</dd></div>
              ))}
            </dl>
          </section>
        ) : (
          <>
            <div className="grid items-start gap-6 xl:grid-cols-[minmax(0,2fr)_minmax(280px,1fr)]"><AdminUserProfileForm key={user.userId} user={user} onSaved={setUser} /><AdminUserPasswordForm userId={user.userId} /></div>
            <AdminUserReputationForm user={user} onSaved={setUser} />
          </>
        )}
        {user.primaryRole !== 'ADMIN' && <section className="rounded-2xl border border-slate-200 bg-white p-6"><h2 className="mb-4 font-semibold">Lịch sử uy tín</h2>{user.reputationHistory.length === 0 ? <p className="text-sm text-slate-500">Chưa có lịch sử điều chỉnh.</p> : <ul className="divide-y divide-slate-100">{user.reputationHistory.map(item => <li key={item.eventId} className="space-y-1 py-3 text-sm"><p>{item.reason}</p><p className="text-xs text-slate-500">{item.actorName} · {new Date(item.occurredAt).toLocaleString('vi-VN')} · {item.oldScore} → {item.newScore} điểm ({item.pointsDelta > 0 ? '+' : ''}{item.pointsDelta})</p></li>)}</ul>}</section>}
      </>}
  </div>;
}
