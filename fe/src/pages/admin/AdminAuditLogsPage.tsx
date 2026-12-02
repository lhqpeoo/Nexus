import { Pagination } from '../../components/ui/Pagination';
import { AdminAuditLogDetailPage, getAuditActionLabel, outcomeMeta, roleBadgeStyles, sensitivityMeta } from './AdminAuditLogDetailPage';
import { AdminRowAction } from '../../components/shared/AdminRowAction';
import { AdminSummaryCards } from '../../components/shared/AdminSummaryCards';
import { AdminWorkspaceHeader } from '../../components/shared/AdminWorkspaceHeader';
import { useState, useEffect, useCallback } from 'react';
import { Icon } from '../../components/common/primitives';
import {
  adminService, subscribeAdminRealtime,
  type AuditLogItem,
  type AuditLogSummary,
  type AuditModule,
  type AuditSensitivity,
  type AuditOutcome,
} from '../../services/admin.service';

const moduleTabs: { key: 'ALL' | AuditModule; label: string; desc: string }[] = [
  { key: 'ALL', label: 'Tất cả phân hệ', desc: 'Toàn sàn' },
  { key: 'IAM', label: 'IAM & Phân quyền', desc: 'User / Role / Session' },
  { key: 'COMMERCE', label: 'Đơn hàng & Thanh toán', desc: 'Order / Refund / 3PL' },
  { key: 'AUCTION', label: 'Đấu giá', desc: 'Auction / Settlement' },
  { key: 'REPUTATION', label: 'Uy tín & Chế tài', desc: 'Rating / Penalty' },
  { key: 'SYSTEM', label: 'Cấu hình Hệ thống', desc: 'System Config' },
];

const PAGE_SIZE = 10;

export function AdminAuditLogsPage({ detailId }: { detailId?: string }) {
  const showingDetail = detailId !== undefined;
  const [activeModule, setActiveModule] = useState<'ALL' | AuditModule>('ALL');
  const [searchQuery, setSearchQuery] = useState('');
  const [sensitivityFilter, setSensitivityFilter] = useState<'ALL' | AuditSensitivity>('ALL');
  const [outcomeFilter, setOutcomeFilter] = useState<'ALL' | AuditOutcome>('ALL');
  const [timeRange, setTimeRange] = useState('30days');
  const [page, setPage] = useState(1);

  const [items, setItems] = useState<AuditLogItem[]>([]);
  const [summary, setSummary] = useState<AuditLogSummary | null>(null);
  const [lastLoadedAt, setLastLoadedAt] = useState<Date | null>(null);
  const [totalFiltered, setTotalFiltered] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [toastMsg, setToastMsg] = useState('');

  const showToast = (msg: string) => {
    setToastMsg(msg);
    window.setTimeout(() => setToastMsg(''), 3200);
  };

  const fetchAuditLogs = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const response = await adminService.getAuditLogs({
        search: searchQuery,
        module: activeModule,
        sensitivity: sensitivityFilter,
        outcome: outcomeFilter,
        timeRange,
        page,
        pageSize: PAGE_SIZE,
      });
      setItems(response.items);
      setSummary(response.summary);
      setTotalFiltered(response.totalFiltered);
      setLastLoadedAt(new Date());
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Không thể tải dữ liệu Audit Logs từ máy chủ. Vui lòng kiểm tra kết nối.'
      );
    } finally {
      setLoading(false);
    }
  }, [searchQuery, activeModule, sensitivityFilter, outcomeFilter, timeRange, page]);

  useEffect(() => {
    if (showingDetail) return;
    void fetchAuditLogs();
    return subscribeAdminRealtime(['audit_logs'], () => {
      void fetchAuditLogs();
    });
  }, [fetchAuditLogs, showingDetail]);

  const handleResetFilters = () => {
    const isAlreadyDefault =
      activeModule === 'ALL' &&
      searchQuery === '' &&
      sensitivityFilter === 'ALL' &&
      outcomeFilter === 'ALL' &&
      timeRange === '30days' &&
      page === 1;

    setActiveModule('ALL');
    setSearchQuery('');
    setSensitivityFilter('ALL');
    setOutcomeFilter('ALL');
    setTimeRange('30days');
    setPage(1);

    if (isAlreadyDefault) {
      void fetchAuditLogs();
    }
    showToast('Đã đặt lại toàn bộ bộ lọc về mặc định.');
  };

  const handleExportCsv = () => {
    if (items.length === 0) {
      showToast('Không có bản ghi nào để xuất báo cáo.');
      return;
    }
    const headers = [
      'Audit ID',
      'Timestamp (UTC)',
      'Actor Name',
      'Actor Role',
      'SRS Action Code',
      'Module',
      'Entity Type',
      'Entity ID',
      'Sensitivity',
      'Outcome',
      'IP Address',
      'Trace ID',
      'SHA-256 Checksum',
      'Summary',
    ];
    const rows = items.map(r =>
      [
        r.id,
        r.timestampUtc,
        `"${r.actorName} (${r.actorUsername})"`,
        r.actorRole,
        r.action,
        r.module,
        r.entityType,
        r.entityId,
        r.sensitivity,
        r.outcome,
        r.ipAddress,
        r.traceId,
        r.checksumSha256,
        `"${r.summary.replace(/"/g, '""')}"`,
      ].join(',')
    );
    const csvContent = `\uFEFF${[headers.join(','), ...rows].join('\n')}`;
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `nexus-audit-logs-${new Date().toISOString().slice(0, 10)}.csv`;
    link.click();
    URL.revokeObjectURL(url);
    showToast(`Đã xuất ${items.length} bản ghi Audit Logs (chuẩn SRS §5.8).`);
  };

  if (showingDetail) {
    return <AdminAuditLogDetailPage key={detailId} auditId={detailId} listedLog={items.find(item => item.id === detailId)} />;
  }

  const totalPages = Math.max(1, Math.ceil(totalFiltered / PAGE_SIZE));
  const offset = (page - 1) * PAGE_SIZE;
  const visibleRange = items.length ? `${offset + 1}–${offset + items.length}` : '0';

  return (
    <div className="space-y-6 pb-16">
      {/* TOAST NOTIFICATION */}
      {toastMsg && (
        <div
          role="status"
          className="fixed bottom-6 right-6 z-50 flex items-center gap-3 px-4 py-3 rounded-xl bg-slate-900 text-white text-xs font-semibold shadow-xl border border-emerald-500/40"
        >
          <span className="w-2 h-2 rounded-full bg-emerald-400 animate-ping" />
          <span>{toastMsg}</span>
          <button
            type="button"
            onClick={() => setToastMsg('')}
            className="text-slate-400 hover:text-white font-bold ml-2 cursor-pointer"
          >
            ✕
          </button>
        </div>
      )}

      {/* 1. PAGE HEADER & BREADCRUMB */}
      <AdminWorkspaceHeader section="Giám sát" title="Audit Logs" description="Tra cứu thao tác quản trị, người thực hiện và lịch sử thay đổi trong hệ thống." />

      <AdminSummaryCards items={[
        { key: 'total', label: 'Tổng kết quả', value: summary?.totalRecords ?? '—', detail: 'Theo bộ lọc đang chọn' },
        { key: 'attention', label: 'Thao tác quan trọng', value: summary?.sensitiveCount ?? '—', detail: 'Thay đổi mật khẩu, uy tín' },
        { key: 'high', label: 'Thao tác can thiệp', value: summary?.criticalAlertsCount ?? '—', detail: 'Xóa, dừng đấu giá, áp dụng phạt' },
        {
          key: 'updated',
          label: 'Lần cập nhật dữ liệu cuối cùng',
          value: lastLoadedAt?.toLocaleTimeString('vi-VN') ?? '—',
          detail: lastLoadedAt?.toLocaleDateString('vi-VN'),
        },
      ]} />

      {/* 4. MODULE TABS & FILTER BAR */}
      <div className="bg-white border border-slate-200/80 rounded-2xl shadow-sm overflow-hidden">
        {/* Domain Module Tabs */}
        <div className="flex flex-wrap items-center gap-1 border-b border-slate-100 px-4">
          {moduleTabs.map(tab => {
            const active = activeModule === tab.key;
            return (
              <button
                key={tab.key}
                type="button"
                onClick={() => {
                  setActiveModule(tab.key);
                  setPage(1);
                }}
                className={`flex min-h-12 cursor-pointer items-center gap-2 whitespace-nowrap border-b-2 px-3 py-3 text-xs font-medium transition-colors ${
                  active
                    ? 'border-emerald-600 bg-emerald-50/40 font-semibold text-emerald-700'
                    : 'border-transparent text-slate-500 hover:bg-slate-50 hover:text-slate-800'
                }`}
              >
                <span>{tab.label}</span>
              </button>
            );
          })}
        </div>

        {/* Filter Controls */}
        <div className="border-b border-slate-100">
          <div className="relative border-b border-slate-100">
            <div className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none">
              <Icon name="search" size={15} />
            </div>
            <input
              type="text"
              value={searchQuery}
              onChange={e => {
                setSearchQuery(e.target.value);
                setPage(1);
              }}
              placeholder="Tìm mã kiểm toán, người thực hiện, hành động, đối tượng, IP hoặc Trace ID…"
              className="min-h-14 w-full bg-slate-50/40 py-4 pl-10 pr-4 text-xs text-slate-800 placeholder-slate-400 focus:bg-emerald-50/40 focus:outline-none focus:shadow-[inset_0_-2px_0_0_#059669]"
            />
          </div>

          <div className="grid gap-3 p-4 sm:grid-cols-2 xl:grid-cols-[repeat(3,minmax(160px,1fr))_auto]">
            <select
              aria-label="Mức độ thao tác"
              value={sensitivityFilter}
              onChange={e => {
                setSensitivityFilter(e.target.value as 'ALL' | AuditSensitivity);
                setPage(1);
              }}
              className="min-h-10 max-w-full rounded-xl border border-slate-200 bg-slate-50/50 px-3 py-2 text-xs text-slate-600 outline-none focus:border-emerald-500 focus:bg-white"
            >
              <option value="ALL">Tất cả mức độ</option>
              <option value="CRITICAL">Mức cao</option>
              <option value="SENSITIVE">Cần chú ý</option>
              <option value="NORMAL">Tiêu chuẩn</option>
            </select>

            <select
              aria-label="Kết quả kiểm toán"
              value={outcomeFilter}
              onChange={e => {
                setOutcomeFilter(e.target.value as 'ALL' | AuditOutcome);
                setPage(1);
              }}
              className="min-h-10 max-w-full rounded-xl border border-slate-200 bg-slate-50/50 px-3 py-2 text-xs text-slate-600 outline-none focus:border-emerald-500 focus:bg-white"
            >
              <option value="ALL">Mọi trạng thái ghi nhận</option>
              <option value="SUCCESS">Đã ghi nhận</option>
              <option value="FLAGGED">Cảnh báo bảo mật</option>
              <option value="DENIED">Từ chối thực thi</option>
            </select>

            <select
              aria-label="Khoảng thời gian"
              value={timeRange}
              onChange={e => {
                setTimeRange(e.target.value);
                setPage(1);
              }}
              className="min-h-10 max-w-full rounded-xl border border-slate-200 bg-slate-50/50 px-3 py-2 text-xs text-slate-600 outline-none focus:border-emerald-500 focus:bg-white"
            >
              <option value="today">Hôm nay (UTC)</option>
              <option value="7days">7 ngày gần nhất</option>
              <option value="30days">30 ngày gần nhất</option>
              <option value="90days">90 ngày (Chuẩn lưu trữ SRS)</option>
            </select>

            <button
              type="button"
              onClick={handleResetFilters}
              className="px-3 py-2 text-xs font-bold text-emerald-700 hover:bg-emerald-50 rounded-xl transition-colors cursor-pointer"
            >
              Xóa bộ lọc
            </button>
          </div>
        </div>

        {/* 5. AUDIT LOGS TABLE */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 px-5 py-4">
          <h2 className="text-sm font-semibold text-slate-800">Danh sách nhật ký kiểm toán</h2>
          <button
            type="button"
            onClick={handleExportCsv}
            disabled={loading || Boolean(error) || items.length === 0}
            className="inline-flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs font-semibold text-emerald-800 transition-colors hover:bg-emerald-100 disabled:cursor-not-allowed disabled:opacity-50"
          >
            <Icon name="external" size={14} />
            Xuất trang này (CSV)
          </button>
        </div>
        {loading ? (
          <div role="status" className="py-20 flex flex-col items-center justify-center gap-3 text-slate-500">
            <div className="w-8 h-8 rounded-full border-2 border-emerald-600 border-t-transparent animate-spin" />
            <p className="text-xs font-semibold">Đang tải sổ cái kiểm toán Audit Logs...</p>
          </div>
        ) : error ? (
          <div role="alert" className="py-16 px-6 flex flex-col items-center justify-center gap-3 text-center">
            <div className="w-12 h-12 rounded-full bg-rose-50 text-rose-600 flex items-center justify-center">
              <Icon name="alert" size={22} />
            </div>
            <h3 className="text-sm font-bold text-slate-900">Không thể tải dữ liệu Audit Logs</h3>
            <p className="text-xs text-slate-500 max-w-md">{error}</p>
            <button
              type="button"
              onClick={() => void fetchAuditLogs()}
              className="mt-1 px-4 py-2 bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-bold rounded-xl cursor-pointer"
            >
              Thử lại
            </button>
          </div>
        ) : items.length === 0 ? (
          <div className="py-20 px-6 flex flex-col items-center justify-center gap-2 text-center">
            <div className="w-12 h-12 rounded-full bg-slate-100 text-slate-400 flex items-center justify-center mb-1">
              <Icon name="search" size={22} />
            </div>
            <h3 className="text-sm font-semibold text-slate-800">No Data — Không có bản ghi Audit Log phù hợp</h3>
            <p className="text-xs text-slate-500 max-w-md">
              Không tìm thấy nhật ký kiểm toán nào khớp với điều kiện tìm kiếm hoặc bộ lọc hiện tại.
            </p>
            <button
              type="button"
              onClick={handleResetFilters}
              className="mt-2 px-3.5 py-1.5 bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold rounded-lg cursor-pointer"
            >
              Khôi phục mặc định
            </button>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-100 bg-slate-50/70 text-xs font-medium text-slate-500">
                  <th className="py-3.5 pl-5 pr-3">Thời gian / Mã</th>
                  <th className="py-3.5 px-3">Người thực hiện</th>
                  <th className="py-3.5 px-3">Hành động</th>
                  <th className="py-3.5 px-3">Đối tượng</th>
                  <th className="py-3.5 px-3">Kết quả</th>
                  <th className="py-3.5 pl-3 pr-5 text-left">Thao tác</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-xs">
                {items.map(item => {
                  const detailPath = '/admin/audit-logs/detail?id=' + encodeURIComponent(item.id);
                  const sens = sensitivityMeta[item.sensitivity];
                  const out = outcomeMeta[item.outcome];
                  return (
                    <tr
                      key={item.id}
                      className="transition-colors hover:bg-emerald-50/30"
                    >
                      {/* Col 1: Audit ID & Timestamp */}
                      <td className="py-3.5 pl-4 pr-3 align-top whitespace-nowrap">
                        <div className="font-mono font-semibold text-emerald-700 text-xs">
                          {item.id}
                        </div>
                        <div className="text-[11px] text-slate-600 font-medium mt-0.5">
                          {item.timestamp}
                        </div>
                      </td>

                      {/* Col 2: Actor */}
                      <td className="py-3.5 px-3 align-top">
                        <div className="space-y-1.5">
                          <p className="font-medium text-slate-900">{item.actorName}</p>
                          <span
                            className={`text-[9.5px] font-semibold px-1.5 py-0.5 rounded border ${roleBadgeStyles[item.actorRole]}`}
                          >
                            {item.actorRole}
                          </span>
                        </div>
                      </td>

                      {/* Col 3: Action / SRS Privilege */}
                      <td className="py-3.5 px-3 align-top max-w-[290px]">
                        <div className="font-medium leading-5 text-slate-800">
                          {getAuditActionLabel(item)}
                        </div>
                      </td>

                      {/* Col 4: Target Entity */}
                      <td className="py-3.5 px-3 align-top whitespace-nowrap">
                        <div title={item.entityLabel||`${item.entityType} #${item.entityId}`} className="max-w-52 truncate text-xs text-slate-600">
                          {item.entityLabel||`${item.entityType} #${item.entityId}`}
                        </div>
                      </td>

                      {/* Col 6: Sensitivity & Outcome */}
                      <td className="py-3.5 px-3 align-top whitespace-nowrap">
                        <div>
                          <span
                            className={`inline-block text-[10px] font-semibold px-2 py-0.5 rounded border ${out.cls}`}
                          >
                            {out.label}
                          </span>
                        </div>
                        {item.sensitivity!=='NORMAL'&&<p className={`mt-1.5 text-[11px] ${item.sensitivity==='CRITICAL'?'text-rose-600':'text-amber-700'}`}>{sens.label}</p>}
                      </td>

                      {/* Col 7: View Detail button */}
                      <td className="whitespace-nowrap py-3.5 pl-3 pr-5 text-left align-middle">
                        <AdminRowAction action="view" label={`Xem chi tiết ${item.id}`} to={detailPath} />
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}

        {/* Pagination Footer */}
        <div className="px-5 py-3.5 bg-slate-50/60 border-t border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs text-slate-500">
          <div>
            Hiển thị <strong>{visibleRange}</strong> trên tổng{' '}
            <strong>{totalFiltered.toLocaleString('vi-VN')}</strong> kết quả lọc
          </div>
          <Pagination page={page} totalPages={totalPages} onPageChange={setPage} disabled={loading} />
        </div>
      </div>

    </div>
  );
}
