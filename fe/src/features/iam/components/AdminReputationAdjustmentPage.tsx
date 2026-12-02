import { useEffect, useRef, useState } from 'react';
import { toast } from 'sonner';
import { getCurrentRoutePath, Link, navigateToPath } from '../../../components/ui/RouterShim';
import { adminService, type AdminUserItemDto } from '../../../services/admin.service';
import { ReputationRoleBadge, ReputationUserIdentity } from './AdminReputationPresentation';
import { AdminUserReputationForm, isReputationAdjustable } from './AdminUserReputationForm';

const REPUTATION_PATH = '/admin/reputation';

interface AdminReputationAdjustmentPageProps {
  userId: string;
  canAdjust: boolean;
  canViewUser: boolean;
}

export function AdminReputationAdjustmentPage({ userId, canAdjust, canViewUser }: AdminReputationAdjustmentPageProps) {
  const [user, setUser] = useState<AdminUserItemDto | null>(null);
  const [error, setError] = useState('');
  const [attempt, setAttempt] = useState(0);
  const heading = useRef<HTMLHeadingElement>(null);

  useEffect(() => {
    window.scrollTo(0, 0);
    heading.current?.focus({ preventScroll: true });
  }, [userId]);

  useEffect(() => {
    if (!userId || !canAdjust) return;

    const controller = new AbortController();
    const { signal } = controller;
    setUser(null);
    setError('');

    // Accounts with list and adjustment permissions can open this page without USER.VIEW.
    const loadUser = canViewUser
      ? adminService.getUserDetail(userId, signal)
      : adminService.getUsers({ search: userId, pageSize: 100 }, signal)
        .then(({ items }) => items.find(item => item.userId === userId));

    void loadUser.then(
      account => {
        if (signal.aborted) return;
        if (account) setUser(account);
        else setError('Không tìm thấy tài khoản người dùng.');
      },
      reason => {
        if (!signal.aborted) {
          setError(reason instanceof Error ? reason.message : 'Không thể tải thông tin người dùng.');
        }
      },
    );
    return () => controller.abort();
  }, [userId, canAdjust, canViewUser, attempt]);

  function returnToList() {
    navigateToPath(REPUTATION_PATH, { replace: true });
  }

  function handleSaved(updated: AdminUserItemDto) {
    toast.success(`Đã cập nhật điểm uy tín của ${updated.fullName}: ${updated.reputationScore.toLocaleString('vi-VN')}/100.`);
    const [path, query = ''] = getCurrentRoutePath().split('?');
    if (path === `${REPUTATION_PATH}/adjust` && new URLSearchParams(query).get('id') === userId) {
      returnToList();
    }
  }

  return (
    <div className="mx-auto max-w-4xl space-y-6 text-slate-800">
      <header className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <nav aria-label="Đường dẫn" className="text-xs text-slate-500">
            <Link to={REPUTATION_PATH} replace className="font-medium text-emerald-700 hover:underline">Quản lý uy tín</Link>
            <span className="mx-2" aria-hidden="true">/</span>
            Điều chỉnh điểm
          </nav>
          <h1 ref={heading} tabIndex={-1} className="mt-2 text-2xl font-semibold tracking-tight text-slate-900 outline-none">Điều chỉnh điểm uy tín</h1>
        </div>
        <Link
          to={REPUTATION_PATH}
          replace
          aria-label="Quay lại danh sách uy tín"
          className="grid size-10 shrink-0 place-items-center rounded-xl border border-slate-200 bg-white text-slate-600 shadow-sm transition-colors hover:border-emerald-200 hover:bg-emerald-50 hover:text-emerald-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-600"
        >
          <svg aria-hidden="true" className="size-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
            <path d="m12 19-7-7 7-7M5 12h14" />
          </svg>
        </Link>
      </header>

      {!canAdjust || !userId ? (
        <p role="alert" className="rounded-2xl border border-rose-200 bg-rose-50 p-5 text-sm text-rose-700">
          {canAdjust ? 'Chưa chọn người dùng để điều chỉnh điểm.' : 'Bạn không có quyền điều chỉnh điểm uy tín.'}
        </p>
      ) : error ? (
        <div role="alert" className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-rose-200 bg-rose-50 p-5 text-sm text-rose-700">
          <p>{error}</p>
          <button type="button" onClick={() => setAttempt(value => value + 1)} className="font-semibold underline">Thử lại</button>
        </div>
      ) : !user ? (
        <p role="status" className="rounded-2xl border border-slate-200 bg-white p-6 text-sm text-slate-500">Đang tải thông tin người dùng…</p>
      ) : (
        <>
          <section aria-label="Tài khoản được điều chỉnh" className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-slate-200 bg-white px-6 py-5 text-sm shadow-sm">
            <ReputationUserIdentity user={user} />
            <ReputationRoleBadge role={user.primaryRole} />
          </section>
          {isReputationAdjustable(user) ? (
            <AdminUserReputationForm user={user} heading="Nội dung điều chỉnh" onSaved={handleSaved} onCancel={returnToList} />
          ) : (
            <p role="status" className="rounded-2xl border border-slate-200 bg-white p-6 text-sm text-slate-600">Tài khoản này không áp dụng điều chỉnh điểm uy tín.</p>
          )}
        </>
      )}
    </div>
  );
}
