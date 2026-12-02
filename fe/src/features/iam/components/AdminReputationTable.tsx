import { AdminRowAction } from '../../../components/shared/AdminRowAction';
import type { AdminUserItemDto } from '../../../services/admin.service';
import { AdminUserReputationBar } from './AdminUserReputationBar';
import { isReputationAdjustable } from './AdminUserReputationForm';
import { ReputationRoleBadge,ReputationUserIdentity } from './AdminReputationPresentation';

interface AdminReputationTableProps {
  filtered: AdminUserItemDto[];
  loading: boolean;
  canAdjust: boolean;
}

export function AdminReputationTable({ filtered, loading, canAdjust }: AdminReputationTableProps) {
  return (
      <div className="overflow-hidden rounded-2xl border border-slate-200/80 bg-white shadow-sm">
        <div className="flex items-center justify-between border-b border-slate-100 px-5 py-4"><h2 className="text-sm font-semibold text-slate-800">Danh sách uy tín người dùng</h2><span className="text-xs text-slate-400">{filtered.length} kết quả</span></div>
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-100 bg-slate-50/70 text-[11px] font-semibold text-slate-500">
                <th className="py-3.5 px-5">Người dùng</th>
                <th className="py-3.5 px-4">Vai trò</th>
                <th className="py-3.5 px-4">Điểm uy tín</th>
                <th className="py-3.5 px-4">Cấp độ</th>
                <th className="py-3.5 px-4">Quyền hạn hệ thống</th>
                <th className="py-3.5 px-5 text-left">Thao tác</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100 text-xs">
              {loading ? (
                <tr>
                  <td colSpan={6} className="py-10 text-center text-gray-400">
                    Đang tải danh sách uy tín…
                  </td>
                </tr>
              ) : filtered.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-10 text-center text-gray-400 font-semibold">
                    No Data
                  </td>
                </tr>
              ) : (
                filtered.map((u) => (
                  <tr key={u.userId} className="hover:bg-emerald-50/30 transition-colors">
                    <td className="py-3.5 px-5">
                      <ReputationUserIdentity user={u}/>
                    </td>
                    <td className="py-3.5 px-4">
                      <ReputationRoleBadge role={u.primaryRole}/>
                    </td>
                    <td className="py-3.5 px-4">
                      <AdminUserReputationBar score={u.reputationScore} />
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
                        {{HIGH:'Uy tín tốt',NORMAL:'Đạt chuẩn mua bán',LOW:'Hạn chế mở bán',RESTRICTED:'Tạm ngưng giao dịch',BLOCKED:'Tạm ngưng giao dịch'}[u.trustLevel]??u.trustLevel}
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
                          Đấu giá: {u.canBid ? 'Cho phép' : 'Bị khóa'}
                        </span>
                      </div>
                    </td>
                    <td className="py-3.5 px-5 text-left align-middle">
                      {canAdjust && isReputationAdjustable(u) && (
                        <AdminRowAction
                          action="edit"
                          to={`/admin/reputation/adjust?id=${encodeURIComponent(u.userId)}`}
                          label={`Điều chỉnh điểm của ${u.fullName}`}
                        />
                      )}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>


  );
}
