import { AdminSummaryCards } from '../../components/shared/AdminSummaryCards';
import { useEffect, useState } from 'react';
import { useAuth } from '../../context/AuthContext';
import { AdminReputationTable } from '../../features/iam/components/AdminReputationTable';
import { AdminReputationAdjustmentPage } from '../../features/iam/components/AdminReputationAdjustmentPage';
import { ReputationFilters } from '../../features/iam/components/AdminReputationPresentation';
import {
  adminService,
  subscribeAdminRealtime,
  type AdminUserItemDto,
} from '../../services/admin.service';

export function AdminReputationPage({ adjustmentUserId }: { adjustmentUserId?: string }) {
  const { session } = useAuth();
  const canAdjust = session?.user.permissions?.includes('USER.REPUTATION.ADJUST') ?? false;
  const canViewUser = session?.user.permissions?.includes('USER.VIEW') ?? false;
  const isAdjusting = adjustmentUserId !== undefined;
  const [searchQuery, setSearchQuery] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [filterRole, setFilterRole] = useState('ALL');
  const [filterTrust, setFilterTrust] = useState('ALL');
  const [users, setUsers] = useState<AdminUserItemDto[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    const t = window.setTimeout(() => setDebouncedSearch(searchQuery.trim()), 280);
    return () => window.clearTimeout(t);
  }, [searchQuery]);

  useEffect(() => {
    if (isAdjusting) return;

    const controller = new AbortController();
    const { signal } = controller;
    async function loadReputationList(silent = false) {
      if (!silent) setLoading(true);
      setError('');
      try {
        const res = await adminService.getUsers({
          search: debouncedSearch || undefined,
          role: filterRole,
          page: 1,
          pageSize: 50,
        }, signal);
        if (!signal.aborted) setUsers(res.items);
      } catch (reason) {
        if (!signal.aborted) {
          setError(reason instanceof Error ? reason.message : 'Không thể tải danh sách uy tín.');
        }
      } finally {
        if (!signal.aborted && !silent) setLoading(false);
      }
    }

    void loadReputationList();
    const unsubscribe = subscribeAdminRealtime(['reputation', 'users'], () => void loadReputationList(true));
    return () => {
      controller.abort();
      unsubscribe();
    };
  }, [debouncedSearch, filterRole, isAdjusting]);

  if (isAdjusting) {
    return (
      <AdminReputationAdjustmentPage
        key={adjustmentUserId}
        userId={adjustmentUserId}
        canAdjust={canAdjust}
        canViewUser={canViewUser}
      />
    );
  }

  const filtered = users.filter((u) => {
    if (filterTrust === 'ALL') return true;
    if (filterTrust === 'SELL_BLOCKED') return !u.canSell;
    if (filterTrust === 'BID_BLOCKED') return !u.canBid;
    return u.trustLevel === filterTrust;
  });

  const avgScore =
    users.length > 0
      ? Math.round((users.reduce((acc, u) => acc + u.reputationScore, 0) / users.length) * 10) / 10
      : 0;
  const sellBlockedCount = users.filter((u) => !u.canSell).length;
  const bidBlockedCount = users.filter((u) => !u.canBid).length;
  return (
    <div className="space-y-6 pb-20">
      <header>
        <nav className="text-xs text-slate-400">Tín nhiệm &amp; Thông báo / <span className="text-emerald-700">Quản lý uy tín</span></nav>
        <h1 className="mt-2 text-2xl font-semibold tracking-tight text-slate-900">Quản lý uy tín</h1>
        <p className="mt-2 text-xs text-slate-500">Theo dõi điểm uy tín và điều chỉnh theo lịch sử giao dịch của người dùng.</p>
      </header>
      {error && <p role="alert" className="rounded-xl bg-rose-50 p-4 text-sm text-rose-700">{error}</p>}

      <AdminSummaryCards items={[
        {
          key: 'average',
          label: 'Điểm uy tín trung bình',
          value: <>{avgScore}<span className="ml-1 text-xs font-normal text-slate-400">/100</span></>,
          detail: 'Trung bình các tài khoản trong danh sách',
        },
        {
          key: 'sell-threshold',
          label: 'Ngưỡng bán trực tiếp',
          value: <>≥ 40<span className="ml-1 text-xs font-normal text-slate-400">điểm</span></>,
          detail: `${sellBlockedCount} tài khoản bị hạn chế bán hàng`,
        },
        {
          key: 'bid-threshold',
          label: 'Ngưỡng được đặt giá',
          value: <>≥ 50<span className="ml-1 text-xs font-normal text-slate-400">điểm</span></>,
          detail: `${bidBlockedCount} tài khoản bị hạn chế đấu giá`,
        },
        {
          key: 'late-payment-penalty',
          label: 'Phạt quá hạn thanh toán đấu giá',
          value: <>-10<span className="ml-1 text-xs font-normal text-slate-400">điểm / lần</span></>,
          detail: 'Quá hạn thanh toán đấu giá sau 24 giờ',
        },
      ]} />

      <ReputationFilters search={searchQuery} role={filterRole} trust={filterTrust} onSearch={setSearchQuery} onRole={setFilterRole} onTrust={setFilterTrust}/>

      <AdminReputationTable filtered={filtered} loading={loading} canAdjust={canAdjust} />
    </div>
  );
}
