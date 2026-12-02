import { Pagination } from '../../components/ui/Pagination';
import { AdminUserStatusFilter } from '../../features/iam/components/AdminUserStatusFilter';
import { AdminUserReputationBar } from '../../features/iam/components/AdminUserReputationBar';
import { AdminRowAction } from '../../components/shared/AdminRowAction';
import { useAuth } from '../../context/AuthContext';
import { AdminSummaryCards } from '../../components/shared/AdminSummaryCards';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Icon } from '../../components/common/primitives';
import {
  adminService,
  subscribeAdminRealtime,
  type AdminTrustLevel,
  type AdminUserItemDto,
  type AdminUserRoleCode,
  type AdminUserStatus,
  type CreateAdminUserInput,
} from '../../services/admin.service';

const INITIAL_CREATE_FORM: CreateAdminUserInput = {
  username: '',
  fullName: '',
  email: '',
  phone: '',
  identityNumber: '',
  gender: 'MALE',
  dateOfBirth: '1998-01-01',
  password: '',
  roleCode: 'BUYER',
  address: {
    addressLine: '',
    ward: '',
    district: '',
    province: 'TP. Hồ Chí Minh',
  },
};

export function AdminUsersPage() {
  const { session } = useAuth();
  const permissions = session?.user.permissions;
  const canView = permissions?.includes('USER.VIEW');
  const canEdit = canView && ['USER.UPDATE', 'USER.CHANGE_PASSWORD', 'USER.REPUTATION.ADJUST', 'USER.DELETE'].some(permission => permissions?.includes(permission));
  const [searchInput, setSearchInput] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [roleFilter, setRoleFilter] = useState<string>('ALL');
  const [statusFilter, setStatusFilter] = useState<string>('ALL');
  const [page, setPage] = useState(1);
  const pageSize = 10;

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
  const [toast, setToast] = useState<string | null>(null);

  // Modals state
  const [createOpen, setCreateOpen] = useState(false);
  const [createStep, setCreateStep] = useState<1 | 2>(1);
  const [createForm, setCreateForm] = useState<CreateAdminUserInput>(INITIAL_CREATE_FORM);



  const [submitting, setSubmitting] = useState(false);
  const [modalError, setModalError] = useState<string | null>(null);

  // Debounce search only when searchInput actually differs from debouncedSearch
  useEffect(() => {
    const trimmed = searchInput.trim();
    if (trimmed === debouncedSearch) return;
    const timer = window.setTimeout(() => {
      setDebouncedSearch(trimmed);
      setPage(1);
    }, 300);
    return () => window.clearTimeout(timer);
  }, [searchInput, debouncedSearch]);

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    window.setTimeout(() => {
      setToast((prev) => (prev === msg ? null : prev));
    }, 4000);
  }, []);

  const lastFetchTimeRef = useRef(0);
  const lastLocalMutationAtRef = useRef(0);
  const inFlightQueryKeyRef = useRef<string | null>(null);

  const cleanEventTitle = (title: string | null | undefined): string => {
    if (!title) return 'Cập nhật điểm uy tín';
    return title
      .replace(/\s*\((?:Penalty|SRS Default|SRS[^)]*|USER\.[^)]*|REPUTATION\.[^)]*)\)/gi, '')
      .replace(/Áp dụng hình phạt trừ điểm/gi, 'Ghi nhận vi phạm mua bán')
      .replace(/Khởi tạo tài khoản mới/gi, 'Khởi tạo tài khoản thành viên')
      .trim();
  };

  const cleanReasonText = (text: string | null | undefined): string => {
    if (!text) return 'Cập nhật điểm uy tín thành viên.';
    return text
      .replace(/\s*\([^)]*(?:USER\.|REPUTATION\.|SRS|PAYMENT_TIMEOUT|points_delta|Penalty)[^)]*\)/gi, '')
      .replace(/\s*\(SRS[^)]*\)/gi, '')
      .trim();
  };

  const fetchUsers = useCallback(
    async (silent = false) => {
      const queryKey = `${debouncedSearch}|${roleFilter}|${statusFilter}|${page}|${pageSize}`;
      const now = Date.now();

      if (inFlightQueryKeyRef.current === queryKey) {
        return;
      }
      if (silent && now - lastFetchTimeRef.current < 1200) {
        return;
      }

      inFlightQueryKeyRef.current = queryKey;
      lastFetchTimeRef.current = now;
      if (!silent) setLoading(true);
      setError(null);
      try {
        const res = await adminService.getUsers({
          search: debouncedSearch || undefined,
          role: roleFilter,
          status: statusFilter,
          page,
          pageSize,
        });
        setUsers(res.items);
        setSummary(res.summary);
        setTotalItems(res.totalItems);
        setTotalPages(res.totalPages);
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Không thể tải danh sách thành viên.');
      } finally {
        if (inFlightQueryKeyRef.current === queryKey) {
          inFlightQueryKeyRef.current = null;
        }
        lastFetchTimeRef.current = Date.now();
        if (!silent) setLoading(false);
      }
    },
    [debouncedSearch, roleFilter, statusFilter, page, pageSize],
  );

  const fetchUsersRef = useRef(fetchUsers);
  fetchUsersRef.current = fetchUsers;

  useEffect(() => {
    void fetchUsers(false);
  }, [fetchUsers]);

  // Persistent WebSocket subscription
  useEffect(() => {
    return subscribeAdminRealtime(
      ['users', 'reputation'],
      () => {
        if (Date.now() - lastLocalMutationAtRef.current < 2500) {
          return;
        }
        void fetchUsersRef.current(true);
      },
    );
  }, []);

  const handleCreateSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setModalError(null);

    if (createStep === 1) {
      if (
        !createForm.username.trim() ||
        !createForm.fullName.trim() ||
        !createForm.email.trim() ||
        !createForm.phone.trim() ||
        !createForm.identityNumber.trim() ||
        !createForm.dateOfBirth
      ) {
        setModalError('Vui lòng điền đầy đủ thông tin cá nhân bắt buộc ở Bước 1.');
        return;
      }
      setCreateStep(2);
      return;
    }

    if (!createForm.password || createForm.password.length < 8) {
      setModalError('Mật khẩu cần tối thiểu 8 ký tự, bao gồm chữ hoa, chữ thường và chữ số.');
      return;
    }
    if (!createForm.address.addressLine.trim()) {
      setModalError('Vui lòng nhập địa chỉ liên hệ hoặc nhận hàng mặc định.');
      return;
    }

    setSubmitting(true);
    try {
      lastLocalMutationAtRef.current = Date.now();
      const created = await adminService.createUser(createForm);
      setCreateOpen(false);
      setCreateStep(1);
      setCreateForm(INITIAL_CREATE_FORM);
      showToast(
        `Đã thêm thành viên ${created.fullName} (@${created.username}) với ${created.reputationScore} điểm uy tín.`,
      );
      lastFetchTimeRef.current = 0;
      await fetchUsers(true);
    } catch (err) {
      setModalError(err instanceof Error ? err.message : 'Không thể tạo tài khoản mới.');
    } finally {
      setSubmitting(false);
    }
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
      return (
        <span className="text-[11px] font-medium text-emerald-700">
          Uy tín tốt
        </span>
      );
    }
    if (trust === 'NORMAL' || score >= 50) {
      return (
        <span className="text-[11px] font-medium text-slate-600">
          Đạt chuẩn mua bán
        </span>
      );
    }
    if (trust === 'LOW' || score >= 40) {
      return (
        <span className="text-[11px] font-medium text-amber-700">
          Hạn chế mở bán
        </span>
      );
    }
    return (
      <span className="text-[11px] font-medium text-rose-600">
        Tạm ngưng giao dịch
      </span>
    );
  };

  return (
    <div className="space-y-6">
      {toast && (
        <div className="fixed bottom-5 right-5 z-50 bg-slate-900 text-white px-4 py-3 rounded-2xl shadow-xl border border-slate-700 flex items-center gap-3 text-xs font-medium">
          <span className="w-2 h-2 rounded-full bg-emerald-400" />
          <span>{toast}</span>
          <button
            type="button"
            onClick={() => setToast(null)}
            className="text-slate-400 hover:text-white ml-2 cursor-pointer"
          >
            ✕
          </button>
        </div>
      )}

      {/* 1. PAGE HEADER */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2 text-xs text-slate-400 mb-1">
            <span>Người dùng</span>
            <span>/</span>
            <span className="text-slate-700 font-medium">Quản lý người dùng</span>
          </div>
          <h1 className="text-2xl font-bold text-slate-900 tracking-tight">
            Quản lý Thành viên &amp; Độ tin cậy
          </h1>
          <p className="text-xs text-slate-500 mt-1">
            Theo dõi hồ sơ khách mua hàng, đối tác gian hàng và lịch sử uy tín giao dịch trên sàn.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => {
              setModalError(null);
              setCreateStep(1);
              setCreateForm(INITIAL_CREATE_FORM);
              setCreateOpen(true);
            }}
            className="inline-flex items-center gap-1.5 px-4 py-2 bg-[#059669] hover:bg-[#047857] text-white rounded-xl text-xs font-semibold transition-colors shadow-2xs cursor-pointer"
          >
            <Icon name="plus" size={14} />
            <span>Thêm thành viên</span>
          </button>
        </div>
      </div>

      {/* Summary cards display statistics; filtering is handled by the toolbar. */}
      <AdminSummaryCards label="Thống kê người dùng" items={[
          {key:'buyer',label:'Người mua',value:summary.buyerCount,
            detail:'Tài khoản mua sắm và tham gia đấu giá'},
          {key:'seller',label:'Người bán',value:summary.sellerCount,
            detail:'Gian hàng đăng bán và mở phiên đấu giá'},
          {key:'support',label:'CSKH',value:summary.supportCount,
            detail:'Tài khoản chăm sóc và hỗ trợ khách hàng'},
          {key:'admin',label:'Quản trị viên',value:summary.adminCount,
            detail:'Tài khoản quản trị và vận hành hệ thống'},
        ]}/>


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

          <AdminUserStatusFilter value={statusFilter} onChange={value => { setStatusFilter(value); setPage(1); }} />
        </div>

        <div className="flex flex-col gap-2 px-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="min-w-0 flex-1">
          <div role="group" aria-label="Lọc theo vai trò" className="flex min-h-12 flex-wrap items-stretch gap-1 sm:gap-3">
            {[
              {value:'ALL',label:'Tất cả'},
              {value:'BUYER',label:'Người mua'},
              {value:'SELLER',label:'Người bán'},
              {value:'SUPPORT',label:'CSKH'},
              {value:'ADMIN',label:'Quản trị viên'},
            ].map(role=><button key={role.value} type="button" aria-pressed={roleFilter===role.value}
              onClick={()=>{setRoleFilter(role.value);setPage(1);}}
              className={`min-h-12 whitespace-nowrap border-b-2 px-3 py-3 text-xs font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-[-3px] focus-visible:outline-emerald-600 ${roleFilter===role.value?'border-emerald-600 bg-emerald-50/40 font-semibold text-emerald-700':'border-transparent text-slate-500 hover:bg-slate-50 hover:text-slate-800'}`}>
              {role.label}
            </button>)}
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
              onClick={() => {
                lastFetchTimeRef.current = 0;
                void fetchUsers(false);
              }}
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
                <th className="py-3.5 px-3">Người dùng</th>
                <th className="py-3.5 px-3">Vai trò</th>
                <th className="py-3.5 px-3">Uy tín</th>
                <th className="py-3.5 px-3">Liên hệ &amp; địa chỉ</th>
                <th className="py-3.5 px-3 whitespace-nowrap">Trạng thái</th>
                <th className="py-3.5 px-3 text-left">Thao tác</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-xs">
              {loading ? (
                <tr>
                  <td colSpan={6} className="py-12 text-center text-slate-400 font-medium">
                    Đang tải danh sách thành viên...
                  </td>
                </tr>
              ) : users.length > 0 ? (
                users.map((user) => {
                  const isAdminAccount = user.primaryRole === 'ADMIN';
                  const profilePath = `/admin/users?id=${encodeURIComponent(user.userId)}`;

                  return (
                    <tr
                      key={user.userId}
                      className="transition-colors hover:bg-slate-50/70"
                    >
                      {/* Col 1: Member Info */}
                      <td className="py-3.5 px-4 max-w-[230px]">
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
                            {isAdminAccount && <svg aria-hidden="true" className="absolute -top-3.5 left-1/2 size-3.5 -translate-x-1/2 text-amber-500" viewBox="0 0 24 24" fill="currentColor" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"><path d="m3 6 5 4 4-7 4 7 5-4-3 12H6L3 6Z" /><path d="M7 21h10" /></svg>}
                            {user.fullName
                              .split(' ')
                              .filter(Boolean)
                              .map((n) => n[0])
                              .slice(-2)
                              .join('')
                              .toUpperCase()}
                          </div>
                          <div className="min-w-0">
                            <p className="truncate font-semibold text-slate-900">{user.fullName}</p>
                            <div className="text-slate-500 text-[11px] truncate mt-0.5">
                              {user.email}
                            </div>
                          </div>
                        </div>
                      </td>

                      {/* Col 2: Role */}
                      <td className="py-3.5 px-4">
                        {getRoleBadge(user.primaryRole)}
                      </td>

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
                      <td className="py-3.5 px-3 text-slate-600 max-w-[190px]">
                        <div className="truncate font-medium text-slate-700" title={user.addressSummary}>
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
                      <td className="py-3.5 px-5 text-left align-middle">
                        <div className="flex items-center gap-2">
                          {canView && <AdminRowAction action="view" label={`Xem hồ sơ ${user.fullName}`} to={profilePath + '&view=1'} />}
                          {canEdit && <AdminRowAction action="edit" label={`Sửa hồ sơ ${user.fullName}`} to={profilePath} />}
                        </div>
                      </td>
                    </tr>
                  );
                })
              ) : (
                <tr>
                  <td colSpan={6} className="py-12 text-center text-slate-400">
                    <div className="flex flex-col items-center justify-center gap-2">
                      <Icon name="users" size={28} />
                      <p className="font-semibold text-slate-600">Chưa tìm thấy thành viên phù hợp</p>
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
        <div className="px-5 py-3.5 bg-slate-50/40 border-t border-slate-200/70 flex flex-col sm:flex-row items-center justify-between gap-3 text-xs text-slate-500 rounded-b-2xl">
          <div>
            Hiển thị <span className="font-semibold text-slate-800">{users.length}</span> trên tổng số{' '}
            <span className="font-semibold text-slate-800">{totalItems}</span> thành viên
          </div>
          <Pagination page={page} totalPages={totalPages} onPageChange={setPage} />
        </div>
      </div>

      {/* ===================================================================== */}
      {/* MODAL 1: CREATE NEW MEMBER (CLEAN E-COMMERCE LIGHT HEADER)            */}
      {/* ===================================================================== */}
      {createOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/40 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-2xl w-full shadow-2xl border border-slate-200/80 overflow-hidden">
            {/* Clean Light Header */}
            <div className="px-6 py-4 bg-white border-b border-slate-100 flex items-center justify-between">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-emerald-50 text-emerald-600 flex items-center justify-center shrink-0">
                  <Icon name="user" size={18} />
                </div>
                <div>
                  <h2 className="text-base font-bold text-slate-900">
                    Thêm Thành Viên Mới
                  </h2>
                  <p className="text-xs text-slate-500 mt-0.5">
                    {createStep === 1
                      ? 'Bước 1/2: Thông tin cá nhân & liên hệ'
                      : 'Bước 2/2: Phân loại tài khoản & địa chỉ nhận hàng'}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setCreateOpen(false)}
                className="w-8 h-8 rounded-full hover:bg-slate-100 text-slate-400 hover:text-slate-700 flex items-center justify-center transition-colors cursor-pointer"
              >
                ✕
              </button>
            </div>

            <form onSubmit={(e) => void handleCreateSubmit(e)} className="p-6 space-y-4 text-xs">
              {/* Step Indicator */}
              <div className="flex items-center gap-3 pb-3 border-b border-slate-100">
                <div
                  className={`flex items-center gap-2 font-semibold ${
                    createStep === 1 ? 'text-emerald-700' : 'text-slate-400'
                  }`}
                >
                  <span
                    className={`w-6 h-6 rounded-full grid place-items-center font-bold ${
                      createStep === 1
                        ? 'bg-emerald-600 text-white'
                        : 'bg-emerald-50 text-emerald-700'
                    }`}
                  >
                    1
                  </span>
                  <span>Thông tin cá nhân</span>
                </div>
                <span className="text-slate-300">→</span>
                <div
                  className={`flex items-center gap-2 font-semibold ${
                    createStep === 2 ? 'text-emerald-700' : 'text-slate-400'
                  }`}
                >
                  <span
                    className={`w-6 h-6 rounded-full grid place-items-center font-bold ${
                      createStep === 2
                        ? 'bg-emerald-600 text-white'
                        : 'bg-slate-100 text-slate-500'
                    }`}
                  >
                    2
                  </span>
                  <span>Vai trò &amp; Địa chỉ giao nhận</span>
                </div>
              </div>

              {modalError && (
                <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 font-medium">
                  {modalError}
                </div>
              )}

              {createStep === 1 ? (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block font-medium text-slate-700 mb-1.5">
                      Tên đăng nhập <span className="text-rose-500">*</span>
                    </label>
                    <input
                      type="text"
                      required
                      value={createForm.username}
                      onChange={(e) => setCreateForm({ ...createForm, username: e.target.value })}
                      placeholder="Ví dụ: nguyenvanan"
                      className="w-full px-3.5 py-2.5 bg-slate-50/60 focus:bg-white border border-slate-200 rounded-xl focus:border-emerald-600 focus:outline-none transition-colors"
                    />
                  </div>
                  <div>
                    <label className="block font-medium text-slate-700 mb-1.5">
                      Họ và tên <span className="text-rose-500">*</span>
                    </label>
                    <input
                      type="text"
                      required
                      value={createForm.fullName}
                      onChange={(e) => setCreateForm({ ...createForm, fullName: e.target.value })}
                      placeholder="Ví dụ: Nguyễn Văn An"
                      className="w-full px-3.5 py-2.5 bg-slate-50/60 focus:bg-white border border-slate-200 rounded-xl focus:border-emerald-600 focus:outline-none transition-colors"
                    />
                  </div>
                  <div>
                    <label className="block font-medium text-slate-700 mb-1.5">
                      Địa chỉ Email <span className="text-rose-500">*</span>
                    </label>
                    <input
                      type="email"
                      required
                      value={createForm.email}
                      onChange={(e) => setCreateForm({ ...createForm, email: e.target.value })}
                      placeholder="Ví dụ: an.nguyen@gmail.com"
                      className="w-full px-3.5 py-2.5 bg-slate-50/60 focus:bg-white border border-slate-200 rounded-xl focus:border-emerald-600 focus:outline-none transition-colors"
                    />
                  </div>
                  <div>
                    <label className="block font-medium text-slate-700 mb-1.5">
                      Số điện thoại <span className="text-rose-500">*</span>
                    </label>
                    <input
                      type="text"
                      required
                      value={createForm.phone}
                      onChange={(e) => setCreateForm({ ...createForm, phone: e.target.value })}
                      placeholder="Ví dụ: 0901234567"
                      className="w-full px-3.5 py-2.5 bg-slate-50/60 focus:bg-white border border-slate-200 rounded-xl focus:border-emerald-600 focus:outline-none transition-colors"
                    />
                  </div>
                  <div>
                    <label className="block font-medium text-slate-700 mb-1.5">
                      Số CCCD / Định danh <span className="text-rose-500">*</span>
                    </label>
                    <input
                      type="text"
                      required
                      value={createForm.identityNumber}
                      onChange={(e) =>
                        setCreateForm({ ...createForm, identityNumber: e.target.value })
                      }
                      placeholder="Nhập 9 hoặc 12 chữ số"
                      className="w-full px-3.5 py-2.5 bg-slate-50/60 focus:bg-white border border-slate-200 rounded-xl focus:border-emerald-600 focus:outline-none transition-colors"
                    />
                  </div>
                  <div className="grid grid-cols-2 gap-2.5">
                    <div>
                      <label className="block font-medium text-slate-700 mb-1.5">Giới tính</label>
                      <select
                        value={createForm.gender}
                        onChange={(e) =>
                          setCreateForm({
                            ...createForm,
                            gender: e.target.value as 'MALE' | 'FEMALE' | 'OTHER',
                          })
                        }
                        className="w-full px-3 py-2.5 bg-slate-50/60 focus:bg-white border border-slate-200 rounded-xl focus:border-emerald-600 focus:outline-none transition-colors"
                      >
                        <option value="MALE">Nam</option>
                        <option value="FEMALE">Nữ</option>
                        <option value="OTHER">Khác</option>
                      </select>
                    </div>
                    <div>
                      <label className="block font-medium text-slate-700 mb-1.5">Ngày sinh</label>
                      <input
                        type="date"
                        required
                        value={createForm.dateOfBirth}
                        onChange={(e) =>
                          setCreateForm({ ...createForm, dateOfBirth: e.target.value })
                        }
                        className="w-full px-3 py-2.5 bg-slate-50/60 focus:bg-white border border-slate-200 rounded-xl focus:border-emerald-600 focus:outline-none transition-colors"
                      />
                    </div>
                  </div>
                </div>
              ) : (
                <div className="space-y-4">
                  {/* Friendly Welcome Score Info */}
                  <div className="p-4 rounded-2xl bg-emerald-50/60 border border-emerald-200/80 flex items-center justify-between gap-4">
                    <div>
                      <div className="font-semibold text-emerald-950">
                        Điểm uy tín khởi tạo: 85 / 100 điểm (Uy tín tốt)
                      </div>
                      <div className="text-[11px] text-emerald-700 mt-0.5">
                        Tài khoản mới đủ điều kiện mua hàng, đặt giá đấu giá và đăng bán sản phẩm ngay sau khi tạo.
                      </div>
                    </div>
                    <span className="px-3 py-1 rounded-full bg-emerald-600 text-white font-bold text-xs shrink-0">
                      85 điểm
                    </span>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <label className="block font-medium text-slate-700 mb-1.5">
                        Nhóm thành viên <span className="text-rose-500">*</span>
                      </label>
                      <select
                        value={createForm.roleCode}
                        onChange={(e) =>
                          setCreateForm({
                            ...createForm,
                            roleCode: e.target.value as AdminUserRoleCode,
                          })
                        }
                        className="w-full px-3.5 py-2.5 bg-slate-50/60 focus:bg-white border border-slate-200 rounded-xl focus:border-emerald-600 focus:outline-none font-medium transition-colors"
                      >
                        <option value="BUYER">Khách mua hàng</option>
                        <option value="SELLER">Đối tác bán hàng</option>
                        <option value="SUPPORT">Nhân viên CSKH / Hỗ trợ</option>
                        <option value="ADMIN">Quản trị viên</option>
                      </select>
                    </div>
                    <div>
                      <label className="block font-medium text-slate-700 mb-1.5">
                        Mật khẩu đăng nhập <span className="text-rose-500">*</span>
                      </label>
                      <input
                        type="password"
                        required
                        value={createForm.password}
                        onChange={(e) => setCreateForm({ ...createForm, password: e.target.value })}
                        placeholder="Từ 8 ký tự (chữ hoa, chữ thường và số)"
                        className="w-full px-3.5 py-2.5 bg-slate-50/60 focus:bg-white border border-slate-200 rounded-xl focus:border-emerald-600 focus:outline-none transition-colors"
                      />
                    </div>
                    <div className="sm:col-span-2">
                      <label className="block font-medium text-slate-700 mb-1.5">
                        Địa chỉ nhận hàng (Số nhà, tên đường) <span className="text-rose-500">*</span>
                      </label>
                      <input
                        type="text"
                        required
                        value={createForm.address.addressLine}
                        onChange={(e) =>
                          setCreateForm({
                            ...createForm,
                            address: { ...createForm.address, addressLine: e.target.value },
                          })
                        }
                        placeholder="Ví dụ: 123 Nguyễn Huệ"
                        className="w-full px-3.5 py-2.5 bg-slate-50/60 focus:bg-white border border-slate-200 rounded-xl focus:border-emerald-600 focus:outline-none transition-colors"
                      />
                    </div>
                    <div>
                      <label className="block font-medium text-slate-700 mb-1.5">Phường / Xã</label>
                      <input
                        type="text"
                        value={createForm.address.ward}
                        onChange={(e) =>
                          setCreateForm({
                            ...createForm,
                            address: { ...createForm.address, ward: e.target.value },
                          })
                        }
                        placeholder="Ví dụ: Phường Bến Nghé"
                        className="w-full px-3.5 py-2.5 bg-slate-50/60 focus:bg-white border border-slate-200 rounded-xl focus:border-emerald-600 focus:outline-none transition-colors"
                      />
                    </div>
                    <div className="grid grid-cols-2 gap-2.5">
                      <div>
                        <label className="block font-medium text-slate-700 mb-1.5">Quận / Huyện</label>
                        <input
                          type="text"
                          value={createForm.address.district}
                          onChange={(e) =>
                            setCreateForm({
                              ...createForm,
                              address: { ...createForm.address, district: e.target.value },
                            })
                          }
                          placeholder="Ví dụ: Quận 1"
                          className="w-full px-3.5 py-2.5 bg-slate-50/60 focus:bg-white border border-slate-200 rounded-xl focus:border-emerald-600 focus:outline-none transition-colors"
                        />
                      </div>
                      <div>
                        <label className="block font-medium text-slate-700 mb-1.5">Tỉnh / Thành phố</label>
                        <input
                          type="text"
                          value={createForm.address.province}
                          onChange={(e) =>
                            setCreateForm({
                              ...createForm,
                              address: { ...createForm.address, province: e.target.value },
                            })
                          }
                          placeholder="Ví dụ: TP. Hồ Chí Minh"
                          className="w-full px-3.5 py-2.5 bg-slate-50/60 focus:bg-white border border-slate-200 rounded-xl focus:border-emerald-600 focus:outline-none transition-colors"
                        />
                      </div>
                    </div>
                  </div>
                </div>
              )}

              <div className="flex items-center justify-between pt-4 border-t border-slate-100">
                {createStep === 2 ? (
                  <button
                    type="button"
                    onClick={() => setCreateStep(1)}
                    className="px-4 py-2 rounded-xl border border-slate-200 text-slate-700 font-medium hover:bg-slate-50 cursor-pointer"
                  >
                    ← Quay lại
                  </button>
                ) : (
                  <div />
                )}
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setCreateOpen(false)}
                    className="px-4 py-2 rounded-xl border border-slate-200 text-slate-600 font-medium hover:bg-slate-50 cursor-pointer"
                  >
                    Đóng
                  </button>
                  <button
                    type="submit"
                    disabled={submitting}
                    className="px-5 py-2 rounded-xl bg-[#059669] hover:bg-[#047857] text-white font-semibold disabled:opacity-50 cursor-pointer"
                  >
                    {submitting
                      ? 'Đang lưu...'
                      : createStep === 1
                        ? 'Tiếp theo →'
                        : 'Tạo tài khoản'}
                  </button>
                </div>
              </div>
            </form>
          </div>
        </div>
      )}

    </div>
  );
}
