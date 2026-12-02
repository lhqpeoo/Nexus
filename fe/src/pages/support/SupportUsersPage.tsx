import { Pagination } from '../../components/ui/Pagination';
import { AdminWorkspaceHeader } from '../../components/shared/AdminWorkspaceHeader';
import { useCallback, useEffect, useRef, useState } from 'react';
import { toast } from 'sonner';
import { Icon } from '../../components/common/primitives';
import { AdminSummaryCards } from '../../components/shared/AdminSummaryCards';
import { AdminUserReputationBar } from '../../features/iam/components/AdminUserReputationBar';
import { AdminUserStatusFilter } from '../../features/iam/components/AdminUserStatusFilter';
import {
  adminService,
  subscribeAdminRealtime,
  type AdjustAdminUserReputationInput,
  type AdminTrustLevel,
  type AdminUserActivityDto,
  type AdminUserDetailDto,
  type AdminUserItemDto,
  type AdminUserRoleCode,
  type AdminUserStatus,
  type UpdateAdminUserInput,
} from '../../services/admin.service';
import { vietnamDateTime } from '../../utils/date-time';

const PAGE_SIZE = 10;

const ORDER_STATUS_LABEL: Record<string, { label: string; cls: string }> = {
  PENDING_PAYMENT: { label: 'Chờ thanh toán', cls: 'bg-amber-50 text-amber-800 border border-amber-200/60' },
  PAID: { label: 'Đã thanh toán', cls: 'bg-blue-50 text-blue-700 border border-blue-200/60' },
  CONFIRMED: { label: 'Đã xác nhận', cls: 'bg-cyan-50 text-cyan-800 border border-cyan-200/60' },
  SHIPPING: { label: 'Đang giao hàng', cls: 'bg-indigo-50 text-indigo-700 border border-indigo-200/60' },
  DELIVERED: { label: 'Đã giao', cls: 'bg-emerald-50 text-emerald-700 border border-emerald-200/60' },
  COMPLETED: { label: 'Hoàn tất', cls: 'bg-emerald-50 text-emerald-700 border border-emerald-200/60' },
  CANCELLED: { label: 'Đã hủy', cls: 'bg-rose-50 text-rose-700 border border-rose-200/60' },
  REFUNDED: { label: 'Đã hoàn tiền', cls: 'bg-slate-100 text-slate-600' },
};

const AUCTION_STATUS_LABEL: Record<string, { label: string; cls: string }> = {
  DRAFT: { label: 'Bản nháp', cls: 'bg-slate-100 text-slate-600' },
  SCHEDULED: { label: 'Đã lên lịch', cls: 'bg-blue-50 text-blue-700 border border-blue-200/60' },
  ACTIVE: { label: 'Đang diễn ra', cls: 'bg-emerald-50 text-emerald-700 border border-emerald-200/60' },
  ENDED: { label: 'Đã kết thúc', cls: 'bg-amber-50 text-amber-800 border border-amber-200/60' },
  SETTLED: { label: 'Đã quyết toán', cls: 'bg-violet-50 text-violet-700 border border-violet-200/60' },
  CANCELLED: { label: 'Đã hủy', cls: 'bg-rose-50 text-rose-700 border border-rose-200/60' },
};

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
    defaultReason: 'Hủy đơn hàng đột xuất không có lý do chính đáng gây ảnh hưởng giao dịch.',
  },
  {
    code: 'COUNTERFEIT_ITEM',
    label: 'Hàng giả / Sai mô tả nghiêm trọng (-30 điểm)',
    defaultPoints: -30,
    defaultReason: 'Bị xác minh cung cấp sản phẩm không đúng mô tả hoặc vi phạm kiểm định.',
  },
  {
    code: 'SHILL_BIDDING',
    label: 'Thao túng / Nâng giá đấu giá ảo (-25 điểm)',
    defaultPoints: -25,
    defaultReason: 'Phát hiện hành vi đặt giá ảo gây nhiễu phiên đấu giá.',
  },
  {
    code: 'OTHER_VIOLATION',
    label: 'Vi phạm chính sách khác (-5 điểm)',
    defaultPoints: -5,
    defaultReason: 'Vi phạm quy định ứng xử hoặc chính sách giao dịch của sàn NEXUS.',
  },
];

function formatVnd(amount: number): string {
  return `${new Intl.NumberFormat('vi-VN').format(Math.round(amount))} đ`;
}

function genderLabel(gender: string): string {
  const g = (gender || '').toUpperCase();
  if (g === 'MALE') return 'Nam';
  if (g === 'FEMALE') return 'Nữ';
  return 'Khác';
}

function normalizeGender(gender: string): 'MALE' | 'FEMALE' | 'OTHER' {
  const g = (gender || '').toUpperCase();
  if (g === 'MALE' || g === 'NAM') return 'MALE';
  if (g === 'FEMALE' || g === 'NỮ') return 'FEMALE';
  return 'OTHER';
}

function formatDateOnly(raw: string): string {
  if (!raw) return '—';
  const match = raw.match(/^\d{4}-\d{2}-\d{2}/);
  if (!match) return raw;
  const [y, m, d] = match[0].split('-');
  return `${d}/${m}/${y}`;
}

export function SupportUsersPage() {
  const [searchInput, setSearchInput] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [roleFilter, setRoleFilter] = useState<string>('ALL');
  const [statusFilter, setStatusFilter] = useState<string>('ALL');
  const [page, setPage] = useState(1);

  const [users, setUsers] = useState<AdminUserItemDto[]>([]);
  const [summary, setSummary] = useState({
    totalUsers: 0,
    buyerCount: 0,
    sellerCount: 0,
    supportCount: 0,
    adminCount: 0,
    restrictedCount: 0,
  });
  const [totalItems, setTotalItems] = useState(0);
  const [totalPages, setTotalPages] = useState(1);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Detail state
  const [selectedUserId, setSelectedUserId] = useState<string | null>(null);
  const [userDetail, setUserDetail] = useState<AdminUserDetailDto | null>(null);
  const [userActivity, setUserActivity] = useState<AdminUserActivityDto | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [detailError, setDetailError] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<'Thông tin' | 'Đơn hàng' | 'Đấu giá' | 'Uy tín'>('Thông tin');

  // Edit profile state
  const [editMode, setEditMode] = useState(false);
  const [editDraft, setEditDraft] = useState<UpdateAdminUserInput | null>(null);
  const [savingEdit, setSavingEdit] = useState(false);

  // Quick reputation modal inside user detail
  const [repModalOpen, setRepModalOpen] = useState(false);
  const [repForm, setRepForm] = useState<AdjustAdminUserReputationInput>({
    mode: 'PENALTY',
    penaltyCode: 'PAYMENT_TIMEOUT',
    pointsDelta: -10,
    reason: PENALTY_PRESETS[0]!.defaultReason,
  });
  const [savingRep, setSavingRep] = useState(false);

  const listReqRef = useRef(0);
  const detailReqRef = useRef(0);

  useEffect(() => {
    const trimmed = searchInput.trim();
    if (trimmed === debouncedSearch) return;
    const timer = window.setTimeout(() => {
      setDebouncedSearch(trimmed);
      setPage(1);
    }, 280);
    return () => window.clearTimeout(timer);
  }, [searchInput, debouncedSearch]);

  const fetchUsers = useCallback(
    async (silent = false) => {
      const reqId = ++listReqRef.current;
      if (!silent) setLoading(true);
      setError(null);
      try {
        const res = await adminService.getUsers({
          search: debouncedSearch || undefined,
          role: roleFilter,
          status: statusFilter,
          page,
          pageSize: PAGE_SIZE,
        });
        if (reqId !== listReqRef.current) return;
        setUsers(res.items);
        setSummary(res.summary);
        setTotalItems(res.totalItems);
        setTotalPages(res.totalPages);
      } catch (err) {
        if (reqId !== listReqRef.current) return;
        setError(err instanceof Error ? err.message : 'Không thể tải danh sách thành viên.');
      } finally {
        if (reqId === listReqRef.current && !silent) setLoading(false);
      }
    },
    [debouncedSearch, roleFilter, statusFilter, page],
  );

  const fetchUserDetail = useCallback(async (userId: string, silent = false) => {
    const reqId = ++detailReqRef.current;
    if (!silent) setDetailLoading(true);
    setDetailError(null);
    try {
      const [detail, activity] = await Promise.all([
        adminService.getUserDetail(userId),
        adminService.getUserActivity(userId),
      ]);
      if (reqId !== detailReqRef.current) return;
      setUserDetail(detail);
      setUserActivity(activity);
    } catch (err) {
      if (reqId !== detailReqRef.current) return;
      setDetailError(err instanceof Error ? err.message : 'Không thể tải hồ sơ người dùng.');
    } finally {
      if (reqId === detailReqRef.current && !silent) setDetailLoading(false);
    }
  }, []);

  useEffect(() => {
    void fetchUsers(false);
  }, [fetchUsers]);

  useEffect(() => {
    if (selectedUserId) {
      void fetchUserDetail(selectedUserId, false);
    } else {
      setUserDetail(null);
      setUserActivity(null);
      setEditMode(false);
    }
  }, [selectedUserId, fetchUserDetail]);

  useEffect(() => {
    return subscribeAdminRealtime(['users', 'reputation', 'orders', 'auctions'], () => {
      void fetchUsers(true);
      if (selectedUserId) {
        void fetchUserDetail(selectedUserId, true);
      }
    });
  }, [fetchUsers, fetchUserDetail, selectedUserId]);

  const buildEditDraft = (u: AdminUserDetailDto | AdminUserItemDto): UpdateAdminUserInput => ({
    fullName: u.fullName,
    email: u.email,
    phone: u.phone || '',
    identityNumber: u.identityNumber || '',
    gender: normalizeGender(u.gender),
    dateOfBirth: u.dateOfBirth ? u.dateOfBirth.slice(0, 10) : '1998-01-01',
    status: u.status === 'LOCKED' ? 'LOCKED' : u.status === 'PENDING' ? 'PENDING' : 'ACTIVE',
    address: {
      addressLine: u.defaultAddress?.addressLine || '',
      ward: u.defaultAddress?.ward || '',
      district: u.defaultAddress?.district || '',
      province: u.defaultAddress?.province || '',
    },
  });

  const canSupportManageTarget = (u: { roles: string[] } | null): boolean => {
    if (!u) return false;
    return !u.roles.includes('ADMIN') && !u.roles.includes('SUPPORT');
  };

  const openUserDetail = (user: AdminUserItemDto) => {
    setSelectedUserId(user.userId);
    setActiveTab('Thông tin');
    setEditMode(false);
  };

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!userDetail || !editDraft) return;
    if (!editDraft.fullName.trim() || !editDraft.email.trim()) {
      toast.error('Vui lòng nhập đầy đủ Họ tên và Email.');
      return;
    }
    setSavingEdit(true);
    try {
      const updated = await adminService.updateUser(userDetail.userId, editDraft);
      setUserDetail(updated);
      setEditMode(false);
      toast.success(`Đã cập nhật hồ sơ thành viên ${updated.fullName}.`);
      void fetchUsers(true);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Không thể cập nhật hồ sơ người dùng.');
    } finally {
      setSavingEdit(false);
    }
  };

  const handleToggleLock = async () => {
    if (!userDetail || !canSupportManageTarget(userDetail)) return;
    const nextStatus = userDetail.status === 'LOCKED' ? 'ACTIVE' : 'LOCKED';
    setSavingEdit(true);
    try {
      const payload = { ...buildEditDraft(userDetail), status: nextStatus as 'ACTIVE' | 'LOCKED' };
      const updated = await adminService.updateUser(userDetail.userId, payload);
      setUserDetail(updated);
      toast.success(
        nextStatus === 'LOCKED'
          ? `Đã tạm khóa tài khoản ${updated.fullName} và thu hồi phiên đăng nhập.`
          : `Đã mở khóa tài khoản ${updated.fullName}.`,
      );
      void fetchUsers(true);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Không thể thay đổi trạng thái tài khoản.');
    } finally {
      setSavingEdit(false);
    }
  };

  const handleApplyReputation = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!userDetail) return;
    if (!repForm.reason.trim() || repForm.reason.trim().length < 5) {
      toast.error('Vui lòng nhập lý do xử lý uy tín (tối thiểu 5 ký tự).');
      return;
    }
    setSavingRep(true);
    try {
      const updated = await adminService.adjustUserReputation(userDetail.userId, repForm);
      setUserDetail(updated);
      setRepModalOpen(false);
      toast.success(
        `Đã cập nhật điểm uy tín của ${updated.fullName}: ${updated.reputationScore}/100 (${updated.trustLevel}).`,
      );
      void fetchUsers(true);
      void fetchUserDetail(userDetail.userId, true);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Không thể cập nhật điểm uy tín.');
    } finally {
      setSavingRep(false);
    }
  };

  const handleExportCsv = () => {
    if (users.length === 0) {
      toast.info('Không có dữ liệu người dùng để xuất.');
      return;
    }
    const header = ['Username', 'HoTen', 'Email', 'SDT', 'VaiTro', 'DiemUyTin', 'CapDo', 'TrangThai'];
    const rows = users.map((u) => [
      u.username,
      u.fullName,
      u.email,
      u.phone,
      u.primaryRole,
      String(u.reputationScore),
      u.trustLevel,
      u.status,
    ]);
    const csv = [header, ...rows]
      .map((cols) => cols.map((c) => `"${String(c ?? '').replace(/"/g, '""')}"`).join(','))
      .join('\n');
    const blob = new Blob(['\uFEFF' + csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `nexus-support-users-page-${page}.csv`;
    a.click();
    URL.revokeObjectURL(url);
    toast.success(`Đã xuất ${users.length} thành viên ra file CSV.`);
  };

  const getRoleBadge = (role: AdminUserRoleCode) => {
    switch (role) {
      case 'ADMIN':
        return (
          <span className="inline-flex h-8 w-36 shrink-0 items-center justify-center gap-2 whitespace-nowrap rounded-lg border border-emerald-600 bg-emerald-700 px-3 py-1.5 text-[11px] font-semibold text-white shadow-sm shadow-emerald-900/15">
            <span className="size-1.5 rounded-full bg-emerald-200 ring-2 ring-emerald-300/20" />
            Quản trị viên
          </span>
        );
      case 'SUPPORT':
        return (
          <span className="inline-flex h-8 w-36 shrink-0 items-center justify-center gap-2 whitespace-nowrap rounded-lg border border-violet-200 bg-violet-100 px-3 py-1.5 text-[11px] font-semibold text-violet-800 shadow-sm shadow-violet-900/5">
            <span className="size-1.5 rounded-full bg-violet-600 ring-2 ring-violet-200" />
            CSKH / Hỗ trợ
          </span>
        );
      case 'SELLER':
        return (
          <span className="inline-flex h-8 w-36 shrink-0 items-center justify-center gap-2 whitespace-nowrap rounded-lg border border-amber-200 bg-amber-100 px-3 py-1.5 text-[11px] font-semibold text-amber-900 shadow-sm shadow-amber-900/5">
            <span className="size-1.5 rounded-full bg-amber-600 ring-2 ring-amber-200" />
            Đối tác bán hàng
          </span>
        );
      default:
        return (
          <span className="inline-flex h-8 w-36 shrink-0 items-center justify-center gap-2 whitespace-nowrap rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-1.5 text-[11px] font-semibold text-emerald-800 shadow-sm shadow-emerald-900/5">
            <span className="size-1.5 rounded-full bg-emerald-600 ring-2 ring-emerald-100" />
            Khách mua hàng
          </span>
        );
    }
  };

  const getStatusBadge = (status: AdminUserStatus) => {
    switch (status) {
      case 'ACTIVE':
        return (
          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-medium bg-emerald-50 text-emerald-700 border border-emerald-200/60">
            <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
            Đang hoạt động
          </span>
        );
      case 'LOCKED':
        return (
          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-medium bg-rose-50 text-rose-700 border border-rose-200/60">
            <span className="w-1.5 h-1.5 rounded-full bg-rose-500" />
            Đang tạm khóa
          </span>
        );
      case 'PENDING':
        return (
          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-medium bg-amber-50 text-amber-800 border border-amber-200/60">
            <span className="w-1.5 h-1.5 rounded-full bg-amber-500" />
            Chờ xác minh
          </span>
        );
      default:
        return (
          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-medium bg-slate-100 text-slate-600">
            Ngừng hoạt động
          </span>
        );
    }
  };

  const getTrustBadge = (trust: AdminTrustLevel, score: number) => {
    if (trust === 'HIGH' || score >= 70) {
      return <span className="text-[11px] font-medium text-emerald-700">Uy tín tốt</span>;
    }
    if (trust === 'NORMAL' || score >= 50) {
      return <span className="text-[11px] font-medium text-slate-600">Đạt chuẩn mua bán</span>;
    }
    if (trust === 'LOW' || score >= 40) {
      return <span className="text-[11px] font-medium text-amber-700">Hạn chế mở bán</span>;
    }
    return <span className="text-[11px] font-medium text-rose-600">Tạm ngưng giao dịch</span>;
  };

  return (
    <div className="space-y-6 pb-16">
      {selectedUserId ? (
        /* USER DETAIL VIEW — Matching Admin Design System */
        <div className="space-y-6">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div>
              <div className="flex items-center gap-2 text-xs text-slate-400 mb-1">
                <span>Người dùng</span>
                <span>/</span>
                <button
                  type="button"
                  onClick={() => setSelectedUserId(null)}
                  className="hover:text-emerald-700 hover:underline cursor-pointer"
                >
                  Quản lý người dùng
                </button>
                <span>/</span>
                <span className="text-slate-700 font-medium">
                  {userDetail?.fullName ?? 'Đang tải...'}
                </span>
              </div>
              <h1 className="text-2xl font-bold text-slate-900 tracking-tight">
                Hồ sơ Thành viên &amp; Lịch sử giao dịch
              </h1>
              <p className="text-xs text-slate-500 mt-1">
                Tra cứu thông tin định danh, đơn hàng, phiên đấu giá và hỗ trợ xử lý điểm uy tín.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {userDetail && canSupportManageTarget(userDetail) && (
                <button
                  type="button"
                  disabled={savingEdit}
                  onClick={() => void handleToggleLock()}
                  className={`px-4 py-2 text-xs font-semibold rounded-xl border transition-colors cursor-pointer disabled:opacity-50 ${
                    userDetail.status === 'LOCKED'
                      ? 'bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border-emerald-200'
                      : 'bg-rose-50 hover:bg-rose-100 text-rose-700 border-rose-200'
                  }`}
                >
                  {userDetail.status === 'LOCKED' ? 'Mở khóa tài khoản' : 'Tạm khóa tài khoản'}
                </button>
              )}
              <button
                type="button"
                onClick={() => setSelectedUserId(null)}
                className="px-4 py-2 bg-white hover:bg-slate-50 text-slate-700 text-xs font-semibold rounded-xl border border-slate-200 shadow-2xs transition-colors cursor-pointer"
              >
                ← Quay lại danh sách
              </button>
            </div>
          </div>

          {detailLoading && !userDetail ? (
            <div className="bg-white rounded-2xl border border-slate-200/80 p-12 text-center text-xs text-slate-400 shadow-2xs">
              Đang tải thông tin thành viên...
            </div>
          ) : detailError || !userDetail ? (
            <div className="bg-rose-50 rounded-2xl border border-rose-200 p-5 text-xs text-rose-700 flex items-center justify-between">
              <span>{detailError ?? 'Không tìm thấy hồ sơ thành viên.'}</span>
              <button
                type="button"
                onClick={() => void fetchUserDetail(selectedUserId, false)}
                className="px-3 py-1.5 bg-rose-600 text-white rounded-lg font-semibold cursor-pointer"
              >
                Thử lại
              </button>
            </div>
          ) : (
            <>
              {/* Overview Strip */}
              <div className="bg-white rounded-2xl border border-slate-200/80 p-5 shadow-2xs grid grid-cols-1 md:grid-cols-4 divide-y md:divide-y-0 md:divide-x divide-slate-100 gap-4">
                <div className="flex items-center gap-3.5">
                  <div
                    className={`relative w-11 h-11 rounded-full font-bold text-sm flex items-center justify-center shrink-0 ${
                      userDetail.primaryRole === 'ADMIN'
                        ? 'bg-emerald-700 text-white border border-emerald-600'
                        : userDetail.primaryRole === 'SELLER'
                          ? 'bg-amber-50 text-amber-800 border border-amber-200/60'
                          : userDetail.primaryRole === 'SUPPORT'
                            ? 'bg-violet-100 text-violet-800 border border-violet-200'
                            : 'bg-emerald-50 text-emerald-800 border border-emerald-200'
                    }`}
                  >
                    {userDetail.fullName
                      .split(' ')
                      .filter(Boolean)
                      .map((n) => n[0])
                      .slice(-2)
                      .join('')
                      .toUpperCase()}
                  </div>
                  <div className="min-w-0">
                    <div className="text-sm font-bold text-slate-900 truncate">{userDetail.fullName}</div>
                    <div className="text-[11px] text-slate-500 truncate">{userDetail.email}</div>
                    <div className="text-[10.5px] font-mono text-slate-400">@{userDetail.username}</div>
                  </div>
                </div>
                <div className="pt-3 md:pt-0 md:pl-5 flex flex-col justify-center gap-1.5">
                  <span className="text-[10px] font-semibold uppercase tracking-wide text-slate-400">
                    Vai trò
                  </span>
                  {getRoleBadge(userDetail.primaryRole)}
                </div>
                <div className="pt-3 md:pt-0 md:pl-5 flex flex-col justify-center gap-1">
                  <span className="text-[10px] font-semibold uppercase tracking-wide text-slate-400">
                    Uy tín
                  </span>
                  {userDetail.primaryRole === 'ADMIN' ? (
                    <span className="text-xs font-medium text-slate-700">Ban quản trị sàn</span>
                  ) : (
                    <div className="space-y-1">
                      <AdminUserReputationBar score={userDetail.reputationScore} />
                      <div>{getTrustBadge(userDetail.trustLevel, userDetail.reputationScore)}</div>
                    </div>
                  )}
                </div>
                <div className="pt-3 md:pt-0 md:pl-5 flex flex-col justify-center gap-1.5">
                  <span className="text-[10px] font-semibold uppercase tracking-wide text-slate-400">
                    Trạng thái tài khoản
                  </span>
                  <div>{getStatusBadge(userDetail.primaryRole === 'ADMIN' ? 'ACTIVE' : userDetail.status)}</div>
                </div>
              </div>

              {/* Detail Tabs Card */}
              <div className="bg-white rounded-2xl border border-slate-200/80 shadow-2xs overflow-hidden">
                <div className="flex items-center gap-2 sm:gap-4 px-5 border-b border-slate-200/70 overflow-x-auto">
                  {(['Thông tin', 'Đơn hàng', 'Đấu giá', 'Uy tín'] as const).map((tab) => (
                    <button
                      key={tab}
                      type="button"
                      onClick={() => setActiveTab(tab)}
                      className={`min-h-12 whitespace-nowrap border-b-2 px-3 py-3 text-xs font-medium transition-colors cursor-pointer flex items-center gap-1.5 ${
                        activeTab === tab
                          ? 'border-emerald-600 bg-emerald-50/40 font-semibold text-emerald-700'
                          : 'border-transparent text-slate-500 hover:bg-slate-50 hover:text-slate-800'
                      }`}
                    >
                      <span>{tab}</span>
                      {tab === 'Đơn hàng' && userActivity && (
                        <span className="text-[10px] px-1.5 py-0.5 rounded-full bg-slate-100 text-slate-600">
                          {userActivity.summary.totalOrders}
                        </span>
                      )}
                      {tab === 'Đấu giá' && userActivity && (
                        <span className="text-[10px] px-1.5 py-0.5 rounded-full bg-slate-100 text-slate-600">
                          {userActivity.summary.totalAuctions}
                        </span>
                      )}
                    </button>
                  ))}
                </div>

                <div className="p-6">
                  {activeTab === 'Thông tin' && (
                    <div className="space-y-5">
                      <div className="flex items-center justify-between pb-3 border-b border-slate-100">
                        <h3 className="text-xs font-bold text-slate-800 uppercase tracking-wide">
                          Thông tin cá nhân &amp; Bảo mật
                        </h3>
                        {canSupportManageTarget(userDetail) ? (
                          !editMode ? (
                            <button
                              type="button"
                              onClick={() => {
                                setEditDraft(buildEditDraft(userDetail));
                                setEditMode(true);
                              }}
                              className="px-3 py-1.5 rounded-xl bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border border-emerald-200 text-xs font-semibold cursor-pointer"
                            >
                              ✎ Sửa thông tin
                            </button>
                          ) : (
                            <div className="flex items-center gap-2">
                              <button
                                type="button"
                                disabled={savingEdit}
                                onClick={() => setEditMode(false)}
                                className="px-3 py-1.5 rounded-xl border border-slate-200 text-slate-600 hover:bg-slate-50 text-xs font-semibold cursor-pointer"
                              >
                                Hủy
                              </button>
                              <button
                                type="submit"
                                form="support-edit-user-form"
                                disabled={savingEdit}
                                className="px-4 py-1.5 rounded-xl bg-[#059669] hover:bg-[#047857] text-white text-xs font-semibold cursor-pointer disabled:opacity-50"
                              >
                                {savingEdit ? 'Đang lưu...' : 'Lưu thay đổi'}
                              </button>
                            </div>
                          )
                        ) : (
                          <span className="text-[11px] text-slate-400 italic">
                            Tài khoản nội bộ (chỉ xem)
                          </span>
                        )}
                      </div>

                      {editMode && editDraft ? (
                        <form
                          id="support-edit-user-form"
                          onSubmit={(e) => void handleSaveProfile(e)}
                          className="grid grid-cols-1 md:grid-cols-2 gap-4"
                        >
                          <div>
                            <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                              Họ và tên *
                            </label>
                            <input
                              type="text"
                              required
                              value={editDraft.fullName}
                              onChange={(e) => setEditDraft({ ...editDraft, fullName: e.target.value })}
                              className="w-full text-xs px-3 py-2.5 border border-slate-200 rounded-xl focus:outline-none focus:border-emerald-500"
                            />
                          </div>
                          <div>
                            <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                              Email *
                            </label>
                            <input
                              type="email"
                              required
                              value={editDraft.email}
                              onChange={(e) => setEditDraft({ ...editDraft, email: e.target.value })}
                              className="w-full text-xs px-3 py-2.5 border border-slate-200 rounded-xl focus:outline-none focus:border-emerald-500"
                            />
                          </div>
                          <div>
                            <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                              Số điện thoại
                            </label>
                            <input
                              type="text"
                              value={editDraft.phone}
                              onChange={(e) => setEditDraft({ ...editDraft, phone: e.target.value })}
                              className="w-full text-xs px-3 py-2.5 border border-slate-200 rounded-xl focus:outline-none focus:border-emerald-500"
                            />
                          </div>
                          <div>
                            <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                              CCCD / Định danh
                            </label>
                            <input
                              type="text"
                              value={editDraft.identityNumber}
                              onChange={(e) =>
                                setEditDraft({ ...editDraft, identityNumber: e.target.value })
                              }
                              className="w-full text-xs px-3 py-2.5 border border-slate-200 rounded-xl focus:outline-none focus:border-emerald-500"
                            />
                          </div>
                          <div>
                            <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                              Ngày sinh
                            </label>
                            <input
                              type="date"
                              value={editDraft.dateOfBirth}
                              onChange={(e) =>
                                setEditDraft({ ...editDraft, dateOfBirth: e.target.value })
                              }
                              className="w-full text-xs px-3 py-2.5 border border-slate-200 rounded-xl focus:outline-none focus:border-emerald-500"
                            />
                          </div>
                          <div>
                            <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                              Giới tính
                            </label>
                            <select
                              value={editDraft.gender}
                              onChange={(e) =>
                                setEditDraft({
                                  ...editDraft,
                                  gender: e.target.value as 'MALE' | 'FEMALE' | 'OTHER',
                                })
                              }
                              className="w-full text-xs px-3 py-2.5 border border-slate-200 rounded-xl focus:outline-none focus:border-emerald-500"
                            >
                              <option value="MALE">Nam</option>
                              <option value="FEMALE">Nữ</option>
                              <option value="OTHER">Khác</option>
                            </select>
                          </div>
                          <div>
                            <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                              Trạng thái tài khoản
                            </label>
                            <select
                              value={editDraft.status}
                              onChange={(e) =>
                                setEditDraft({
                                  ...editDraft,
                                  status: e.target.value as 'ACTIVE' | 'LOCKED' | 'PENDING',
                                })
                              }
                              className="w-full text-xs px-3 py-2.5 border border-slate-200 rounded-xl focus:outline-none focus:border-emerald-500"
                            >
                              <option value="ACTIVE">Đang hoạt động</option>
                              <option value="LOCKED">Đang tạm khóa</option>
                              <option value="PENDING">Chờ xác minh</option>
                            </select>
                          </div>
                          <div>
                            <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                              Tỉnh / Thành phố
                            </label>
                            <input
                              type="text"
                              value={editDraft.address.province ?? ''}
                              onChange={(e) =>
                                setEditDraft({
                                  ...editDraft,
                                  address: { ...editDraft.address, province: e.target.value },
                                })
                              }
                              className="w-full text-xs px-3 py-2.5 border border-slate-200 rounded-xl focus:outline-none focus:border-emerald-500"
                            />
                          </div>
                          <div className="md:col-span-2">
                            <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                              Địa chỉ liên hệ
                            </label>
                            <input
                              type="text"
                              value={editDraft.address.addressLine}
                              onChange={(e) =>
                                setEditDraft({
                                  ...editDraft,
                                  address: { ...editDraft.address, addressLine: e.target.value },
                                })
                              }
                              className="w-full text-xs px-3 py-2.5 border border-slate-200 rounded-xl focus:outline-none focus:border-emerald-500"
                            />
                          </div>
                        </form>
                      ) : (
                        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-y-4 gap-x-6 text-xs">
                          <div>
                            <span className="text-slate-400 font-semibold block text-[10px] uppercase">
                              Mã định danh (UUID)
                            </span>
                            <span className="font-mono text-slate-700 break-all">{userDetail.userId}</span>
                          </div>
                          <div>
                            <span className="text-slate-400 font-semibold block text-[10px] uppercase">
                              Họ và tên
                            </span>
                            <span className="font-semibold text-slate-900">{userDetail.fullName}</span>
                          </div>
                          <div>
                            <span className="text-slate-400 font-semibold block text-[10px] uppercase">
                              Email
                            </span>
                            <span className="font-semibold text-slate-900">{userDetail.email}</span>
                            <span
                              className={`ml-2 text-[10px] font-semibold px-1.5 py-0.5 rounded-full ${
                                userDetail.emailVerified
                                  ? 'bg-emerald-50 text-emerald-700'
                                  : 'bg-amber-50 text-amber-700'
                              }`}
                            >
                              {userDetail.emailVerified ? 'Đã xác minh' : 'Chưa xác minh'}
                            </span>
                          </div>
                          <div>
                            <span className="text-slate-400 font-semibold block text-[10px] uppercase">
                              Số điện thoại
                            </span>
                            <span className="font-semibold text-slate-900">{userDetail.phone || '—'}</span>
                          </div>
                          <div>
                            <span className="text-slate-400 font-semibold block text-[10px] uppercase">
                              CCCD / Định danh
                            </span>
                            <span className="font-semibold text-slate-900 font-mono">
                              {userDetail.identityNumber || '—'}
                            </span>
                          </div>
                          <div>
                            <span className="text-slate-400 font-semibold block text-[10px] uppercase">
                              Ngày sinh / Giới tính
                            </span>
                            <span className="font-semibold text-slate-900">
                              {formatDateOnly(userDetail.dateOfBirth)} • {genderLabel(userDetail.gender)}
                            </span>
                          </div>
                          <div className="md:col-span-2">
                            <span className="text-slate-400 font-semibold block text-[10px] uppercase">
                              Địa chỉ mặc định
                            </span>
                            <span className="font-semibold text-slate-900">{userDetail.addressSummary}</span>
                          </div>
                          <div>
                            <span className="text-slate-400 font-semibold block text-[10px] uppercase">
                              Phiên đăng nhập &amp; Đăng nhập lỗi
                            </span>
                            <span className="font-semibold text-slate-900">
                              {userDetail.activeSessionCount} phiên đang mở • {userDetail.failedLoginAttempts} lần sai mật khẩu
                            </span>
                          </div>
                          <div>
                            <span className="text-slate-400 font-semibold block text-[10px] uppercase">
                              Đăng nhập gần nhất
                            </span>
                            <span className="font-semibold text-slate-900">
                              {userDetail.lastLoginAt ? vietnamDateTime(userDetail.lastLoginAt) : 'Chưa đăng nhập'}
                            </span>
                          </div>
                          <div>
                            <span className="text-slate-400 font-semibold block text-[10px] uppercase">
                              Ngày tạo tài khoản
                            </span>
                            <span className="font-semibold text-slate-900">
                              {vietnamDateTime(userDetail.createdAt)}
                            </span>
                          </div>
                        </div>
                      )}
                    </div>
                  )}

                  {activeTab === 'Đơn hàng' && (
                    <div className="space-y-4">
                      {userActivity && (
                        <AdminSummaryCards
                          label="Thống kê đơn hàng thành viên"
                          items={[
                            { key: 'total', label: 'Tổng đơn hàng', value: userActivity.summary.totalOrders, detail: 'Bao gồm cả vai trò mua & bán' },
                            { key: 'done', label: 'Hoàn tất', value: userActivity.summary.completedOrders, detail: 'Đơn hàng giao dịch thành công' },
                            { key: 'cancel', label: 'Hủy / Hoàn tiền', value: userActivity.summary.cancelledOrders, detail: 'Đơn bị hủy hoặc hoàn tiền' },
                            { key: 'rate', label: 'Tỷ lệ hoàn tất', value: `${userActivity.summary.completionRate}%`, detail: 'Tỷ lệ hoàn tất giao dịch' },
                          ]}
                        />
                      )}

                      {!userActivity || userActivity.orders.length === 0 ? (
                        <div className="p-10 text-center text-xs text-slate-400 bg-slate-50/70 rounded-xl">
                          Thành viên này chưa có giao dịch đơn hàng nào.
                        </div>
                      ) : (
                        <div className="overflow-x-auto border border-slate-200/70 rounded-xl">
                          <table className="w-full text-left text-xs">
                            <thead className="bg-slate-50/70 text-[11px] font-semibold text-slate-500 border-b border-slate-200/70">
                              <tr>
                                <th className="py-3 px-4">Mã đơn</th>
                                <th className="py-3 px-4">Vai trò</th>
                                <th className="py-3 px-4">Sản phẩm &amp; Đối tác</th>
                                <th className="py-3 px-4 text-right">Tổng tiền</th>
                                <th className="py-3 px-4">Trạng thái</th>
                                <th className="py-3 px-4">Ngày tạo</th>
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-slate-100">
                              {userActivity.orders.map((order) => {
                                const st = ORDER_STATUS_LABEL[order.status] ?? {
                                  label: order.status,
                                  cls: 'bg-slate-100 text-slate-600',
                                };
                                return (
                                  <tr key={order.orderId} className="hover:bg-slate-50/70">
                                    <td className="py-3 px-4 font-mono font-semibold text-slate-900">
                                      #{order.orderCode}
                                    </td>
                                    <td className="py-3 px-4">
                                      <span
                                        className={`px-2.5 py-0.5 rounded-full text-[11px] font-semibold ${
                                          order.roleInOrder === 'SELLER'
                                            ? 'bg-amber-50 text-amber-800 border border-amber-200/60'
                                            : 'bg-emerald-50 text-emerald-700 border border-emerald-200/60'
                                        }`}
                                      >
                                        {order.roleInOrder === 'SELLER' ? 'Người bán' : 'Người mua'}
                                      </span>
                                    </td>
                                    <td className="py-3 px-4">
                                      <div className="font-semibold text-slate-900">{order.itemsSummary}</div>
                                      <div className="text-[11px] text-slate-500">
                                        Đối tác: {order.counterpartyName}
                                      </div>
                                    </td>
                                    <td className="py-3 px-4 text-right font-semibold text-slate-900 whitespace-nowrap">
                                      {formatVnd(order.totalAmount)}
                                    </td>
                                    <td className="py-3 px-4">
                                      <span className={`px-2.5 py-0.5 rounded-full text-[11px] font-medium ${st.cls}`}>
                                        {st.label}
                                      </span>
                                    </td>
                                    <td className="py-3 px-4 text-slate-500 whitespace-nowrap">
                                      {vietnamDateTime(order.createdAt)}
                                    </td>
                                  </tr>
                                );
                              })}
                            </tbody>
                          </table>
                        </div>
                      )}
                    </div>
                  )}

                  {activeTab === 'Đấu giá' && (
                    <div className="space-y-4">
                      {userActivity && (
                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                          <div className="rounded-2xl border border-emerald-100 bg-emerald-50 p-4">
                            <span className="text-[11px] font-semibold uppercase text-emerald-800/80">
                              Phiên liên quan
                            </span>
                            <div className="text-2xl font-semibold text-slate-900 mt-1.5">
                              {userActivity.summary.totalAuctions}
                            </div>
                          </div>
                          <div className="rounded-2xl border border-emerald-100 bg-emerald-50 p-4">
                            <span className="text-[11px] font-semibold uppercase text-emerald-800/80">
                              Phiên thắng đấu giá
                            </span>
                            <div className="text-2xl font-semibold text-slate-900 mt-1.5">
                              {userActivity.summary.wonAuctions}
                            </div>
                          </div>
                          <div className="rounded-2xl border border-emerald-100 bg-emerald-50 p-4">
                            <span className="text-[11px] font-semibold uppercase text-emerald-800/80">
                              Tổng lượt đặt giá (Bid)
                            </span>
                            <div className="text-2xl font-semibold text-slate-900 mt-1.5">
                              {userActivity.summary.bidsCount}
                            </div>
                          </div>
                        </div>
                      )}

                      {!userActivity || userActivity.auctions.length === 0 ? (
                        <div className="p-10 text-center text-xs text-slate-400 bg-slate-50/70 rounded-xl">
                          Thành viên này chưa tham gia hoặc mở phiên đấu giá nào.
                        </div>
                      ) : (
                        <div className="overflow-x-auto border border-slate-200/70 rounded-xl">
                          <table className="w-full text-left text-xs">
                            <thead className="bg-slate-50/70 text-[11px] font-semibold text-slate-500 border-b border-slate-200/70">
                              <tr>
                                <th className="py-3 px-4">Mã phiên</th>
                                <th className="py-3 px-4">Sản phẩm đấu giá</th>
                                <th className="py-3 px-4">Vai trò</th>
                                <th className="py-3 px-4 text-right">Giá hiện tại</th>
                                <th className="py-3 px-4">Trạng thái</th>
                                <th className="py-3 px-4">Kết thúc</th>
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-slate-100">
                              {userActivity.auctions.map((auc) => {
                                const st = AUCTION_STATUS_LABEL[auc.status] ?? {
                                  label: auc.status,
                                  cls: 'bg-slate-100 text-slate-600',
                                };
                                return (
                                  <tr key={auc.auctionId} className="hover:bg-slate-50/70">
                                    <td className="py-3 px-4 font-mono font-semibold text-slate-900">
                                      #{auc.auctionCode}
                                    </td>
                                    <td className="py-3 px-4 font-semibold text-slate-900">
                                      {auc.productName}
                                    </td>
                                    <td className="py-3 px-4">
                                      <span
                                        className={`px-2.5 py-0.5 rounded-full text-[11px] font-semibold ${
                                          auc.roleInAuction === 'WINNER'
                                            ? 'bg-amber-50 text-amber-800 border border-amber-200/60'
                                            : auc.roleInAuction === 'SELLER'
                                              ? 'bg-emerald-50 text-emerald-700 border border-emerald-200/60'
                                              : 'bg-blue-50 text-blue-700 border border-blue-200/60'
                                        }`}
                                      >
                                        {auc.roleInAuction === 'WINNER'
                                          ? 'Người thắng'
                                          : auc.roleInAuction === 'SELLER'
                                            ? 'Chủ phiên'
                                            : 'Người đặt giá'}
                                      </span>
                                    </td>
                                    <td className="py-3 px-4 text-right font-semibold text-slate-900 whitespace-nowrap">
                                      {formatVnd(auc.currentPrice)}
                                    </td>
                                    <td className="py-3 px-4">
                                      <span className={`px-2.5 py-0.5 rounded-full text-[11px] font-medium ${st.cls}`}>
                                        {st.label}
                                      </span>
                                    </td>
                                    <td className="py-3 px-4 text-slate-500 whitespace-nowrap">
                                      {vietnamDateTime(auc.endAt)}
                                    </td>
                                  </tr>
                                );
                              })}
                            </tbody>
                          </table>
                        </div>
                      )}
                    </div>
                  )}

                  {activeTab === 'Uy tín' && (
                    <div className="space-y-5">
                      <div className="p-5 rounded-2xl border border-emerald-100 bg-emerald-50 flex flex-wrap items-center justify-between gap-4">
                        <div className="space-y-2">
                          <div className="text-xs font-semibold uppercase tracking-wide text-emerald-800/80">
                            Điểm tín nhiệm &amp; Ngưỡng quyền hạn
                          </div>
                          <div className="flex items-center gap-3">
                            <AdminUserReputationBar score={userDetail.reputationScore} />
                            {getTrustBadge(userDetail.trustLevel, userDetail.reputationScore)}
                          </div>
                          <div className="flex flex-wrap gap-2 pt-1 text-[11px] font-bold">
                            <span
                              className={`px-2.5 py-0.5 rounded ${
                                userDetail.canSell
                                  ? 'bg-white text-emerald-700 border border-emerald-200'
                                  : 'bg-rose-100 text-rose-700'
                              }`}
                            >
                              Bán hàng: {userDetail.canSell ? 'Cho phép' : 'Bị khóa'}
                            </span>
                            <span
                              className={`px-2.5 py-0.5 rounded ${
                                userDetail.canBid
                                  ? 'bg-white text-emerald-700 border border-emerald-200'
                                  : 'bg-rose-100 text-rose-700'
                              }`}
                            >
                              Đặt thầu: {userDetail.canBid ? 'Cho phép' : 'Bị khóa'}
                            </span>
                            {userActivity && (
                              <span className="px-2.5 py-0.5 rounded bg-white text-slate-700 border border-slate-200">
                                Vi phạm: {userActivity.summary.violationsCount} lần
                              </span>
                            )}
                          </div>
                        </div>

                        {canSupportManageTarget(userDetail) && (
                          <button
                            type="button"
                            onClick={() => {
                              setRepForm({
                                mode: 'PENALTY',
                                penaltyCode: 'PAYMENT_TIMEOUT',
                                pointsDelta: -10,
                                reason: PENALTY_PRESETS[0]!.defaultReason,
                              });
                              setRepModalOpen(true);
                            }}
                            className="px-4 py-2 rounded-xl bg-amber-50 hover:bg-amber-100 text-amber-800 font-bold text-xs border border-amber-200 cursor-pointer shadow-2xs"
                          >
                            Trừ điểm / Điều chỉnh ±
                          </button>
                        )}
                      </div>

                      <div>
                        <h4 className="text-xs font-bold text-slate-800 uppercase tracking-wide mb-3">
                          Lịch sử biến động điểm uy tín ({userDetail.reputationHistory.length})
                        </h4>
                        {userDetail.reputationHistory.length === 0 ? (
                          <div className="p-8 text-center text-xs text-slate-400 bg-slate-50/70 rounded-xl">
                            Chưa có biến động điểm uy tín nào được ghi nhận.
                          </div>
                        ) : (
                          <div className="space-y-2.5">
                            {userDetail.reputationHistory.map((ev) => (
                              <div
                                key={ev.eventId}
                                className="p-3.5 rounded-xl border border-slate-200/70 bg-slate-50/50 flex flex-wrap items-start justify-between gap-3 text-xs"
                              >
                                <div className="space-y-1">
                                  <div className="flex items-center gap-2">
                                    <span className="font-semibold text-slate-900">{ev.eventType}</span>
                                    {ev.penaltyCode && (
                                      <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-rose-100 text-rose-700">
                                        {ev.penaltyCode}
                                      </span>
                                    )}
                                  </div>
                                  <p className="text-slate-600">{ev.reason}</p>
                                  <div className="text-[11px] text-slate-400">
                                    Người xử lý: <strong className="text-slate-600">{ev.actorName}</strong> •{' '}
                                    {vietnamDateTime(ev.occurredAt)}
                                  </div>
                                </div>
                                <div className="text-right shrink-0">
                                  <div
                                    className={`text-sm font-black ${
                                      ev.pointsDelta < 0 ? 'text-rose-600' : 'text-emerald-700'
                                    }`}
                                  >
                                    {ev.pointsDelta > 0 ? `+${ev.pointsDelta}` : ev.pointsDelta} điểm
                                  </div>
                                  <div className="text-[11px] text-slate-500">
                                    {ev.oldScore} → <strong>{ev.newScore}/100</strong>
                                  </div>
                                </div>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    </div>
                  )}
                </div>
              </div>
            </>
          )}
        </div>
      ) : (
        /* USER LIST VIEW — Pixel-matched to AdminUsersPage */
        <>
          <AdminWorkspaceHeader section="Người dùng" title="Quản lý người dùng" description="Tra cứu hồ sơ và lịch sử giao dịch của người dùng.">
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={handleExportCsv}
                className="inline-flex items-center gap-1.5 px-4 py-2 bg-[#059669] hover:bg-[#047857] text-white rounded-xl text-xs font-semibold transition-colors shadow-2xs cursor-pointer"
              >
                <Icon name="external" size={14} />
                <span>Xuất danh sách</span>
              </button>
            </div>
          </AdminWorkspaceHeader>

          {/* 2. SUMMARY CARDS */}
          <AdminSummaryCards
            label="Thống kê người dùng"
            items={[
              {
                key: 'buyer',
                label: 'Người mua',
                value: summary.buyerCount,
                detail: 'Tài khoản mua sắm và tham gia đấu giá',
              },
              {
                key: 'seller',
                label: 'Người bán',
                value: summary.sellerCount,
                detail: 'Gian hàng đăng bán và mở phiên đấu giá',
              },
              {
                key: 'support',
                label: 'CSKH',
                value: summary.supportCount,
                detail: 'Tài khoản chăm sóc và hỗ trợ khách hàng',
              },
              {
                key: 'admin',
                label: 'Quản trị viên',
                value: summary.adminCount,
                detail: 'Tài khoản quản trị và vận hành hệ thống',
              },
            ]}
          />

          {/* 3. FILTER & SEARCH BAR */}
          <div className="rounded-2xl border border-slate-200/80 bg-white shadow-2xs">
            <div className="flex flex-col border-b border-slate-200/70 sm:flex-row sm:items-stretch">
              <div className="relative min-w-0 flex-1">
                <div className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none">
                  <Icon name="search" size={15} />
                </div>
                <input
                  type="text"
                  aria-label="Tìm kiếm người dùng"
                  value={searchInput}
                  onChange={(e) => setSearchInput(e.target.value)}
                  placeholder="Tìm theo tên khách hàng, email, số điện thoại, CCCD..."
                  className="min-h-14 w-full rounded-t-2xl bg-slate-50/40 pl-10 pr-4 py-4 text-xs text-slate-800 placeholder-slate-400 focus:outline-none focus:bg-emerald-50/40 focus:shadow-[inset_0_-2px_0_0_#059669] transition-colors sm:rounded-tr-none"
                />
              </div>

              <AdminUserStatusFilter
                value={statusFilter}
                onChange={(value) => {
                  setStatusFilter(value);
                  setPage(1);
                }}
              />
            </div>

            <div className="flex flex-col gap-2 px-4 sm:flex-row sm:items-center sm:justify-between">
              <div className="min-w-0 flex-1">
                <div
                  role="group"
                  aria-label="Lọc theo vai trò"
                  className="flex min-h-12 flex-wrap items-stretch gap-1 sm:gap-3"
                >
                  {[
                    { value: 'ALL', label: 'Tất cả' },
                    { value: 'BUYER', label: 'Người mua' },
                    { value: 'SELLER', label: 'Người bán' },
                    { value: 'SUPPORT', label: 'CSKH' },
                    { value: 'ADMIN', label: 'Quản trị viên' },
                  ].map((role) => (
                    <button
                      key={role.value}
                      type="button"
                      aria-pressed={roleFilter === role.value}
                      onClick={() => {
                        setRoleFilter(role.value);
                        setPage(1);
                      }}
                      className={`min-h-12 whitespace-nowrap border-b-2 px-3 py-3 text-xs font-medium transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-[-3px] focus-visible:outline-emerald-600 ${
                        roleFilter === role.value
                          ? 'border-emerald-600 bg-emerald-50/40 font-semibold text-emerald-700'
                          : 'border-transparent text-slate-500 hover:bg-slate-50 hover:text-slate-800'
                      }`}
                    >
                      {role.label}
                    </button>
                  ))}
                </div>
              </div>

              {(searchInput || roleFilter !== 'ALL' || statusFilter !== 'ALL') && (
                <button
                  type="button"
                  onClick={() => {
                    setSearchInput('');
                    setDebouncedSearch('');
                    setRoleFilter('ALL');
                    setStatusFilter('ALL');
                    setPage(1);
                  }}
                  className="px-3 py-2 text-xs font-medium text-rose-600 hover:bg-rose-50 rounded-xl transition-colors cursor-pointer"
                >
                  Xóa bộ lọc
                </button>
              )}
            </div>
          </div>

          {/* 4. MEMBERS DATA TABLE */}
          <div className="bg-white rounded-2xl border border-slate-200/80 shadow-2xs">
            {error && (
              <div className="p-4 bg-rose-50 border-b border-rose-200 text-rose-700 text-xs font-medium flex items-center justify-between rounded-t-2xl">
                <span>{error}</span>
                <button
                  type="button"
                  onClick={() => void fetchUsers(false)}
                  className="px-3 py-1 bg-rose-600 text-white rounded-lg cursor-pointer"
                >
                  Thử lại
                </button>
              </div>
            )}

            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="bg-slate-50/70 border-b border-slate-200/70 text-[11px] font-semibold text-slate-500">
                    <th className="py-3.5 px-5">Người dùng</th>
                    <th className="py-3.5 px-4">Vai trò</th>
                    <th className="py-3.5 px-4">Uy tín</th>
                    <th className="py-3.5 px-4">Liên hệ &amp; địa chỉ</th>
                    <th className="py-3.5 px-4 whitespace-nowrap">Trạng thái tài khoản</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-xs">
                  {loading ? (
                    <tr>
                      <td colSpan={5} className="py-12 text-center text-slate-400 font-medium">
                        Đang tải danh sách thành viên...
                      </td>
                    </tr>
                  ) : users.length > 0 ? (
                    users.map((user) => {
                      const isAdminAccount = user.primaryRole === 'ADMIN';
                      return (
                        <tr
                          key={user.userId}
                          className="hover:bg-slate-50/70 transition-colors cursor-pointer"
                          onClick={() => openUserDetail(user)}
                        >
                          {/* Col 1: Member Info */}
                          <td className="py-3.5 px-5">
                            <div className={`flex items-center gap-3 ${isAdminAccount ? 'min-h-12' : ''}`}>
                              <div
                                className={`relative w-9 h-9 rounded-full font-bold text-xs flex items-center justify-center shrink-0 ${
                                  isAdminAccount
                                    ? 'bg-emerald-700 text-white border border-emerald-600'
                                    : user.primaryRole === 'SELLER'
                                      ? 'bg-amber-50 text-amber-800 border border-amber-200/60'
                                      : user.primaryRole === 'SUPPORT'
                                        ? 'bg-violet-100 text-violet-800 border border-violet-200'
                                        : 'bg-emerald-50 text-emerald-800 border border-emerald-200'
                                }`}
                              >
                                {isAdminAccount && (
                                  <svg
                                    aria-hidden="true"
                                    className="absolute -top-3.5 left-1/2 size-3.5 -translate-x-1/2 text-amber-500"
                                    viewBox="0 0 24 24"
                                    fill="currentColor"
                                    stroke="currentColor"
                                    strokeWidth="1.5"
                                    strokeLinecap="round"
                                    strokeLinejoin="round"
                                  >
                                    <path d="m3 6 5 4 4-7 4 7 5-4-3 12H6L3 6Z" />
                                    <path d="M7 21h10" />
                                  </svg>
                                )}
                                {user.fullName
                                  .split(' ')
                                  .filter(Boolean)
                                  .map((n) => n[0])
                                  .slice(-2)
                                  .join('')
                                  .toUpperCase()}
                              </div>
                              <div className="min-w-0">
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    openUserDetail(user);
                                  }}
                                  className="font-semibold text-slate-900 hover:text-emerald-700 transition-colors truncate flex items-center gap-1.5 text-left cursor-pointer"
                                >
                                  <span>{user.fullName}</span>
                                </button>
                                <div className="text-slate-500 text-[11px] truncate mt-0.5">
                                  {user.email}
                                </div>
                              </div>
                            </div>
                          </td>

                          {/* Col 2: Role */}
                          <td className="py-3.5 px-4">{getRoleBadge(user.primaryRole)}</td>

                          {/* Col 3: Reputation Score */}
                          <td className="py-3.5 px-4">
                            {isAdminAccount ? (
                              <div>
                                <span className="text-xs font-medium text-slate-700">
                                  Ban quản trị sàn
                                </span>
                                <div className="text-[11px] text-slate-400 mt-0.5">
                                  Tài khoản vận hành
                                </div>
                              </div>
                            ) : (
                              <div className="space-y-1">
                                <AdminUserReputationBar score={user.reputationScore} />
                                <div>{getTrustBadge(user.trustLevel, user.reputationScore)}</div>
                              </div>
                            )}
                          </td>

                          {/* Col 4: Contact & Address */}
                          <td className="py-3.5 px-4 text-slate-600 max-w-[250px]">
                            <div
                              className="truncate font-medium text-slate-700"
                              title={user.addressSummary}
                            >
                              {user.addressSummary}
                            </div>
                            <div className="text-[11px] text-slate-400 mt-0.5 truncate">
                              SĐT: {user.phone || 'Chưa cập nhật'}
                            </div>
                          </td>

                          {/* Col 5: Status */}
                          <td className="py-3.5 px-4">
                            {getStatusBadge(isAdminAccount ? 'ACTIVE' : user.status)}
                          </td>
                        </tr>
                      );
                    })
                  ) : (
                    <tr>
                      <td colSpan={5} className="py-12 text-center text-slate-400">
                        <div className="flex flex-col items-center justify-center gap-2">
                          <Icon name="users" size={28} />
                          <p className="font-semibold text-slate-600">
                            Chưa tìm thấy thành viên phù hợp
                          </p>
                          <p className="text-[11px] text-slate-400">
                            Thử thay đổi từ khóa tìm kiếm hoặc bộ lọc nhóm thành viên.
                          </p>
                        </div>
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>

            {/* Pagination Footer */}
            {totalItems > 0 && (
              <div className="px-5 py-3.5 border-t border-slate-100 flex flex-wrap items-center justify-between gap-3 text-xs text-slate-500">
                <span>
                  Hiển thị {(page - 1) * PAGE_SIZE + 1}–{Math.min(page * PAGE_SIZE, totalItems)} trong{' '}
                  {totalItems.toLocaleString('vi-VN')} thành viên
                </span>
                <Pagination page={page} totalPages={totalPages} onPageChange={setPage} disabled={loading} />
              </div>
            )}
          </div>
        </>
      )}

      {/* Reputation Modal inside User Detail */}
      {repModalOpen && userDetail && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-lg w-full shadow-2xl border border-gray-200 overflow-hidden">
            <div className="px-6 py-4 bg-[#061a12] text-white flex items-center justify-between">
              <h3 className="text-sm font-extrabold">
                Cập Nhật Điểm Uy Tín — {userDetail.fullName} ({userDetail.reputationScore}/100)
              </h3>
              <button
                type="button"
                onClick={() => setRepModalOpen(false)}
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
                      : 'bg-white text-slate-600 border-slate-200'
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
                      : 'bg-white text-slate-600 border-slate-200'
                  }`}
                >
                  Cộng / Khôi phục điểm
                </button>
              </div>

              {repForm.mode === 'PENALTY' && (
                <div>
                  <label className="block text-[11px] font-bold text-slate-600 mb-1">
                    Loại vi phạm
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
                    className="w-full p-2.5 border border-slate-200 rounded-xl focus:outline-none focus:border-emerald-500"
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
                <label className="block text-[11px] font-bold text-slate-600 mb-1">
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
                  className="w-full p-2.5 border border-slate-200 rounded-xl focus:outline-none focus:border-emerald-500"
                />
              </div>

              <div>
                <label className="block text-[11px] font-bold text-slate-600 mb-1">
                  Lý do xử lý (ghi vào Audit Log) *
                </label>
                <textarea
                  rows={3}
                  required
                  value={repForm.reason}
                  onChange={(e) => setRepForm({ ...repForm, reason: e.target.value })}
                  className="w-full p-2.5 border border-slate-200 rounded-xl focus:outline-none focus:border-emerald-500"
                  placeholder="Nhập căn cứ / mã đơn hàng / mã khiếu nại..."
                />
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setRepModalOpen(false)}
                  className="px-4 py-2 rounded-xl border border-slate-200 text-slate-600 font-semibold cursor-pointer"
                >
                  Hủy
                </button>
                <button
                  type="submit"
                  disabled={savingRep}
                  className={`px-4 py-2 rounded-xl text-white font-bold cursor-pointer disabled:opacity-50 ${
                    repForm.mode === 'PENALTY'
                      ? 'bg-rose-600 hover:bg-rose-700'
                      : 'bg-[#059669] hover:bg-[#047857]'
                  }`}
                >
                  {savingRep ? 'Đang lưu...' : 'Xác nhận cập nhật'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
