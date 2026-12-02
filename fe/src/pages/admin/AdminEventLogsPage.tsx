import { Pagination } from '../../components/ui/Pagination';
import { navigateToPath } from '../../components/ui/RouterShim';
import { AdminRowAction } from '../../components/shared/AdminRowAction';
import { AdminWorkspaceHeader } from '../../components/shared/AdminWorkspaceHeader';
import { useState, useEffect, useCallback } from 'react';
import { Icon } from '../../components/common/primitives';
import { AdminEventLogDetailPage, EventSeverityBadge, formatEventName, formatEventOperator } from './AdminEventLogDetailPage';
import {
  adminService, subscribeAdminRealtime,
  type EventLogItem,
  type EventLogSeverity,
  type EventLogCategory,
} from '../../services/admin.service';


const PAGE_SIZE = 10;

export function AdminEventLogsPage({ detailId }: { detailId?: string }) {
  const [search, setSearch] = useState('');
  const [eventType, setEventType] = useState('All');
  const [severity, setSeverity] = useState('All');
  const [timeRange, setTimeRange] = useState('30days');
  const [page, setPage] = useState(1);

  const [items, setItems] = useState<EventLogItem[]>([]);
  const [totalRecords, setTotalRecords] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState('');

  const notify = (msg: string) => {
    setNotice(msg);
    window.setTimeout(() => setNotice(''), 2800);
  };

  const loadEvents = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await adminService.getEventLogs({
        search,
        type: eventType,
        severity,
        page,
        pageSize: PAGE_SIZE,
      });
      setItems(res.items);
      setTotalRecords(res.totalRecords);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không thể kết nối đến máy chủ Event Logs.');
    } finally {
      setLoading(false);
    }
  }, [search, eventType, severity, page]);

  useEffect(() => {
    if (detailId !== undefined) return;
    void loadEvents();
    return subscribeAdminRealtime(['event_logs'], () => {
      void loadEvents();
    });
  }, [detailId, loadEvents]);

  const handleClearFilters = () => {
    const isAlreadyDefault =
      search === '' &&
      eventType === 'All' &&
      severity === 'All' &&
      timeRange === '30days' &&
      page === 1;

    setSearch('');
    setEventType('All');
    setSeverity('All');
    setTimeRange('30days');
    setPage(1);

    if (isAlreadyDefault) {
      void loadEvents();
    }
    notify('Đã đặt lại toàn bộ bộ lọc về mặc định.');
  };

  const handleExportCsv = () => {
    if (items.length === 0) {
      notify('Không có bản ghi nào để xuất.');
      return;
    }
    const csv = [
      'Event ID,Timestamp,Action,Severity,Operator,Source,Correlation ID,Message',
      ...items.map(ev =>
        [
          ev.id,
          ev.time,
          ev.action,
          ev.severity,
          `"${ev.operator}"`,
          `"${ev.source}"`,
          ev.correlationId,
          `"${ev.message.split('"').join('""')}"`,
        ].join(',')
      ),
    ].join('\n');
    const link = document.createElement('a');
    link.href = URL.createObjectURL(new Blob([`\uFEFF${csv}`], { type: 'text/csv;charset=utf-8' }));
    link.download = `nexus-event-logs-${new Date().toISOString().slice(0, 10)}.csv`;
    link.click();
    URL.revokeObjectURL(link.href);
    notify(`Đã xuất ${items.length} bản ghi Event Logs.`);
  };

  const totalPages = Math.max(1, Math.ceil(totalRecords / PAGE_SIZE));
  const offset = (page - 1) * PAGE_SIZE;
  const visibleRange = items.length ? `${offset + 1}–${offset + items.length}` : '0';

  if (detailId !== undefined) return <AdminEventLogDetailPage key={detailId} eventId={detailId} />;

  return (
    <div className="space-y-6 pb-12 text-slate-800">
      <AdminWorkspaceHeader section="Giám sát" title="Event Logs" description="Theo dõi sự kiện, tra cứu nguồn phát sinh và xem dữ liệu chi tiết." />

      {/* FILTER BAR */}
      <section aria-label="Bộ lọc sự kiện" className="flex flex-wrap items-center gap-3 overflow-hidden rounded-2xl border border-slate-200/80 bg-white pb-4 shadow-sm">
        <div className="flex min-h-14 w-full items-center gap-2 border-b border-slate-100 bg-slate-50/40 px-4 text-slate-400 focus-within:bg-emerald-50/40">
          <Icon name="search" size={15} />
          <input
            type="text"
            value={search}
            onChange={e => {
              setSearch(e.target.value);
              setPage(1);
            }}
            placeholder="Tìm mã sự kiện, nội dung hoặc người thực hiện…"
            className="w-full bg-transparent border-0 outline-none text-xs text-slate-700 placeholder-slate-400"
          />
        </div>

        <div className="flex w-full flex-wrap items-center gap-3 px-4">
        <select
          aria-label="Loại sự kiện"
          value={eventType}
          onChange={e => {
            setEventType(e.target.value);
            setPage(1);
          }}
          className="min-h-10 max-w-full rounded-xl border border-slate-200 bg-slate-50/50 px-3 py-2 text-xs text-slate-600 outline-none focus:border-emerald-500 focus:bg-white"
        >
          <option value="All">Loại sự kiện (Tất cả)</option>
          {(['User', 'Product', 'Order', 'Auction', 'System'] as EventLogCategory[]).map(item => (
            <option key={item} value={item}>
              {item}
            </option>
          ))}
        </select>

        <select
          aria-label="Mức độ"
          value={severity}
          onChange={e => {
            setSeverity(e.target.value);
            setPage(1);
          }}
          className="min-h-10 max-w-full rounded-xl border border-slate-200 bg-slate-50/50 px-3 py-2 text-xs text-slate-600 outline-none focus:border-emerald-500 focus:bg-white"
        >
          <option value="All">Mức độ (Tất cả)</option>
          {(['INFO', 'WARNING', 'ERROR', 'CRITICAL'] as EventLogSeverity[]).map(item => (
            <option key={item} value={item}>
              {item}
            </option>
          ))}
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
          onClick={handleClearFilters}
          className="h-9 px-3 text-xs font-bold text-[#16835d] hover:bg-emerald-50 rounded-lg transition-colors cursor-pointer"
          title="Xóa toàn bộ điều kiện tìm kiếm và khôi phục bộ lọc mặc định"
        >
          Xóa bộ lọc
        </button>

        </div>
      </section>

      {/* EVENT LOGS TABLE */}
      <section className="overflow-hidden rounded-2xl border border-slate-200/80 bg-white shadow-sm">
        {/* Table Title Bar */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 px-5 py-4">
          <h2 className="text-sm font-semibold text-slate-800">Danh sách sự kiện gần nhất</h2>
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

        {/* Table Header */}
        <div className="hidden gap-5 border-b border-slate-100 bg-slate-50/70 px-5 py-3.5 text-xs font-medium text-slate-500 lg:grid lg:grid-cols-[1.1fr_1.8fr_1.1fr_1fr_100px]">
          <span>Thời gian / Mã</span>
          <span>Sự kiện</span>
          <span>Người thực hiện</span>
          <span>Mức độ</span>
          <span className="text-left">Thao tác</span>
        </div>

        {/* Rows */}
        {loading ? (
          <div role="status" className="py-16 flex flex-col items-center justify-center gap-2.5 text-slate-500">
            <div className="w-7 h-7 rounded-full border-2 border-[#16835d] border-t-transparent animate-spin" />
            <span className="text-xs font-semibold">Đang đồng bộ danh sách Event Logs...</span>
          </div>
        ) : error ? (
          <div role="alert" className="py-16 px-4 flex flex-col items-center justify-center gap-2 text-center">
            <p className="text-xs text-rose-600 font-semibold">{error}</p>
            <button
              type="button"
              onClick={() => void loadEvents()}
              className="px-3.5 py-1.5 rounded-lg bg-[#16835d] text-white text-xs font-bold cursor-pointer"
            >
              Thử lại
            </button>
          </div>
        ) : items.length === 0 ? (
          <div className="py-16 px-4 flex flex-col items-center justify-center gap-2 text-center text-slate-400">
            <Icon name="search" size={24} />
            <strong className="text-sm text-slate-700">No Data — Không tìm thấy sự kiện phù hợp</strong>
            <span className="text-xs">Thử thay đổi từ khóa hoặc xóa các bộ lọc đang áp dụng.</span>
            <button
              type="button"
              onClick={handleClearFilters}
              className="mt-1 px-3 py-1.5 rounded-lg border border-slate-200 bg-white text-slate-700 text-xs font-bold cursor-pointer"
            >
              Xóa bộ lọc
            </button>
          </div>
        ) : (
          <div className="divide-y divide-slate-100">
            {items.map(event => {
              const operator = formatEventOperator(event);
              return (
                <div
                  key={event.id}
                  className="grid grid-cols-1 items-center gap-4 px-5 py-5 text-xs transition-colors hover:bg-emerald-50/30 lg:grid-cols-[1.1fr_1.8fr_1.1fr_1fr_100px] lg:gap-5"
                >
                  {/* Event ID */}
                  <div className="min-w-0"><p className="break-all font-medium text-emerald-700">{event.id}</p><time className="mt-1 block text-[11px] text-slate-500">{event.time}</time></div>

                  {/* Action / Event Name */}
                  <div className="min-w-0">
                    <div className="min-w-0">
                      <strong title={event.action} className="block truncate font-medium text-slate-800">
                        {formatEventName(event.action)}
                      </strong>
                      {event.targetName && (
                        <small className="mt-1 block truncate text-[11px] text-slate-500" title={event.targetName}>
                          {event.targetName}
                        </small>
                      )}
                    </div>
                  </div>

                  {/* Operator */}
                  <div className="min-w-0 text-slate-700">
                    <span className="block break-words font-medium">{operator}</span>
                  </div>

                  <div>
                    <EventSeverityBadge severity={event.severity} />
                  </div>

                  {/* Action Button */}
                  <div className="flex justify-end lg:justify-start">
                    <AdminRowAction
                      action="view"
                      label={`Xem chi tiết ${event.id}`}
                      onClick={() => navigateToPath(`/admin/event-logs/detail?id=${encodeURIComponent(event.id)}`)}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {/* Pagination */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 bg-slate-50/60 px-5 py-3.5 text-xs text-slate-500">
          <span>
            Hiển thị <strong>{visibleRange}</strong> trên tổng <strong>{totalRecords.toLocaleString('vi-VN')}</strong> bản ghi
          </span>
          <Pagination page={page} totalPages={totalPages} onPageChange={setPage} disabled={loading} />
        </div>
      </section>

      {/* TOAST */}
      {notice && (
        <div className="fixed z-50 right-6 bottom-6 min-w-[310px] p-3.5 flex items-center gap-2.5 text-[#16835d] bg-white border border-[#bfe2d2] rounded-xl shadow-lg animate-modal-in">
          <Icon name="check" size={16} />
          <div className="flex flex-col gap-0.5">
            <strong className="text-xs text-[#1d4f3e]">Event Logs Management</strong>
            <small className="text-[11px] text-[#638274]">{notice}</small>
          </div>
        </div>
      )}
    </div>
  );
}
