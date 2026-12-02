import { AdminWorkspaceHeader } from '../../components/shared/AdminWorkspaceHeader';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { toast } from 'sonner';
import { Icon, RowActionMenu } from '../../components/common/primitives';
import { AdminSummaryCards } from '../../components/shared/AdminSummaryCards';
import {
  adminService,
  subscribeAdminRealtime,
  type AdjustAdminUserReputationInput,
  type AdminReputationHistoryEntryDto,
  type AdminUserActivityDto,
  type AdminUserDetailDto,
  type AdminUserItemDto,
} from '../../services/admin.service';
import { vietnamDateTime } from '../../utils/date-time';

const PENALTY_PRESETS: Array<{
  code: NonNullable<AdjustAdminUserReputationInput['penaltyCode']>;
  label: string;
  defaultPoints: number;
  defaultReason: string;
}> = [
  {
    code: 'PAYMENT_TIMEOUT',
    label: 'Quá hạn thanh toán đấu giá (-10 điểm)',
    defaultPoints: -10,
    defaultReason: 'Người thắng đấu giá không thanh toán trong 24 giờ.',
  },
  {
    code: 'CANCEL_ORDER',
    label: 'Hủy đơn hàng sai quy định (-8 điểm)',
    defaultPoints: -8,
    defaultReason: 'Hủy đơn hàng đột xuất không có lý do chính đáng.',
  },
  {
    code: 'COUNTERFEIT_ITEM',
    label: 'Hàng giả / Sai mô tả nghiêm trọng (-30 điểm)',
    defaultPoints: -30,
    defaultReason: 'Cung cấp sản phẩm không đúng mô tả hoặc vi phạm kiểm định chất lượng.',
  },
  {
    code: 'SHILL_BIDDING',
    label: 'Nâng giá đấu giá ảo (-25 điểm)',
    defaultPoints: -25,
    defaultReason: 'Phát hiện hành vi đặt giá ảo gây nhiễu phiên đấu giá.',
  },
  {
    code: 'OTHER_VIOLATION',
    label: 'Vi phạm quy định khác (-5 điểm)',
    defaultPoints: -5,
    defaultReason: 'Vi phạm chính sách giao dịch của sàn NEXUS.',
  },
];

function ReputationGauge({ score }: { score: number }) {
  const color =
    score >= 70 ? '#059669' : score >= 50 ? '#2563eb' : score >= 40 ? '#d97706' : '#ef4444';
  const pct = Math.min(1, Math.max(0, score / 100));
  const r = 14;
  const circ = 2 * Math.PI * r;
  const dash = circ * pct;
  return (
    <div className="flex items-center gap-2">
      <svg width="36" height="36" viewBox="0 0 36 36" className="-rotate-90 shrink-0">
        <circle cx="18" cy="18" r={r} fill="none" stroke="#f3f4f6" strokeWidth="4" />
        <circle
          cx="18"
          cy="18"
          r={r}
          fill="none"
          stroke={color}
          strokeWidth="4"
          strokeDasharray={`${dash} ${circ - dash}`}
          strokeLinecap="round"
        />
      </svg>
      <span className="text-base font-black" style={{ color }}>
        {score}
      </span>
    </div>
  );
}

export function SupportReputationPage() {
  const [activeView, setActiveView] = useState<'USERS' | 'HISTORY'>('USERS');
  const [searchQuery, setSearchQuery] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [filterRole, setFilterRole] = useState('ALL');
  const [filterTrust, setFilterTrust] = useState('ALL');
  const [users, setUsers] = useState<AdminUserItemDto[]>([]);
  const [loading, setLoading] = useState(true);

  // History tab state
  const [historySearch, setHistorySearch] = useState('');
  const [debouncedHistorySearch, setDebouncedHistorySearch] = useState('');
  const [historyMode, setHistoryMode] = useState<'ALL' | 'PENALTY' | 'ADJUST' | 'INIT'>('ALL');
  const [historyPage, setHistoryPage] = useState(1);
  const [historyItems, setHistoryItems] = useState<AdminReputationHistoryEntryDto[]>([]);
  const [historyTotal, setHistoryTotal] = useState(0);
  const [historyTotalPages, setHistoryTotalPages] = useState(1);
  const [historySummary, setHistorySummary] = useState({
    totalEvents: 0,
    penaltyEvents: 0,
    adjustEvents: 0,
  });
  const [loadingHistory, setLoadingHistory] = useState(false);

  // Inspect user history modal
  const [inspectUser, setInspectUser] = useState<AdminUserDetailDto | null>(null);
  const [inspectActivity, setInspectActivity] = useState<AdminUserActivityDto | null>(null);
  const [inspectLoading, setInspectLoading] = useState(false);

  // Adjust / Penalty modal
  const [selectedUser, setSelectedUser] = useState<AdminUserItemDto | null>(null);
  const [repForm, setRepForm] = useState<AdjustAdminUserReputationInput>({
    mode: 'PENALTY',
    penaltyCode: 'PAYMENT_TIMEOUT',
    pointsDelta: -10,
    reason: PENALTY_PRESETS[0]!.defaultReason,
  });
  const [submitting, setSubmitting] = useState(false);

  const usersReqRef = useRef(0);
  const historyReqRef = useRef(0);

  useEffect(() => {
    const t = window.setTimeout(() => setDebouncedSearch(searchQuery.trim()), 280);
    return () => window.clearTimeout(t);
  }, [searchQuery]);

  useEffect(() => {
    const t = window.setTimeout(() => {
      setDebouncedHistorySearch(historySearch.trim());
      setHistoryPage(1);
    }, 280);
    return () => window.clearTimeout(t);
  }, [historySearch]);

  const loadReputationList = useCallback(
    async (silent = false) => {
      const reqId = ++usersReqRef.current;
      if (!silent) setLoading(true);
      try {
        const res = await adminService.getUsers({
          search: debouncedSearch || undefined,
          role: filterRole,
          page: 1,
          pageSize: 50,
        });
        if (reqId !== usersReqRef.current) return;
        setUsers(res.items);
      } finally {
        if (reqId === usersReqRef.current && !silent) setLoading(false);
      }
    },
    [debouncedSearch, filterRole],
  );

  const loadHistory = useCallback(
    async (silent = false) => {
      const reqId = ++historyReqRef.current;
      if (!silent) setLoadingHistory(true);
      try {
        const res = await adminService.getReputationHistory({
          search: debouncedHistorySearch || undefined,
          mode: historyMode,
          page: historyPage,
          pageSize: 15,
        });
        if (reqId !== historyReqRef.current) return;
        setHistoryItems(res.items);
        setHistoryTotal(res.totalItems);
        setHistoryTotalPages(res.totalPages);
        setHistorySummary(res.summary);
      } finally {
        if (reqId === historyReqRef.current && !silent) setLoadingHistory(false);
      }
    },
    [debouncedHistorySearch, historyMode, historyPage],
  );

  useEffect(() => {
    void loadReputationList(false);
  }, [loadReputationList]);

  useEffect(() => {
    void loadHistory(false);
  }, [loadHistory]);

  useEffect(() => {
    return subscribeAdminRealtime(
      ['reputation', 'users'],
      () => {
        void loadReputationList(true);
        void loadHistory(true);
      },
    );
  }, [loadReputationList, loadHistory]);

  const filtered = useMemo(() => {
    return users.filter((u) => {
      if (filterTrust === 'ALL') return true;
      if (filterTrust === 'SELL_BLOCKED') return !u.canSell;
      if (filterTrust === 'BID_BLOCKED') return !u.canBid;
      return u.trustLevel === filterTrust;
    });
  }, [users, filterTrust]);

  const avgScore =
    users.length > 0
      ? Math.round((users.reduce((acc, u) => acc + u.reputationScore, 0) / users.length) * 10) / 10
      : 85;
  const sellBlockedCount = users.filter((u) => !u.canSell).length;
  const bidBlockedCount = users.filter((u) => !u.canBid).length;

  const canSupportAdjust = (u: AdminUserItemDto) =>
    !u.roles.includes('ADMIN') && !u.roles.includes('SUPPORT');

  const openInspectModal = async (userId: string) => {
    setInspectLoading(true);
    setInspectUser(null);
    setInspectActivity(null);
    try {
      const [detail, activity] = await Promise.all([
        adminService.getUserDetail(userId),
        adminService.getUserActivity(userId),
      ]);
      setInspectUser(detail);
      setInspectActivity(activity);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Không thể tải lịch sử uy tín.');
    } finally {
      setInspectLoading(false);
    }
  };

  const handleApplyReputation = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedUser) return;
    if (!repForm.reason.trim() || repForm.reason.trim().length < 5) {
      toast.error('Vui lòng nhập lý do xử lý uy tín (tối thiểu 5 ký tự).');
      return;
    }
    setSubmitting(true);
    try {
      const updated = await adminService.adjustUserReputation(selectedUser.userId, repForm);
      setSelectedUser(null);
      toast.success(
        `Đã cập nhật điểm uy tín của ${updated.fullName}: ${updated.reputationScore}/100 (${updated.trustLevel}).`,
      );
      await Promise.all([loadReputationList(true), loadHistory(true)]);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Không thể cập nhật điểm uy tín.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-6 pb-20">
      <AdminWorkspaceHeader section="Tín nhiệm & Thông báo" title="Quản lý uy tín" description="Theo dõi điểm uy tín và lịch sử xử lý của người dùng.">
        {/* Clean Pill Switcher for Users vs History */}
        <div className="inline-flex rounded-xl bg-white border border-gray-200/80 p-1 shadow-2xs self-start md:self-auto">
          <button
            type="button"
            onClick={() => setActiveView('USERS')}
            className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
              activeView === 'USERS'
                ? 'bg-emerald-600 text-white shadow-xs'
                : 'text-gray-600 hover:text-gray-900'
            }`}
          >
            Giám sát thành viên
          </button>
          <button
            type="button"
            onClick={() => setActiveView('HISTORY')}
            className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
              activeView === 'HISTORY'
                ? 'bg-emerald-600 text-white shadow-xs'
                : 'text-gray-600 hover:text-gray-900'
            }`}
          >
            Lịch sử xử lý ({historySummary.totalEvents})
          </button>
        </div>
      </AdminWorkspaceHeader>

      {/* KPI ROW — Exact AdminSummaryCards */}
      <AdminSummaryCards
        items={[
          {
            key: 'avg',
            label: 'Điểm uy tín trung bình',
            value: (
              <>
                {avgScore}
                <span className="ml-1 text-xs font-normal text-slate-400">/100</span>
              </>
            ),
            detail: <>Mặc định khi tạo tài khoản mới: 85.00/100</>,
          },
          {
            key: 'sell',
            label: 'Ngưỡng bán trực tiếp',
            value: (
              <>
                &ge; 40
                <span className="ml-1 text-xs font-normal text-slate-400">điểm</span>
              </>
            ),
            detail: (
              <>
                {sellBlockedCount} tài khoản bị hạn chế bán hàng
              </>
            ),
          },
          {
            key: 'bid',
            label: 'Ngưỡng được đặt giá',
            value: (
              <>
                &ge; 50
                <span className="ml-1 text-xs font-normal text-slate-400">điểm</span>
              </>
            ),
            detail: (
              <>
                {bidBlockedCount} tài khoản bị hạn chế đặt giá
              </>
            ),
          },
          {
            key: 'penalty',
            label: 'PHẠT QUÁ HẠN THANH TOÁN ĐẤU GIÁ',
            value: (
              <>
                -10
                <span className="ml-1 text-xs font-normal text-slate-400">điểm / lần</span>
              </>
            ),
            detail: (
              <>
                Quá hạn thanh toán đấu giá sau 24 giờ
              </>
            ),
          },
        ]}
      />

      {activeView === 'USERS' ? (
        <>
          {/* FILTER BAR */}
          <div className="bg-white rounded-2xl border border-gray-200/80 p-4 shadow-2xs flex flex-wrap items-center justify-between gap-3">
            <div className="relative flex-1 min-w-[240px] max-w-md">
              <div className="absolute left-3.5 top-1/2 -translate-y-1/2 text-gray-400">
                <Icon name="search" size={14} />
              </div>
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Tìm tài khoản theo tên, email, username..."
                className="w-full pl-9 pr-4 py-2 text-xs bg-gray-50 border border-gray-200 rounded-xl focus:outline-none focus:border-emerald-500"
              />
            </div>

            <div className="flex items-center gap-2.5 text-xs">
              <select
                value={filterRole}
                onChange={(e) => setFilterRole(e.target.value)}
                className="px-3 py-2 bg-gray-50 border border-gray-200 rounded-xl font-semibold text-gray-700"
              >
                <option value="ALL">Tất cả vai trò</option>
                <option value="BUYER">Người mua</option>
                <option value="SELLER">Người bán</option>
                <option value="SUPPORT">Hỗ trợ</option>
                <option value="ADMIN">Quản trị</option>
              </select>

              <select
                value={filterTrust}
                onChange={(e) => setFilterTrust(e.target.value)}
                className="px-3 py-2 bg-gray-50 border border-gray-200 rounded-xl font-semibold text-gray-700"
              >
                <option value="ALL">Tất cả mức tín nhiệm</option>
                <option value="HIGH">Cao (&ge; 70 điểm)</option>
                <option value="NORMAL">Tiêu chuẩn (50 - 69 điểm)</option>
                <option value="SELL_BLOCKED">Bị khóa quyền Bán (&lt; 50 điểm)</option>
                <option value="BID_BLOCKED">Bị khóa quyền Đấu giá (&lt; 40 điểm)</option>
              </select>
            </div>
          </div>

          {/* TABLE */}
          <div className="bg-white rounded-2xl border border-gray-200/80 shadow-2xs">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-gray-100 bg-gray-50/70 text-[10px] font-extrabold text-gray-400 uppercase tracking-wider">
                    <th className="py-3.5 px-5 first:rounded-tl-2xl">Tài khoản thực tế</th>
                    <th className="py-3.5 px-4">Vai trò</th>
                    <th className="py-3.5 px-4">Điểm uy tín</th>
                    <th className="py-3.5 px-4">Cấp độ</th>
                    <th className="py-3.5 px-4">Quyền hạn hệ thống</th>
                    <th className="py-3.5 px-5 text-center last:rounded-tr-2xl">Thao tác</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-100 text-xs">
                  {loading ? (
                    <tr>
                      <td colSpan={6} className="py-10 text-center text-gray-400">
                        Đang tải dữ liệu điểm uy tín thực tế từ PostgreSQL...
                      </td>
                    </tr>
                  ) : filtered.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="py-10 text-center text-gray-400 font-semibold">
                        Không tìm thấy tài khoản phù hợp
                      </td>
                    </tr>
                  ) : (
                    filtered.map((u, idx) => (
                      <tr key={u.userId} className="hover:bg-gray-50/70 transition-colors">
                        <td className="py-3.5 px-5">
                          <button
                            type="button"
                            onClick={() => void openInspectModal(u.userId)}
                            className="text-left group cursor-pointer"
                          >
                            <div className="font-bold text-gray-900 group-hover:text-emerald-700 transition-colors">
                              {u.fullName}{' '}
                              <span className="text-[10px] font-mono text-gray-400">
                                (@{u.username})
                              </span>
                            </div>
                            <div className="text-[11px] text-gray-500">{u.email}</div>
                          </button>
                        </td>
                        <td className="py-3.5 px-4">
                          <span className="px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-gray-100 text-gray-800 border border-gray-200">
                            {u.primaryRole === 'BUYER' ? 'Người mua' : u.primaryRole === 'SELLER' ? 'Người bán' : u.primaryRole === 'SUPPORT' ? 'Hỗ trợ' : u.primaryRole === 'ADMIN' ? 'Quản trị' : u.primaryRole}
                          </span>
                        </td>
                        <td className="py-3.5 px-4">
                          <ReputationGauge score={u.reputationScore} />
                        </td>
                        <td className="py-3.5 px-4">
                          <span
                            className={`px-2.5 py-1 rounded-full text-[11px] font-bold border ${
                              u.trustLevel === 'HIGH'
                                ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                                : u.trustLevel === 'NORMAL'
                                  ? 'bg-blue-50 text-blue-700 border-blue-200'
                                  : u.trustLevel === 'LOW'
                                    ? 'bg-amber-50 text-amber-800 border-amber-200'
                                    : 'bg-rose-50 text-rose-700 border-rose-200'
                            }`}
                          >
                            {u.trustLevel === 'HIGH' ? 'Cao' : u.trustLevel === 'NORMAL' ? 'Tiêu chuẩn' : u.trustLevel === 'LOW' ? 'Thấp' : 'Hạn chế'}
                          </span>
                        </td>
                        <td className="py-3.5 px-4">
                          <div className="flex flex-wrap gap-1.5 text-[10px] font-bold">
                            <span
                              className={`px-2 py-0.5 rounded ${
                                u.canSell
                                  ? 'bg-emerald-50 text-emerald-700'
                                  : 'bg-rose-100 text-rose-700'
                              }`}
                            >
                              Bán hàng: {u.canSell ? 'Cho phép' : 'Bị khóa'}
                            </span>
                            <span
                              className={`px-2 py-0.5 rounded ${
                                u.canBid
                                  ? 'bg-emerald-50 text-emerald-700'
                                  : 'bg-rose-100 text-rose-700'
                              }`}
                            >
                              Đặt thầu: {u.canBid ? 'Cho phép' : 'Bị khóa'}
                            </span>
                          </div>
                        </td>
                        <td className="py-3.5 px-5 text-center">
                          <RowActionMenu
                            id={`sup-rep-${u.userId}`}
                            openUp={idx >= filtered.length - 2 && filtered.length > 2}
                            items={[
                              {
                                label: 'Xem lịch sử uy tín',
                                onSelect: () => void openInspectModal(u.userId),
                              },
                              ...(canSupportAdjust(u)
                                ? [
                                    {
                                      label: 'Trừ điểm vi phạm',
                                      tone: 'danger' as const,
                                      onSelect: () => {
                                        setSelectedUser(u);
                                        setRepForm({
                                          mode: 'PENALTY',
                                          penaltyCode: 'PAYMENT_TIMEOUT',
                                          pointsDelta: -10,
                                          reason: PENALTY_PRESETS[0]!.defaultReason,
                                        });
                                      },
                                    },
                                    {
                                      label: 'Cộng / Khôi phục điểm',
                                      onSelect: () => {
                                        setSelectedUser(u);
                                        setRepForm({
                                          mode: 'ADJUST',
                                          pointsDelta: 5,
                                          reason:
                                            'Khôi phục điểm uy tín sau khi xác minh khiếu nại hợp lệ.',
                                        });
                                      },
                                    },
                                  ]
                                : []),
                            ]}
                          />
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </>
      ) : (
        /* GLOBAL REPUTATION HISTORY VIEW */
        <>
          <div className="bg-white rounded-2xl border border-gray-200/80 p-4 shadow-2xs flex flex-wrap items-center justify-between gap-3">
            <div className="relative flex-1 min-w-[240px] max-w-md">
              <div className="absolute left-3.5 top-1/2 -translate-y-1/2 text-gray-400">
                <Icon name="search" size={14} />
              </div>
              <input
                type="text"
                value={historySearch}
                onChange={(e) => setHistorySearch(e.target.value)}
                placeholder="Tìm theo tên người dùng, lý do, người xử lý..."
                className="w-full pl-9 pr-4 py-2 text-xs bg-gray-50 border border-gray-200 rounded-xl focus:outline-none focus:border-emerald-500"
              />
            </div>

            <select
              value={historyMode}
              onChange={(e) => {
                setHistoryMode(e.target.value as 'ALL' | 'PENALTY' | 'ADJUST' | 'INIT');
                setHistoryPage(1);
              }}
              className="px-3 py-2 text-xs bg-gray-50 border border-gray-200 rounded-xl font-semibold text-gray-700"
            >
              <option value="ALL">Tất cả biến động ({historySummary.totalEvents})</option>
              <option value="PENALTY">Xử phạt vi phạm ({historySummary.penaltyEvents})</option>
              <option value="ADJUST">Điều chỉnh / Khôi phục ({historySummary.adjustEvents})</option>
              <option value="INIT">Khởi tạo tài khoản</option>
            </select>
          </div>

          <div className="bg-white rounded-2xl border border-gray-200/80 shadow-2xs overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-gray-100 bg-gray-50/70 text-[10px] font-extrabold text-gray-400 uppercase tracking-wider">
                    <th className="py-3.5 px-5">Thời gian</th>
                    <th className="py-3.5 px-4">Tài khoản</th>
                    <th className="py-3.5 px-4">Loại sự kiện</th>
                    <th className="py-3.5 px-4">Biến động</th>
                    <th className="py-3.5 px-4">Lý do chi tiết</th>
                    <th className="py-3.5 px-5 text-right">Người xử lý</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-100 text-xs">
                  {loadingHistory ? (
                    <tr>
                      <td colSpan={6} className="py-10 text-center text-gray-400">
                        Đang tải lịch sử xử lý uy tín...
                      </td>
                    </tr>
                  ) : historyItems.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="py-10 text-center text-gray-400 font-semibold">
                        Chưa có bản ghi biến động điểm uy tín nào
                      </td>
                    </tr>
                  ) : (
                    historyItems.map((item) => (
                      <tr key={item.eventId} className="hover:bg-gray-50/70">
                        <td className="py-3.5 px-5 text-gray-500 whitespace-nowrap">
                          {vietnamDateTime(item.occurredAt)}
                        </td>
                        <td className="py-3.5 px-4">
                          <div className="font-bold text-gray-900">{item.userFullName}</div>
                          <div className="text-[11px] text-gray-400">
                            {item.username ? `@${item.username}` : ''} • {item.userRole}
                          </div>
                        </td>
                        <td className="py-3.5 px-4">
                          <span
                            className={`px-2.5 py-0.5 rounded-full text-[10.5px] font-bold border ${
                              item.mode === 'PENALTY'
                                ? 'bg-rose-50 text-rose-700 border-rose-200'
                                : item.mode === 'ADJUST'
                                  ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                                  : 'bg-blue-50 text-blue-700 border-blue-200'
                            }`}
                          >
                            {item.eventType}
                          </span>
                          {item.penaltyCode && (
                            <div className="text-[10px] font-mono text-rose-600 mt-0.5">
                              {item.penaltyCode}
                            </div>
                          )}
                        </td>
                        <td className="py-3.5 px-4 whitespace-nowrap">
                          <div
                            className={`font-black ${
                              item.pointsDelta < 0 ? 'text-rose-600' : 'text-emerald-700'
                            }`}
                          >
                            {item.pointsDelta > 0 ? `+${item.pointsDelta}` : item.pointsDelta} điểm
                          </div>
                          <div className="text-[11px] text-gray-500">
                            {item.oldScore} → <strong>{item.newScore}/100</strong>
                          </div>
                        </td>
                        <td className="py-3.5 px-4 max-w-xs text-gray-600">{item.reason}</td>
                        <td className="py-3.5 px-5 text-right font-semibold text-gray-800 whitespace-nowrap">
                          {item.actorName}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>

            {historyTotal > 0 && (
              <div className="px-5 py-3.5 border-t border-gray-100 flex items-center justify-between text-xs text-gray-500">
                <span>
                  Tổng {historyTotal.toLocaleString('vi-VN')} bản ghi • Trang {historyPage} /{' '}
                  {historyTotalPages}
                </span>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    disabled={historyPage <= 1}
                    onClick={() => setHistoryPage((p) => Math.max(1, p - 1))}
                    className="px-3 py-1.5 rounded-xl border border-gray-200 bg-white hover:bg-gray-50 disabled:opacity-40 cursor-pointer"
                  >
                    ‹ Trước
                  </button>
                  <button
                    type="button"
                    disabled={historyPage >= historyTotalPages}
                    onClick={() => setHistoryPage((p) => Math.min(historyTotalPages, p + 1))}
                    className="px-3 py-1.5 rounded-xl border border-gray-200 bg-white hover:bg-gray-50 disabled:opacity-40 cursor-pointer"
                  >
                    Sau ›
                  </button>
                </div>
              </div>
            )}
          </div>
        </>
      )}

      {/* MODAL INSPECT HISTORY */}
      {(inspectLoading || inspectUser) && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-2xl w-full max-h-[85vh] flex flex-col shadow-2xl border border-gray-200 overflow-hidden">
            <div className="px-6 py-4 bg-[#061a12] text-white flex items-center justify-between">
              <h3 className="text-sm font-extrabold">
                Hồ Sơ Tín Nhiệm — {inspectUser?.fullName ?? 'Đang tải...'}
                {inspectUser ? ` (${inspectUser.reputationScore}/100)` : ''}
              </h3>
              <button
                type="button"
                onClick={() => {
                  setInspectUser(null);
                  setInspectActivity(null);
                }}
                className="text-gray-400 hover:text-white cursor-pointer"
              >
                ✕
              </button>
            </div>
            <div className="p-6 overflow-y-auto space-y-4 text-xs">
              {inspectLoading || !inspectUser ? (
                <div className="py-10 text-center text-gray-400">Đang tải chi tiết uy tín...</div>
              ) : (
                <>
                  {inspectActivity && (
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                      <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-100">
                        <div className="text-[10px] font-bold text-emerald-800/80 uppercase">Đơn hàng</div>
                        <div className="text-base font-extrabold text-slate-900 mt-0.5">
                          {inspectActivity.summary.completedOrders}/{inspectActivity.summary.totalOrders}
                        </div>
                      </div>
                      <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-100">
                        <div className="text-[10px] font-bold text-emerald-800/80 uppercase">
                          Tỷ lệ hoàn tất
                        </div>
                        <div className="text-base font-extrabold text-emerald-700 mt-0.5">
                          {inspectActivity.summary.completionRate}%
                        </div>
                      </div>
                      <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-100">
                        <div className="text-[10px] font-bold text-emerald-800/80 uppercase">Đấu giá thắng</div>
                        <div className="text-base font-extrabold text-slate-900 mt-0.5">
                          {inspectActivity.summary.wonAuctions}/{inspectActivity.summary.totalAuctions}
                        </div>
                      </div>
                      <div className="p-3 rounded-xl bg-rose-50 border border-rose-100">
                        <div className="text-[10px] font-bold text-rose-700 uppercase">Vi phạm</div>
                        <div className="text-base font-extrabold text-rose-700 mt-0.5">
                          {inspectActivity.summary.violationsCount} lần
                        </div>
                      </div>
                    </div>
                  )}

                  <div>
                    <h4 className="text-[11px] font-bold text-slate-700 uppercase tracking-wider mb-2.5">
                      Lịch sử biến động điểm ({inspectUser.reputationHistory.length})
                    </h4>
                    {inspectUser.reputationHistory.length === 0 ? (
                      <div className="p-6 text-center text-gray-400 bg-gray-50 rounded-xl">
                        Chưa có biến động điểm uy tín nào.
                      </div>
                    ) : (
                      <div className="space-y-2">
                        {inspectUser.reputationHistory.map((ev) => (
                          <div
                            key={ev.eventId}
                            className="p-3 rounded-xl border border-gray-100 bg-gray-50/50 flex items-start justify-between gap-3"
                          >
                            <div>
                              <div className="font-bold text-gray-900 flex items-center gap-2">
                                <span>{ev.eventType}</span>
                                {ev.penaltyCode && (
                                  <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-rose-100 text-rose-700">
                                    {ev.penaltyCode}
                                  </span>
                                )}
                              </div>
                              <p className="text-gray-600 mt-0.5">{ev.reason}</p>
                              <div className="text-[10.5px] text-gray-400 mt-1">
                                Bởi {ev.actorName} • {vietnamDateTime(ev.occurredAt)}
                              </div>
                            </div>
                            <div className="text-right shrink-0">
                              <div
                                className={`font-black ${
                                  ev.pointsDelta < 0 ? 'text-rose-600' : 'text-emerald-700'
                                }`}
                              >
                                {ev.pointsDelta > 0 ? `+${ev.pointsDelta}` : ev.pointsDelta}
                              </div>
                              <div className="text-[10.5px] text-gray-500">
                                {ev.oldScore} → {ev.newScore}
                              </div>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </>
              )}
            </div>
          </div>
        </div>
      )}

      {/* MODAL ADJUST REPUTATION — Matching AdminReputationPage */}
      {selectedUser && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-lg w-full shadow-2xl border border-gray-200 overflow-hidden">
            <div className="px-6 py-4 bg-[#061a12] text-white flex items-center justify-between">
              <h3 className="text-sm font-extrabold">
                Cập Nhật Điểm Uy Tín — {selectedUser.fullName} ({selectedUser.reputationScore}/100)
              </h3>
              <button
                type="button"
                onClick={() => setSelectedUser(null)}
                className="text-gray-400 hover:text-white cursor-pointer"
              >
                ✕
              </button>
            </div>
            <form onSubmit={(e) => void handleApplyReputation(e)} className="p-6 space-y-4 text-xs">
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() =>
                    setRepForm({
                      mode: 'PENALTY',
                      penaltyCode: 'PAYMENT_TIMEOUT',
                      pointsDelta: -10,
                      reason: PENALTY_PRESETS[0]!.defaultReason,
                    })
                  }
                  className={`py-2 px-3 rounded-xl font-bold border cursor-pointer ${
                    repForm.mode === 'PENALTY'
                      ? 'bg-rose-50 text-rose-700 border-rose-300'
                      : 'bg-white text-gray-600 border-gray-200'
                  }`}
                >
                  Trừ điểm vi phạm
                </button>
                <button
                  type="button"
                  onClick={() =>
                    setRepForm({
                      mode: 'ADJUST',
                      pointsDelta: 5,
                      reason: 'Khôi phục điểm uy tín sau khi xác minh khiếu nại hợp lệ.',
                    })
                  }
                  className={`py-2 px-3 rounded-xl font-bold border cursor-pointer ${
                    repForm.mode === 'ADJUST'
                      ? 'bg-emerald-50 text-emerald-700 border-emerald-300'
                      : 'bg-white text-gray-600 border-gray-200'
                  }`}
                >
                  Cộng / Khôi phục điểm
                </button>
              </div>

              {repForm.mode === 'PENALTY' && (
                <div>
                  <label className="block text-[11px] font-bold text-gray-600 mb-1">
                    Mã vi phạm chuẩn
                  </label>
                  <select
                    value={repForm.penaltyCode ?? 'PAYMENT_TIMEOUT'}
                    onChange={(e) => {
                      const preset = PENALTY_PRESETS.find((p) => p.code === e.target.value);
                      setRepForm({
                        ...repForm,
                        penaltyCode: e.target.value as AdjustAdminUserReputationInput['penaltyCode'],
                        pointsDelta: preset ? preset.defaultPoints : repForm.pointsDelta,
                        reason: preset ? preset.defaultReason : repForm.reason,
                      });
                    }}
                    className="w-full p-2.5 border border-gray-200 rounded-xl focus:outline-none focus:border-emerald-500"
                  >
                    {PENALTY_PRESETS.map((p) => (
                      <option key={p.code} value={p.code}>
                        {p.label}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              <div>
                <label className="block text-[11px] font-bold text-gray-600 mb-1">
                  Số điểm thay đổi
                </label>
                <input
                  type="number"
                  min={-100}
                  max={100}
                  required
                  value={repForm.pointsDelta}
                  onChange={(e) =>
                    setRepForm({ ...repForm, pointsDelta: Number(e.target.value) || 0 })
                  }
                  className="w-full p-2.5 border border-gray-200 rounded-xl focus:outline-none focus:border-emerald-500"
                />
                {(() => {
                  const delta =
                    repForm.mode === 'PENALTY'
                      ? -Math.abs(repForm.pointsDelta)
                      : repForm.pointsDelta;
                  const nextScore = Math.min(
                    100,
                    Math.max(0, selectedUser.reputationScore + delta),
                  );
                  return (
                    <div className="mt-1.5 text-[11px] text-gray-500 space-y-0.5">
                      <div>
                        Điểm dự kiến sau xử lý:{' '}
                        <strong className="text-gray-900">{nextScore}/100</strong>
                      </div>
                      {selectedUser.roles.includes('BUYER') && nextScore < 50 && (
                        <div className="text-amber-700 font-semibold">
                          ⚠ Dưới 50 điểm: người mua không thể đặt giá đấu.
                        </div>
                      )}
                      {selectedUser.roles.includes('BUYER') && nextScore < 40 && (
                        <div className="text-rose-700 font-semibold">
                          ⚠ Dưới 40 điểm: người mua không thể đặt đơn mua trực tiếp.
                        </div>
                      )}
                      {selectedUser.roles.includes('SELLER') && nextScore < 50 && (
                        <div className="text-amber-700 font-semibold">
                          ⚠ Dưới 50 điểm: người bán không thể tạo phiên đấu giá mới.
                        </div>
                      )}
                      {selectedUser.roles.includes('SELLER') && nextScore < 40 && (
                        <div className="text-rose-700 font-semibold">
                          ⚠ Dưới 40 điểm: người bán bị hạn chế bán trực tiếp.
                        </div>
                      )}
                    </div>
                  );
                })()}
              </div>

              <div>
                <label className="block text-[11px] font-bold text-gray-600 mb-1">
                  Lý do &amp; Căn cứ xử lý (ghi vào Audit Log) *
                </label>
                <textarea
                  rows={3}
                  required
                  value={repForm.reason}
                  onChange={(e) => setRepForm({ ...repForm, reason: e.target.value })}
                  className="w-full p-2.5 border border-gray-200 rounded-xl focus:outline-none focus:border-emerald-500"
                  placeholder="Nhập mã đơn hàng / mã phiên đấu giá / căn cứ khiếu nại..."
                />
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setSelectedUser(null)}
                  className="px-4 py-2 rounded-xl border border-gray-200 text-gray-600 font-semibold cursor-pointer"
                >
                  Hủy
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className={`px-4 py-2 rounded-xl text-white font-bold cursor-pointer disabled:opacity-50 ${
                    repForm.mode === 'PENALTY'
                      ? 'bg-rose-600 hover:bg-rose-700'
                      : 'bg-[#059669] hover:bg-[#047857]'
                  }`}
                >
                  {submitting ? 'Đang lưu...' : 'Xác nhận áp dụng'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
