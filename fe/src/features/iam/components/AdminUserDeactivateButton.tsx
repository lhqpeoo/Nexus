import { useEffect, useRef, useState } from 'react';
import { adminService, type AdminUserDetailDto } from '../../../services/admin.service';
import { navigateToPath } from '../../../components/ui/RouterShim';

export function AdminUserDeactivateButton({ user }: { user: AdminUserDetailDto }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  useEffect(() => () => { dialog.current?.close(); }, []);
  if (user.primaryRole === 'ADMIN' || user.status === 'DELETED') return null;
  const deactivate = async () => {
    if (busy) return;
    setBusy(true); setError('');
    try {
      await adminService.deleteUser(user.userId);
      dialog.current?.close();
      navigateToPath('/admin/users');
    } catch (reason) { setError(reason instanceof Error ? reason.message : 'Không thể ngừng kích hoạt tài khoản.'); }
    finally { setBusy(false); }
  };
  return <>
    <button type="button" aria-label="Ngừng kích hoạt tài khoản" onClick={() => { setError(''); dialog.current?.showModal(); }} className="inline-flex h-10 items-center gap-2 rounded-xl border border-rose-200 bg-rose-50/60 px-3 text-xs font-semibold text-rose-600 shadow-sm transition-colors hover:border-rose-300 hover:bg-rose-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-rose-500">
      <svg aria-hidden="true" className="size-4 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><circle cx="9" cy="7" r="4" /><path d="M2 21v-2a7 7 0 0 1 11-5.74" /><circle cx="18" cy="18" r="4" /><path d="m15.2 15.2 5.6 5.6" /></svg>
      Vô hiệu hóa
    </button>
    <dialog ref={dialog} aria-labelledby="deactivate-user-title" onCancel={event => { if (busy) event.preventDefault(); }} className="fixed inset-0 m-auto w-[calc(100%-2rem)] max-w-md rounded-2xl border border-slate-200 bg-white p-6 shadow-xl backdrop:bg-slate-900/40">
      <h2 id="deactivate-user-title" className="font-semibold text-slate-900">Ngừng kích hoạt tài khoản?</h2>
      <p className="mt-3 text-sm leading-relaxed text-slate-600">Tài khoản của <strong>{user.fullName}</strong> sẽ bị ngừng hoạt động và đăng xuất khỏi tất cả thiết bị hiện tại.</p>
      {error && <p role="alert" className="mt-3 text-sm text-rose-700">{error}</p>}
      <div className="mt-5 flex justify-end gap-2"><button type="button" disabled={busy} onClick={() => dialog.current?.close()} className="rounded-xl border border-slate-200 px-4 py-2 text-sm disabled:opacity-60">Quay lại</button><button type="button" disabled={busy} onClick={() => void deactivate()} className="rounded-xl bg-rose-600 px-4 py-2 text-sm font-semibold text-white disabled:opacity-60">{busy ? 'Đang xử lý...' : 'Xác nhận ngừng kích hoạt'}</button></div>
    </dialog>
  </>;
}
