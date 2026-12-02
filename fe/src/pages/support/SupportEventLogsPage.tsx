import { AdminRowAction } from '../../components/shared/AdminRowAction';
import { Pagination } from '../../components/ui/Pagination';
import { AdminWorkspaceHeader } from '../../components/shared/AdminWorkspaceHeader';
import { useState, useEffect, useCallback } from 'react';
import { Icon } from '../../components/common/primitives';
import type { IconName } from '../../types/presentation';
import {
  adminService,
  subscribeAdminRealtime,
  type EventLogItem,
  type EventLogSeverity,
  type EventLogCategory,
} from '../../services/admin.service';

const severityConfig: Record<
  EventLogSeverity,
  {
    badgeCls: string;
    dotCls: string;
    rowAccentCls: string;
  }
> = {
  INFO: {
    badgeCls: 'bg-emerald-50 text-emerald-700 border-emerald-200',
    dotCls: 'bg-emerald-500',
    rowAccentCls: 'border-l-transparent',
  },
  WARNING: {
    badgeCls: 'bg-amber-50 text-amber-800 border-amber-200',
    dotCls: 'bg-amber-500',
    rowAccentCls: 'border-l-amber-500',
  },
  ERROR: {
    badgeCls: 'bg-rose-50 text-rose-700 border-rose-200',
    dotCls: 'bg-rose-500',
    rowAccentCls: 'border-l-rose-500',
  },
  CRITICAL: {
    badgeCls: 'bg-rose-600 text-white border-rose-700',
    dotCls: 'bg-white animate-pulse',
    rowAccentCls: 'border-l-rose-600',
  },
};

const categoryIconMap: Record<EventLogCategory, IconName> = {
  Auction: 'gavel',
  User: 'user',
  Product: 'box',
  Order: 'bag',
  Shipping: 'truck',
  Notification: 'bell',
  Cart: 'cart',
  System: 'server',
};

export function SupportEventLogsPage() {
  const [search, setSearch] = useState('');
  const [eventType, setEventType] = useState('All');
  const [severity, setSeverity] = useState('All');
  const [serviceFilter, setServiceFilter] = useState('ALL');
  const [correlationFilter, setCorrelationFilter] = useState('');
  const [onlyWithPayload, setOnlyWithPayload] = useState(false);
  const [timeRange, setTimeRange] = useState('30days');
  const [sortBy, setSortBy] = useState<'time' | 'action' | 'operator' | 'id'>('time');
  const [sortOrder, setSortOrder] = useState<'asc' | 'desc'>('desc');
  const [advancedOpen, setAdvancedOpen] = useState(false);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(15);

  const [items, setItems] = useState<EventLogItem[]>([]);
  const [totalRecords, setTotalRecords] = useState(0);
  const [brokerStatus, setBrokerStatus] = useState({
    healthy: true,
    cluster: 'PostgreSQL Outbox Stream',
    throughput: 'Real-time WebSocket',
    consumerLag: '0 lag',
  });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Detail Modal / Drawer state (SRS §3.2.1 View Event Log's Detail)
  const [selectedEvent, setSelectedEvent] = useState<EventLogItem | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [notice, setNotice] = useState('');
  const [copied, setCopied] = useState(false);

  const notify = (msg: string) => {
    setNotice(msg);
    window.setTimeout(() => setNotice(''), 3000);
  };

  const loadEvents = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await adminService.getEventLogs({
        search,
        type: eventType,
        severity,
        service: serviceFilter,
        correlationId: correlationFilter,
        onlyWithPayload,
        sortBy,
        sortOrder,
        page,
        pageSize,
      });
      setItems(res.items);
      setTotalRecords(res.totalRecords);
      setBrokerStatus(res.brokerStatus);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không thể tải danh sách Event Logs.');
    } finally {
      setLoading(false);
    }
  }, [search, eventType, severity, serviceFilter, correlationFilter, onlyWithPayload, sortBy, sortOrder, page, pageSize]);

  useEffect(() => {
    void loadEvents();
    return subscribeAdminRealtime(['event_logs'], () => {
      void loadEvents();
    });
  }, [loadEvents]);

  const handleClearFilters = () => {
    setSearch('');
    setEventType('All');
    setSeverity('All');
    setServiceFilter('ALL');
    setCorrelationFilter('');
    setOnlyWithPayload(false);
    setTimeRange('30days');
    setSortBy('time');
    setSortOrder('desc');
    setPage(1);
    notify('Đã đặt lại bộ lọc về mặc định (sắp xếp theo sự kiện mới nhất).');
  };

  // View Event Log's Detail (SRS §3.2.1)
  const handleViewDetail = async (event: EventLogItem) => {
    setDetailLoading(true);
    try {
      const freshDetail = await adminService.getEventLogDetail(event.id);
      setSelectedEvent(freshDetail);
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Không tìm thấy nhật ký sự kiện hoặc bản ghi đã bị xóa.');
    } finally {
      setDetailLoading(false);
    }
  };

  const handleCopyJson = async () => {
    if (!selectedEvent) return;
    try {
      await navigator.clipboard.writeText(JSON.stringify(selectedEvent.payload, null, 2));
      setCopied(true);
      notify('Đã sao chép nội dung Payload JSON vào bộ nhớ tạm.');
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      notify('Không thể sao chép JSON vào clipboard.');
    }
  };

  const handleExportCsv = () => {
    if (items.length === 0) {
      notify('Không có bản ghi nào để xuất.');
      return;
    }
    const csv = [
      'Event ID,Timestamp,Action,Severity,Target Code,Target / Product Name,Operator,Operator Role,Source,Correlation ID,Message',
      ...items.map((ev) =>
        [
          ev.id,
          ev.time,
          ev.action,
          ev.severity,
          `"${ev.targetCode ?? ev.aggregateId ?? ''}"`,
          `"${(ev.targetName ?? '').split('"').join('""')}"`,
          `"${ev.operator}"`,
          ev.operatorRole ?? 'SYSTEM',
          `"${ev.source}"`,
          ev.correlationId,
          `"${ev.message.split('"').join('""')}"`,
        ].join(',')
      ),
    ].join('\n');
    const link = document.createElement('a');
    link.href = URL.createObjectURL(new Blob([`\uFEFF${csv}`], { type: 'text/csv;charset=utf-8' }));
    link.download = `nexus-support-event-logs-${new Date().toISOString().slice(0, 10)}.csv`;
    link.click();
    URL.revokeObjectURL(link.href);
    notify(`Đã xuất ${items.length} bản ghi nhật ký sự kiện ra CSV.`);
  };

  const totalPages = Math.max(1, Math.ceil(totalRecords / pageSize));

  return (
    <div className="space-y-5 max-w-[1500px] mx-auto animate-fadeIn pb-16 text-[#0f172a]">
      {/* TOAST / NOTIFICATION */}
      {notice && (
        <div className="fixed top-6 right-6 z-50 px-4 py-2.5 bg-slate-900 text-white text-xs font-semibold rounded-xl shadow-lg border border-slate-700 animate-slideIn">
          {notice}
        </div>
      )}

      <AdminWorkspaceHeader section="Giám sát" title="Event Logs" description="Theo dõi sự kiện, tra cứu nguồn phát sinh và xem dữ liệu chi tiết.">
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={handleExportCsv}
            disabled={items.length === 0}
            className="flex items-center gap-1.5 px-3 py-2 bg-white border border-gray-200 hover:border-emerald-300 hover:text-[#0d684b] text-slate-700 text-xs font-bold rounded-xl shadow-2xs transition-colors cursor-pointer disabled:opacity-50"
          >
            <Icon name="external" size={14} />
            <span>Xuất CSV</span>
          </button>
        </div>
      </AdminWorkspaceHeader>

      {/* MESSAGE BROKER HEALTH BANNER (SRS §3.2.2 & SYSTEM.HEALTH.VIEW) */}
      <section className="px-4 py-2.5 flex flex-wrap items-center justify-between gap-3 bg-[#f0fdf7] border border-[#d3f0e2] rounded-xl text-xs text-slate-600">
        <div className="flex flex-wrap items-center gap-2.5">
          <span className="w-2 h-2 rounded-full bg-[#12a474] shadow-[0_0_0_3px_#e2f7ef] inline-block" />
          <strong className="text-[#116b4d] font-bold">
            Message Broker Status: {brokerStatus.healthy ? 'Healthy (Đang hoạt động)' : 'Degraded'}
          </strong>
          <span className="pl-2.5 border-l border-[#cde7da] text-slate-500 font-mono text-[11px]">
            {brokerStatus.cluster} · {brokerStatus.throughput} · {brokerStatus.consumerLag}
          </span>
        </div>
        <div className="flex items-center gap-2 text-xs text-slate-500">
          <span>Tự động ghi nhận (SRS Add New Event Log)</span>
          <span className="px-2 py-0.5 rounded-full bg-white text-[#087d57] font-extrabold text-[10px] border border-emerald-200">
            AUTO-CAPTURE
          </span>
        </div>
      </section>

      {/* FILTER & SEARCH BAR (SRS §3.2.1 View List Event Logs) */}
      <section className="p-3.5 bg-white border border-gray-200/90 rounded-xl shadow-2xs space-y-3">
        {/* Quick entity filter pills */}
        <div className="flex items-center gap-1.5 overflow-x-auto pb-1 text-xs">
          <span className="text-[11px] font-bold text-slate-500 mr-1 shrink-0">Lọc nhanh thực thể:</span>
          {[
            { id: 'All', label: 'Tất cả' },
            { id: 'Order', label: '📦 Đơn hàng (Orders)' },
            { id: 'Auction', label: '🔨 Đấu giá (Auctions)' },
            { id: 'Product', label: '🛍️ Sản phẩm (Products)' },
            { id: 'User', label: '👤 Người dùng (Users)' },
            { id: 'System', label: '⚙️ Hệ thống (System)' },
          ].map((pill) => (
            <button
              key={pill.id}
              type="button"
              onClick={() => {
                setEventType(pill.id);
                setPage(1);
              }}
              className={`px-3 py-1 rounded-lg text-xs font-bold transition-colors shrink-0 cursor-pointer ${
                eventType === pill.id
                  ? 'bg-[#0d684b] text-white shadow-2xs'
                  : 'bg-gray-100 hover:bg-gray-200 text-slate-700'
              }`}
            >
              {pill.label}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {/* Search Box */}
          <div className="min-w-[280px] flex-1 h-9 px-3 flex items-center gap-2 bg-[#f8fafc] border border-gray-200 rounded-lg text-slate-400 focus-within:bg-white focus-within:border-[#0d684b] transition-colors">
            <Icon name="search" size={15} />
            <input
              type="text"
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setPage(1);
              }}
              placeholder="Tìm theo Tên sản phẩm / Mặt hàng (VD: Túi xách, iPhone...), Mã đơn hàng (NX-...), Event ID, Tên sự kiện..."
              className="w-full bg-transparent border-0 outline-none text-xs text-slate-700 placeholder-slate-400"
            />
          </div>

          {/* Event Category Filter */}
          <select
            aria-label="Loại sự kiện"
            value={eventType}
            onChange={(e) => {
              setEventType(e.target.value);
              setPage(1);
            }}
            className="h-9 px-3 bg-white border border-gray-200 rounded-lg text-xs font-medium text-slate-600 focus:outline-none focus:border-[#0d684b] cursor-pointer"
          >
            <option value="All">Loại thực thể (Tất cả)</option>
            {(['User', 'Product', 'Order', 'Auction', 'System'] as EventLogCategory[]).map((cat) => (
              <option key={cat} value={cat}>
                {cat}
              </option>
            ))}
          </select>

          {/* Severity Filter */}
          <select
            aria-label="Mức độ"
            value={severity}
            onChange={(e) => {
              setSeverity(e.target.value);
              setPage(1);
            }}
            className="h-9 px-3 bg-white border border-gray-200 rounded-lg text-xs font-medium text-slate-600 focus:outline-none focus:border-[#0d684b] cursor-pointer"
          >
            <option value="All">Mức độ (Tất cả)</option>
            {(['INFO', 'WARNING', 'ERROR', 'CRITICAL'] as EventLogSeverity[]).map((sev) => (
              <option key={sev} value={sev}>
                {sev}
              </option>
            ))}
          </select>

          {/* Sort By Column (SRS: "sort the list using the available columns. By default, displayed in order of most recent events") */}
          <select
            aria-label="Sắp xếp theo"
            value={sortBy}
            onChange={(e) => {
              setSortBy(e.target.value as 'time' | 'action' | 'operator' | 'id');
              setPage(1);
            }}
            className="h-9 px-3 bg-white border border-gray-200 rounded-lg text-xs font-medium text-slate-600 focus:outline-none focus:border-[#0d684b] cursor-pointer"
          >
            <option value="time">Sắp xếp: Thời gian</option>
            <option value="action">Sắp xếp: Tên sự kiện (Action)</option>
            <option value="operator">Sắp xếp: Người thực hiện</option>
            <option value="id">Sắp xếp: Mã Event ID</option>
          </select>

          {/* Sort Direction Toggle */}
          <button
            type="button"
            onClick={() => setSortOrder((v) => (v === 'desc' ? 'asc' : 'desc'))}
            title={sortOrder === 'desc' ? 'Đang sắp xếp: Giảm dần (Mới nhất trước)' : 'Đang sắp xếp: Tăng dần (Cũ nhất trước)'}
            className="h-9 px-3 bg-white border border-gray-200 hover:border-gray-300 text-slate-700 text-xs font-semibold rounded-lg flex items-center gap-1 cursor-pointer whitespace-nowrap shrink-0"
          >
            <span>{sortOrder === 'desc' ? 'Mới nhất ↓' : 'Cũ nhất ↑'}</span>
          </button>

          {/* Advanced toggle */}
          <button
            type="button"
            onClick={() => setAdvancedOpen((v) => !v)}
            className={`h-9 px-3 flex items-center gap-1.5 rounded-lg border text-xs font-semibold transition-colors cursor-pointer ${
              advancedOpen
                ? 'bg-[#e8f7f0] text-[#0d684b] border-[#9bcfb9]'
                : 'bg-white text-slate-600 border-gray-200 hover:bg-gray-50'
            }`}
          >
            <Icon name="settings" size={14} />
            <span>Nâng cao</span>
          </button>

          {/* Clear Filters */}
          <button
            type="button"
            onClick={handleClearFilters}
            className="h-9 px-2.5 text-xs font-bold text-[#0d684b] hover:bg-emerald-50 rounded-lg transition-colors cursor-pointer"
          >
            Xóa bộ lọc
          </button>
        </div>

        {/* ADVANCED FILTER PANEL */}
        {advancedOpen && (
          <div className="pt-3 border-t border-gray-100 grid grid-cols-1 md:grid-cols-3 gap-3 items-end">
            <label className="flex flex-col gap-1">
              <span className="text-[10px] font-bold text-slate-500 uppercase tracking-wider">
                Nguồn sự kiện (Microservice)
              </span>
              <select
                value={serviceFilter}
                onChange={(e) => {
                  setServiceFilter(e.target.value);
                  setPage(1);
                }}
                className="h-8 px-2.5 bg-white border border-gray-200 rounded-lg text-xs text-slate-700"
              >
                <option value="ALL">Tất cả Microservices</option>
                <option value="notification-service">Notification Service</option>
                <option value="auction-service">Auction Service</option>
                <option value="commerce-service">Commerce Service</option>
                <option value="fulfillment-service">Fulfillment Service</option>
                <option value="catalog-service">Catalog Service</option>
                <option value="user-service">User Service</option>
              </select>
            </label>

            <label className="flex flex-col gap-1">
              <span className="text-[10px] font-bold text-slate-500 uppercase tracking-wider">
                Correlation / Trace ID
              </span>
              <input
                type="text"
                value={correlationFilter}
                onChange={(e) => {
                  setCorrelationFilter(e.target.value);
                  setPage(1);
                }}
                placeholder="VD: trace-uuid-1234"
                className="h-8 px-2.5 bg-white border border-gray-200 rounded-lg text-xs text-slate-700"
              />
            </label>

            <label className="h-8 flex items-center gap-2 text-xs text-slate-600 cursor-pointer">
              <input
                type="checkbox"
                checked={onlyWithPayload}
                onChange={(e) => setOnlyWithPayload(e.target.checked)}
                className="accent-[#0d684b]"
              />
              <span>Chỉ hiển thị sự kiện có JSON Payload</span>
            </label>
          </div>
        )}
      </section>

      {/* EVENT LOGS TABLE (SRS §3.2.1: Action, Event Log Message, Operator Info) */}
      <div className="bg-white border border-gray-200/90 rounded-xl shadow-2xs overflow-hidden">
        {/* Table Title Bar */}
        <div className="px-4 py-3 flex items-center justify-between border-b border-gray-100 bg-white">
          <div className="flex items-center gap-2.5">
            <span className="w-7 h-7 rounded-lg bg-[#e8f7f0] text-[#0d684b] flex items-center justify-center font-bold">
              <Icon name="list" size={15} />
            </span>
            <div>
              <strong className="block text-xs font-extrabold text-slate-800">
                Danh sách Nhật ký Sự kiện hệ thống
              </strong>
              <small className="block text-[11px] text-slate-400">
                Hiển thị đầy đủ: Hành động (Action), Nội dung thông điệp (Event log message), Tác nhân (Operator)
              </small>
            </div>
          </div>
          <span className="px-2.5 py-1 rounded-full bg-emerald-50 text-[#0d684b] border border-emerald-200 text-[11px] font-extrabold">
            {items.length} / {totalRecords.toLocaleString('vi-VN')} bản ghi
          </span>
        </div>

        {/* Table View */}
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-slate-100 bg-slate-50 text-xs font-medium text-slate-600">
              <tr>
                <th className="py-3 px-3.5 whitespace-nowrap">Mã sự kiện</th>
                <th className="py-3 px-3.5 whitespace-nowrap">Thời gian</th>
                <th className="py-3 px-3.5 whitespace-nowrap">Sự kiện</th>
                <th className="py-3 px-3.5 whitespace-nowrap">Đối tượng</th>
                <th className="py-3 px-3.5 whitespace-nowrap">Mức độ</th>
                <th className="py-3 px-3.5 whitespace-nowrap">Người thực hiện</th>
                <th className="py-3 px-4">Nội dung</th>
                <th className="py-3 px-3.5 whitespace-nowrap">Thao tác</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100 text-gray-700">
              {loading ? (
                <tr>
                  <td colSpan={8} className="py-16 text-center text-slate-500">
                    <div className="inline-block w-6 h-6 border-2 border-[#0d684b] border-t-transparent rounded-full animate-spin mb-2" />
                    <div className="text-xs font-semibold">Đang tải nhật ký sự kiện...</div>
                  </td>
                </tr>
              ) : error ? (
                <tr>
                  <td colSpan={8} className="py-16 text-center">
                    <p className="text-xs text-rose-600 font-semibold mb-2">{error}</p>
                    <button
                      type="button"
                      onClick={() => void loadEvents()}
                      className="px-3 py-1.5 rounded-lg bg-[#0d684b] text-white text-xs font-bold cursor-pointer"
                    >
                      Thử lại
                    </button>
                  </td>
                </tr>
              ) : items.length === 0 ? (
                /* SRS REQUIREMENT: "If no event log data is available or the search returns no results, the system shall display an empty list with a “No Data” message." */
                <tr>
                  <td colSpan={8} className="py-16 text-center text-slate-400">
                    <div className="flex flex-col items-center justify-center gap-2">
                      <Icon name="search" size={28} />
                      <strong className="text-sm font-bold text-slate-700">No Data</strong>
                      <span className="text-xs text-slate-500 max-w-sm">
                        Không tìm thấy sự kiện nào phù hợp với điều kiện tìm kiếm và bộ lọc hiện tại.
                      </span>
                      <button
                        type="button"
                        onClick={handleClearFilters}
                        className="mt-2 px-3 py-1.5 rounded-lg border border-gray-200 bg-white text-slate-700 text-xs font-bold hover:bg-gray-50 cursor-pointer"
                      >
                        Xóa toàn bộ bộ lọc
                      </button>
                    </div>
                  </td>
                </tr>
              ) : (
                items.map((ev) => {
                  const sev = severityConfig[ev.severity] || severityConfig.INFO;
                  const catIcon = categoryIconMap[ev.type as EventLogCategory] || 'list';

                  return (
                    <tr
                      key={ev.id}
                      onClick={() => void handleViewDetail(ev)}
                      className={`hover:bg-emerald-50/25 transition-colors cursor-pointer border-l-3 ${sev.rowAccentCls}`}
                    >
                      {/* Event ID */}
                      <td className="py-3 px-3.5 font-mono text-[11px] font-bold text-slate-600 whitespace-nowrap">
                        {ev.id}
                      </td>

                      {/* Timestamp */}
                      <td className="py-3 px-3.5 font-mono text-gray-500 text-[11px] whitespace-nowrap">
                        {ev.time}
                      </td>

                      {/* Action / Event Type */}
                      <td className="py-3 px-3.5 whitespace-nowrap">
                        <div className="flex items-center gap-1.5">
                          <span className="text-slate-400">
                            <Icon name={catIcon} size={13} />
                          </span>
                          <span className="font-mono text-xs font-bold text-slate-900">
                            {ev.action}
                          </span>
                        </div>
                      </td>

                      {/* Target Product / Order / Entity */}
                      <td className="py-3 px-3.5">
                        <div className="flex flex-col gap-0.5 max-w-[250px]">
                          {ev.targetName ? (
                            <span className="font-bold text-xs text-slate-900 truncate flex items-center gap-1" title={ev.targetName}>
                              <span>
                                {ev.aggregateType === 'ORDER' || ev.type === 'Order'
                                  ? '📦'
                                  : ev.aggregateType === 'AUCTION' || ev.type === 'Auction'
                                  ? '🔨'
                                  : ev.aggregateType === 'PRODUCT' || ev.type === 'Product'
                                  ? '🏷️'
                                  : ev.aggregateType === 'SKU'
                                  ? '📦'
                                  : ev.aggregateType === 'NOTIFICATION' || (ev.type as string) === 'Notification'
                                  ? '🔔'
                                  : ev.aggregateType === 'USER' || ev.type === 'User'
                                  ? '👤'
                                  : '📌'}
                              </span>
                              <span className="truncate">{ev.targetName}</span>
                            </span>
                          ) : (
                            <span className="text-slate-400 italic text-[11px]">
                              {ev.aggregateType ? `Thực thể ${ev.aggregateType}` : 'Hệ thống'}
                            </span>
                          )}

                          <div className="flex items-center gap-1.5 flex-wrap">
                            {(ev.targetCode || ev.aggregateId) && (
                              <span
                                className={`inline-flex items-center gap-1 px-1.5 py-0.2 rounded font-mono text-[10px] font-bold border shrink-0 ${
                                  ev.aggregateType === 'ORDER' || ev.type === 'Order'
                                    ? 'bg-blue-50 text-blue-800 border-blue-200'
                                    : ev.aggregateType === 'AUCTION' || ev.type === 'Auction'
                                    ? 'bg-amber-50 text-amber-800 border-amber-200'
                                    : ev.aggregateType === 'PRODUCT' || ev.type === 'Product'
                                    ? 'bg-purple-50 text-purple-800 border-purple-200'
                                    : ev.aggregateType === 'USER' || ev.type === 'User'
                                    ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                                    : 'bg-slate-100 text-slate-700 border-slate-200'
                                }`}
                                title={`Mã: ${ev.targetCode || ev.aggregateId}`}
                              >
                                {ev.targetCode || (ev.aggregateId && ev.aggregateId.length > 14
                                  ? `${ev.aggregateId.slice(0, 8)}...${ev.aggregateId.slice(-4)}`
                                  : ev.aggregateId)}
                              </span>
                            )}

                            {(ev.aggregateType === 'ORDER' || ev.type === 'Order') && (ev.targetCode || ev.aggregateId) && (
                              <a
                                href={`/support/orders?search=${encodeURIComponent(ev.targetCode || ev.aggregateId || '')}`}
                                onClick={(e) => e.stopPropagation()}
                                className="text-[10px] text-[#0d684b] hover:underline font-bold"
                                title="Xem đơn hàng này trong Support"
                              >
                                Xem đơn →
                              </a>
                            )}
                            {(ev.aggregateType === 'AUCTION' || ev.type === 'Auction') && (ev.targetCode || ev.aggregateId) && (
                              <a
                                href={`/support/auctions?search=${encodeURIComponent(ev.targetCode || ev.aggregateId || '')}`}
                                onClick={(e) => e.stopPropagation()}
                                className="text-[10px] text-amber-700 hover:underline font-bold"
                                title="Xem đấu giá này trong Support"
                              >
                                Xem đấu giá →
                              </a>
                            )}
                          </div>
                        </div>
                      </td>

                      {/* Severity */}
                      <td className="py-3 px-3.5 whitespace-nowrap">
                        <span
                          className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10.5px] font-bold border ${sev.badgeCls}`}
                        >
                          <span className={`w-1.5 h-1.5 rounded-full ${sev.dotCls}`} />
                          {ev.severity}
                        </span>
                      </td>

                      {/* Operator Information */}
                      <td className="py-3 px-3.5 whitespace-nowrap">
                        <div className="flex items-center gap-1.5">
                          <span className="font-semibold text-slate-800">{ev.operator}</span>
                          <span className="px-1.5 py-0.2 rounded text-[10px] font-mono font-bold bg-slate-100 text-slate-600 border border-slate-200">
                            {ev.operatorRole ?? 'SYSTEM'}
                          </span>
                        </div>
                      </td>

                      {/* Event Log Message */}
                      <td className="py-3 px-4 text-slate-700 font-medium">
                        <span className="text-slate-700 leading-snug line-clamp-2" title={ev.message}>
                          {ev.message}
                        </span>
                      </td>

                      {/* Action Buttons */}
                      <td className="py-3 px-3.5 whitespace-nowrap">
                        <AdminRowAction action="view" label="Xem chi tiết sự kiện" onClick={event => { event.stopPropagation(); void handleViewDetail(ev); }} />
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        {/* Pagination Bar */}
        {items.length > 0 && (
          <div className="px-4 py-3 bg-[#f8fafc] border-t border-gray-100 flex flex-wrap items-center justify-between gap-3 text-xs text-slate-600">
            <div className="flex items-center gap-2">
              <span>Hiển thị</span>
              <select
                aria-label="Số dòng trên mỗi trang"
                value={pageSize}
                onChange={(e) => {
                  setPageSize(Number(e.target.value));
                  setPage(1);
                }}
                className="h-7 px-2 bg-white border border-gray-200 rounded text-xs font-semibold cursor-pointer"
              >
                <option value={10}>10</option>
                <option value={15}>15</option>
                <option value={25}>25</option>
                <option value={50}>50</option>
              </select>
              <span>trên tổng số {totalRecords.toLocaleString('vi-VN')} bản ghi</span>
            </div>

            <Pagination page={page} totalPages={totalPages} onPageChange={setPage} disabled={loading} />
          </div>
        )}
      </div>

      {/* VIEW EVENT LOG DETAIL DRAWER (SRS §3.2.1 View Event Log’s Detail) */}
      {selectedEvent && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 bg-slate-900/40 backdrop-blur-xs flex justify-end "
          onClick={() => setSelectedEvent(null)}
        >
          <div
            className="w-full max-w-xl bg-white h-full shadow-2xl flex flex-col overflow-hidden animate-slideLeft"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Drawer Header */}
            <div className="px-5 py-4 border-b border-gray-200 flex items-center justify-between bg-[#f8fafc]">
              <div className="flex items-center gap-2">
                <span className="w-8 h-8 rounded-lg bg-emerald-100 text-[#0d684b] flex items-center justify-center font-bold">
                  <Icon name="list" size={16} />
                </span>
                <div>
                  <div className="flex items-center gap-2">
                    <h3 className="font-mono text-sm font-black text-slate-900">{selectedEvent.id}</h3>
                    <span
                      className={`px-2 py-0.5 rounded text-[10.5px] font-bold border ${
                        severityConfig[selectedEvent.severity]?.badgeCls || 'bg-gray-100'
                      }`}
                    >
                      {selectedEvent.severity}
                    </span>
                  </div>
                  <small className="text-gray-400 text-[11px]">Chi tiết nhật ký sự kiện nghiệp vụ (SRS §3.2.1)</small>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setSelectedEvent(null)}
                className="w-8 h-8 rounded-lg hover:bg-gray-200 text-gray-500 flex items-center justify-center cursor-pointer transition-colors"
                title="Đóng chi tiết"
              >
                <Icon name="x" size={16} />
              </button>
            </div>

            {/* Drawer Body */}
            <div className="flex-1 overflow-y-auto p-5 space-y-4 text-xs">
              {detailLoading ? (
                <div className="py-12 text-center text-slate-500">
                  <div className="inline-block w-6 h-6 border-2 border-[#0d684b] border-t-transparent rounded-full animate-spin mb-2" />
                  <p>Đang kiểm tra dữ liệu nhật ký sự kiện...</p>
                </div>
              ) : (
                <>
                  {/* Event Action & Message Callout */}
                  <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 space-y-1.5">
                    <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                      Tên sự kiện / Hành động (Action)
                    </div>
                    <div className="text-sm font-mono font-bold text-slate-900">{selectedEvent.action}</div>
                    <div className="text-xs text-slate-700 leading-relaxed font-medium">
                      {selectedEvent.message}
                    </div>
                  </div>

                  {/* Highlight Card: Target Product & Entity Information */}
                  {(selectedEvent.targetName || selectedEvent.targetCode || selectedEvent.aggregateId) && (
                    <div className="p-4 rounded-xl bg-gradient-to-r from-emerald-50/90 via-blue-50/70 to-slate-50 border border-emerald-200/90 space-y-3 shadow-2xs">
                      <div className="flex items-center justify-between">
                        <div className="flex items-center gap-1.5">
                          <span className="text-base">
                            {selectedEvent.aggregateType === 'ORDER' || selectedEvent.type === 'Order'
                              ? '📦'
                              : selectedEvent.aggregateType === 'AUCTION' || selectedEvent.type === 'Auction'
                              ? '🔨'
                              : selectedEvent.aggregateType === 'PRODUCT' || selectedEvent.type === 'Product'
                              ? '🏷️'
                              : selectedEvent.aggregateType === 'SKU'
                              ? '📦'
                              : selectedEvent.aggregateType === 'NOTIFICATION' || (selectedEvent.type as string) === 'Notification'
                              ? '🔔'
                              : selectedEvent.aggregateType === 'USER' || selectedEvent.type === 'User'
                              ? '👤'
                              : '📌'}
                          </span>
                          <span className="text-[11px] font-extrabold uppercase tracking-wider text-emerald-950">
                            Mặt hàng & Thực thể liên quan
                          </span>
                        </div>
                        <span className="px-2 py-0.5 rounded text-[10.5px] font-bold bg-white text-emerald-800 border border-emerald-200 shadow-2xs">
                          {selectedEvent.aggregateType || selectedEvent.type}
                        </span>
                      </div>

                      {/* Product / Item Name */}
                      {selectedEvent.targetName && (
                        <div className="bg-white p-3 rounded-lg border border-emerald-100 shadow-2xs">
                          <span className="text-[10px] font-bold text-gray-400 uppercase block mb-0.5">
                            Tên sản phẩm / Mặt hàng
                          </span>
                          <strong className="text-sm font-black text-slate-900 leading-tight block">
                            {selectedEvent.targetName}
                          </strong>
                        </div>
                      )}

                      {/* Codes: Order Code / Target Code & UUID */}
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
                        {selectedEvent.targetCode && (
                          <div className="bg-white p-2.5 rounded-lg border border-emerald-100 flex flex-col justify-between">
                            <span className="text-[10px] font-bold text-gray-400 uppercase block">
                              {selectedEvent.aggregateType === 'ORDER' || selectedEvent.type === 'Order'
                                ? 'Mã đơn hàng'
                                : selectedEvent.aggregateType === 'AUCTION' || selectedEvent.type === 'Auction'
                                ? 'Mã đấu giá'
                                : selectedEvent.aggregateType === 'SKU'
                                ? 'Mã SKU'
                                : 'Mã tham chiếu'}
                            </span>
                            <div className="flex items-center justify-between gap-1 mt-0.5">
                              <span className="font-mono text-xs font-black text-blue-900 select-all">
                                {selectedEvent.targetCode}
                              </span>
                              <button
                                type="button"
                                onClick={async () => {
                                  if (selectedEvent.targetCode) {
                                    await navigator.clipboard.writeText(selectedEvent.targetCode);
                                    notify(`Đã sao chép: ${selectedEvent.targetCode}`);
                                  }
                                }}
                                className="text-[10px] text-blue-600 hover:text-blue-800 font-bold cursor-pointer"
                              >
                                Sao chép
                              </button>
                            </div>
                          </div>
                        )}

                        {selectedEvent.aggregateId && (
                          <div className="bg-white p-2.5 rounded-lg border border-emerald-100 flex flex-col justify-between">
                            <span className="text-[10px] font-bold text-gray-400 uppercase block">
                              Mã UUID hệ thống
                            </span>
                            <div className="flex items-center justify-between gap-1 mt-0.5">
                              <span className="font-mono text-[11px] font-semibold text-slate-600 truncate select-all" title={selectedEvent.aggregateId}>
                                {selectedEvent.aggregateId.length > 14
                                  ? `${selectedEvent.aggregateId.slice(0, 8)}...${selectedEvent.aggregateId.slice(-4)}`
                                  : selectedEvent.aggregateId}
                              </span>
                              <button
                                type="button"
                                onClick={async () => {
                                  if (selectedEvent.aggregateId) {
                                    await navigator.clipboard.writeText(selectedEvent.aggregateId);
                                    notify(`Đã sao chép: ${selectedEvent.aggregateId}`);
                                  }
                                }}
                                className="text-[10px] text-slate-500 hover:text-slate-800 font-bold cursor-pointer"
                              >
                                Sao chép
                              </button>
                            </div>
                          </div>
                        )}
                      </div>

                      {/* Quick Navigation Button */}
                      {(selectedEvent.aggregateType === 'ORDER' || selectedEvent.type === 'Order') && (
                        <a
                          href={`/support/orders?search=${encodeURIComponent(selectedEvent.targetCode || selectedEvent.aggregateId || '')}`}
                          className="w-full flex items-center justify-center gap-1.5 py-2 px-3 bg-[#0d684b] hover:bg-[#0a523b] text-white rounded-lg text-xs font-bold transition-colors shadow-2xs"
                        >
                          <Icon name="search" size={13} />
                          <span>Tra cứu đơn hàng {selectedEvent.targetCode || ''} trong Cổng Support →</span>
                        </a>
                      )}
                      {(selectedEvent.aggregateType === 'AUCTION' || selectedEvent.type === 'Auction') && (
                        <a
                          href={`/support/auctions?search=${encodeURIComponent(selectedEvent.targetCode || selectedEvent.aggregateId || '')}`}
                          className="w-full flex items-center justify-center gap-1.5 py-2 px-3 bg-amber-600 hover:bg-amber-700 text-white rounded-lg text-xs font-bold transition-colors shadow-2xs"
                        >
                          <Icon name="search" size={13} />
                          <span>Tra cứu phiên đấu giá {selectedEvent.targetCode || ''} trong Cổng Support →</span>
                        </a>
                      )}
                    </div>
                  )}

                  {/* Metadata Grid */}
                  <div className="grid grid-cols-2 gap-3">
                    <div className="p-3 rounded-lg border border-gray-100 bg-gray-50/50">
                      <span className="text-[10px] font-bold text-gray-400 uppercase block">Thời gian diễn ra</span>
                      <strong className="text-slate-800 font-mono text-xs">{selectedEvent.time}</strong>
                    </div>

                    <div className="p-3 rounded-lg border border-gray-100 bg-gray-50/50">
                      <span className="text-[10px] font-bold text-gray-400 uppercase block">Người thực hiện (Operator)</span>
                      <div className="flex items-center gap-1.5 mt-0.5">
                        <strong className="text-slate-800 font-semibold">{selectedEvent.operator}</strong>
                        <span className="px-1.5 py-0.2 rounded bg-slate-200 text-slate-700 font-mono text-[10px] font-bold">
                          {selectedEvent.operatorRole ?? 'SYSTEM'}
                        </span>
                      </div>
                    </div>

                    <div className="p-3 rounded-lg border border-gray-100 bg-gray-50/50">
                      <span className="text-[10px] font-bold text-gray-400 uppercase block">Nguồn phát sinh (Source)</span>
                      <strong className="text-slate-800 font-mono text-xs">{selectedEvent.source}</strong>
                    </div>

                    <div className="p-3 rounded-lg border border-gray-100 bg-gray-50/50">
                      <span className="text-[10px] font-bold text-gray-400 uppercase block">Thực thể (Type)</span>
                      <strong className="text-slate-800 text-xs">{selectedEvent.type}</strong>
                    </div>
                  </div>

                  {/* Correlation ID & Audit Checksum */}
                  <div className="space-y-2 p-3.5 rounded-xl border border-gray-200 bg-white">
                    <div className="flex items-center justify-between">
                      <span className="text-[10px] font-bold text-gray-400 uppercase">Correlation / Trace ID</span>
                      <span className="font-mono text-[11px] text-slate-700">{selectedEvent.correlationId}</span>
                    </div>
                    <div className="flex items-center justify-between pt-2 border-t border-gray-100">
                      <span className="text-[10px] font-bold text-gray-400 uppercase">SHA-256 Checksum (Kiểm toán)</span>
                      <span className="font-mono text-[10px] text-slate-500 truncate max-w-[280px]" title={selectedEvent.checksumSha256}>
                        {selectedEvent.checksumSha256}
                      </span>
                    </div>
                  </div>

                  {/* Payload JSON Viewer (SRS accurately reflects content of published event message) */}
                  <div className="space-y-2">
                    <div className="flex items-center justify-between">
                      <span className="text-[11px] font-extrabold uppercase text-slate-700 tracking-wider">
                        Event Message Payload (JSON)
                      </span>
                      <button
                        type="button"
                        onClick={handleCopyJson}
                        className="flex items-center gap-1 px-2.5 py-1 rounded bg-slate-100 hover:bg-slate-200 text-slate-700 text-[11px] font-bold transition-colors cursor-pointer"
                      >
                        <Icon name={copied ? 'check' : 'tag'} size={12} />
                        <span>{copied ? 'Đã sao chép' : 'Sao chép JSON'}</span>
                      </button>
                    </div>
                    <pre className="p-3.5 bg-slate-900 text-emerald-400 rounded-xl font-mono text-[11px] leading-relaxed overflow-x-auto max-h-[320px] shadow-inner">
                      {JSON.stringify(selectedEvent.payload, null, 2)}
                    </pre>
                  </div>
                </>
              )}
            </div>

            {/* Drawer Footer */}
            <div className="px-5 py-3 border-t border-gray-200 flex justify-end bg-gray-50">
              <button
                type="button"
                onClick={() => setSelectedEvent(null)}
                className="px-4 py-2 rounded-lg bg-slate-800 hover:bg-slate-900 text-white text-xs font-bold cursor-pointer transition-colors"
              >
                Đóng
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
