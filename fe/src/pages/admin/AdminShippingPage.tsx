import { Pagination } from '../../components/ui/Pagination';
import { Link } from '../../components/ui/RouterShim';
import { AdminRowAction } from '../../components/shared/AdminRowAction';
import { AdminSummaryCards } from '../../components/shared/AdminSummaryCards';
import { useEffect, useState, useMemo, useRef } from 'react';
import { toast } from 'sonner';
import { Icon } from '../../components/common/primitives';
import {
  adminService,
  type AdminShipmentItem,
  type AdminShippingStats,
} from '../../services/admin.service';

// Fallback initial data in case the server is starting or has no seed data yet
const fallbackShipments: AdminShipmentItem[] = [
  {
    id: '9b1deb4d-3b7d-4bad-9bdd-2b0d7b3dcb61',
    shipmentId: '9b1deb4d-3b7d-4bad-9bdd-2b0d7b3dcb61',
    shipmentCode: 'SHP-9882341',
    trackingCode: 'VTP-SECURE-9882341',
    trackingNumber: 'VTP-SECURE-9882341',
    orderId: 'a1b2c3d4-e5f6-7a8b-9c0d-1e2f3a4b5c6d',
    orderCode: 'ORD-4491',
    orderPrice: '310,550,000 đ',
    carrier: 'Viettel Post Secure',
    carrierCode: 'VTP',
    serviceType: 'Viettel Post Bảo hiểm đặc biệt',
    senderName: 'Nexus Technology Store',
    senderLocation: 'Hà Nội',
    senderUserId: 'f1e2d3c4-b5a6-9788-1122-334455667788',
    recipientName: 'Trần Thu Hà',
    recipientAddress: 'Hà Nội, Quận Ba Đình',
    recipientPhone: '0912-xxx-345',
    weight: '1.2 kg',
    status: 'DELIVERING',
    rawStatus: 'IN_TRANSIT',
    shippingFee: 35000,
    productName: 'Rolex Submariner Date 126610LN',
    skuCode: 'SKU-RLX-SUB-2024',
    failureReason: null,
    createdAt: '2026-11-08T08:00:00Z',
    updatedAt: '2026-11-08T10:31:00Z',
    history: [
      {
        id: 'h1a1b1c1-1111-4aaa-bbbb-ccccddddeee1',
        historyId: 'h1a1b1c1-1111-4aaa-bbbb-ccccddddeee1',
        time: '10:31 SA',
        event: 'Đã giao thành công đến người nhận',
        location: 'Hà Nội, Ba Đình',
        status: 'DELIVERED',
        eventKey: 'ShipmentDelivered',
        occurredAt: '2026-11-08T10:31:00Z',
      },
      {
        id: 'h1a1b1c1-1111-4aaa-bbbb-ccccddddeee2',
        historyId: 'h1a1b1c1-1111-4aaa-bbbb-ccccddddeee2',
        time: '09:12 SA',
        event: 'Nhân viên giao đang trên đường phát',
        location: 'Hoàn Kiếm, Hà Nội',
        status: 'DELIVERING',
        eventKey: 'ShipmentOutForDelivery',
        occurredAt: '2026-11-08T09:12:00Z',
      },
      {
        id: 'h1a1b1c1-1111-4aaa-bbbb-ccccddddeee3',
        historyId: 'h1a1b1c1-1111-4aaa-bbbb-ccccddddeee3',
        time: '08:45 SA',
        event: 'Đã lấy hàng tại bưu cục trung chuyển',
        location: 'Bưu cục VTP Mỹ Đình',
        status: 'PICKED_UP',
        eventKey: 'ShipmentPickedUp',
        occurredAt: '2026-11-08T08:45:00Z',
      },
      {
        id: 'h1a1b1c1-1111-4aaa-bbbb-ccccddddeee4',
        historyId: 'h1a1b1c1-1111-4aaa-bbbb-ccccddddeee4',
        time: 'Hôm qua 19:20',
        event: 'Đang vận chuyển liên tỉnh',
        location: 'Bắc Ninh → Hà Nội',
        status: 'IN_TRANSIT',
        eventKey: 'ShipmentInTransit',
        occurredAt: '2026-11-07T19:20:00Z',
      },
    ],
  },
  {
    id: '9b1deb4d-3b7d-4bad-9bdd-2b0d7b3dcb62',
    shipmentId: '9b1deb4d-3b7d-4bad-9bdd-2b0d7b3dcb62',
    shipmentCode: 'SHP-4412001',
    trackingCode: 'VNP-SECURE-4412',
    trackingNumber: 'VNP-SECURE-4412',
    orderId: 'a1b2c3d4-e5f6-7a8b-9c0d-1e2f3a4b5c6e',
    orderCode: 'ORD-4412',
    orderPrice: '84,200,000 đ',
    carrier: 'VNPost Tốc hành đặc biệt',
    carrierCode: 'VNPOST',
    serviceType: 'VNPost Hỏa tốc',
    senderName: 'Artisan Camera Studio',
    senderLocation: 'TP.HCM',
    recipientName: 'Lê Hoàng Nam',
    recipientAddress: 'Thủ Đức, TP.HCM',
    recipientPhone: '0933-xxx-889',
    weight: '3.6 kg',
    status: 'TRANSIT',
    rawStatus: 'IN_TRANSIT',
    shippingFee: 42000,
    productName: 'Leica M11 Black Paint Edition',
    skuCode: 'SKU-LEICA-M11',
    failureReason: null,
    createdAt: '2026-11-08T07:15:00Z',
    updatedAt: '2026-11-08T09:30:00Z',
    history: [
      {
        id: 'h2a1b1c1-1111-4aaa-bbbb-ccccddddeee1',
        historyId: 'h2a1b1c1-1111-4aaa-bbbb-ccccddddeee1',
        time: '09:30 SA',
        event: 'Đang vận chuyển đến trạm trung chuyển Thủ Đức',
        location: 'Trạm trung chuyển Tân Bình, TP.HCM',
        status: 'IN_TRANSIT',
        eventKey: 'ShipmentInTransit',
        occurredAt: '2026-11-08T09:30:00Z',
      },
    ],
  },
  {
    id: '9b1deb4d-3b7d-4bad-9bdd-2b0d7b3dcb63',
    shipmentId: '9b1deb4d-3b7d-4bad-9bdd-2b0d7b3dcb63',
    shipmentCode: 'SHP-8821002',
    trackingCode: 'GHTK-8821-DN',
    trackingNumber: 'GHTK-8821-DN',
    orderId: 'a1b2c3d4-e5f6-7a8b-9c0d-1e2f3a4b5c6f',
    orderCode: 'ORD-8821',
    orderPrice: '19,500,000 đ',
    carrier: 'Giao hàng tiết kiệm',
    carrierCode: 'GHTK',
    serviceType: 'GHTK Tiết kiệm',
    senderName: 'Lean Thanh Mobile',
    senderLocation: 'Đà Nẵng',
    recipientName: 'Bùi Hồng Trung Quốc',
    recipientAddress: 'Đà Nẵng Trung Quốc',
    recipientPhone: '0977-xxx-112',
    weight: '0.9 kg',
    status: 'FAILED',
    rawStatus: 'FAILED',
    shippingFee: 28000,
    productName: 'iPhone 15 Pro Max 256GB',
    skuCode: 'SKU-IP15PM-256',
    failureReason: 'Không liên lạc được người nhận sau 3 lần gọi',
    createdAt: '2026-11-07T14:00:00Z',
    updatedAt: '2026-11-08T11:00:00Z',
    history: [
      {
        id: 'h3a1b1c1-1111-4aaa-bbbb-ccccddddeee1',
        historyId: 'h3a1b1c1-1111-4aaa-bbbb-ccccddddeee1',
        time: '11:00 SA',
        event: 'Giao hàng không thành công: Thuê bao không nhấc máy',
        location: 'Bưu cục Đà Nẵng Hải Châu',
        status: 'FAILED',
        eventKey: 'ShipmentFailed',
        occurredAt: '2026-11-08T11:00:00Z',
      },
    ],
  },
  {
    id: '9b1deb4d-3b7d-4bad-9bdd-2b0d7b3dcb64',
    shipmentId: '9b1deb4d-3b7d-4bad-9bdd-2b0d7b3dcb64',
    shipmentCode: 'SHP-0291003',
    trackingCode: 'VTP-DAN-0291',
    trackingNumber: 'VTP-DAN-0291',
    orderId: 'a1b2c3d4-e5f6-7a8b-9c0d-1e2f3a4b5c70',
    orderCode: 'ORD-0291',
    orderPrice: '45,000,000 đ',
    carrier: 'VTP Express',
    carrierCode: 'VTP',
    serviceType: 'Viettel Post Express',
    senderName: 'SkyWatch Việt Nam',
    senderLocation: 'Hà Nội',
    recipientName: 'Phan Thị Lan',
    recipientAddress: 'Hà Nội, Hoàn Kiếm',
    recipientPhone: '0988-xxx-901',
    weight: '4.8 kg',
    status: 'RETURNED',
    rawStatus: 'RETURNED',
    shippingFee: 65000,
    productName: 'Omega Seamaster Aqua Terra 150M',
    skuCode: 'SKU-OMG-AT-150',
    failureReason: 'Khách hàng từ chối nhận hàng do thay đổi lịch trình',
    createdAt: '2026-11-06T10:00:00Z',
    updatedAt: '2026-11-08T08:00:00Z',
    history: [
      {
        id: 'h4a1b1c1-1111-4aaa-bbbb-ccccddddeee1',
        historyId: 'h4a1b1c1-1111-4aaa-bbbb-ccccddddeee1',
        time: '08:00 SA',
        event: 'Đã hoàn về kho gửi thành công',
        location: 'Kho Hoàn Kiếm, Hà Nội',
        status: 'RETURNED',
        eventKey: 'ShipmentReturned',
        occurredAt: '2026-11-08T08:00:00Z',
      },
    ],
  },
  {
    id: '9b1deb4d-3b7d-4bad-9bdd-2b0d7b3dcb65',
    shipmentId: '9b1deb4d-3b7d-4bad-9bdd-2b0d7b3dcb65',
    shipmentCode: 'SHP-0091004',
    trackingCode: 'VTP-HN-0091',
    trackingNumber: 'VTP-HN-0091',
    orderId: 'a1b2c3d4-e5f6-7a8b-9c0d-1e2f3a4b5c71',
    orderCode: 'ORD-0091',
    orderPrice: '12,800,000 đ',
    carrier: 'Viettel Post',
    carrierCode: 'VTP',
    serviceType: 'Viettel Post Tiêu chuẩn',
    senderName: 'Lotteria Global',
    senderLocation: 'Hà Nội',
    recipientName: 'Bùi Đức Nam',
    recipientAddress: 'Vĩnh Phúc',
    recipientPhone: '0961-xxx-234',
    weight: '2.1 kg',
    status: 'DELIVERING',
    rawStatus: 'IN_TRANSIT',
    shippingFee: 30000,
    productName: 'Máy ảnh Sony Alpha A7 III Body',
    skuCode: 'SKU-SNY-A7M3',
    failureReason: null,
    createdAt: '2026-11-07T16:00:00Z',
    updatedAt: '2026-11-08T09:00:00Z',
  },
  {
    id: '9b1deb4d-3b7d-4bad-9bdd-2b0d7b3dcb66',
    shipmentId: '9b1deb4d-3b7d-4bad-9bdd-2b0d7b3dcb66',
    shipmentCode: 'SHP-0071005',
    trackingCode: 'VTP-SHC-0071',
    trackingNumber: 'VTP-SHC-0071',
    orderId: 'a1b2c3d4-e5f6-7a8b-9c0d-1e2f3a4b5c72',
    orderCode: 'ORD-0071',
    orderPrice: '28,900,000 đ',
    carrier: 'Viettel Post',
    carrierCode: 'VTP',
    serviceType: 'Viettel Post Tiêu chuẩn',
    senderName: 'XPhone VN',
    senderLocation: 'TP.HCM',
    recipientName: 'Trương Minh Bảo',
    recipientAddress: 'Hậu Giang',
    recipientPhone: '0945-xxx-789',
    weight: '1.4 kg',
    status: 'DONE',
    rawStatus: 'DELIVERED',
    shippingFee: 38000,
    productName: 'MacBook Air M2 16GB/256GB Midnight',
    skuCode: 'SKU-MBA-M2-MDN',
    failureReason: null,
    createdAt: '2026-11-05T09:00:00Z',
    updatedAt: '2026-11-07T15:30:00Z',
  },
];

function ShipStatusBadge({ status }: { status: AdminShipmentItem['status'] }) {
  const cfg = {
    DELIVERING: { label: 'Đang giao hàng', cls: 'bg-blue-50 text-blue-700 border-blue-200', dot: 'bg-blue-500 animate-pulse' },
    TRANSIT: { label: 'Đang vận chuyển', cls: 'bg-emerald-50 text-emerald-700 border-emerald-200', dot: 'bg-emerald-500 animate-pulse' },
    FAILED: { label: 'Giao hàng THẤT BẠI', cls: 'bg-rose-50 text-rose-600 border-rose-200', dot: 'bg-rose-500' },
    RETURNED: { label: 'Đã hoàn về kho', cls: 'bg-amber-50 text-amber-700 border-amber-200', dot: 'bg-amber-500' },
    DONE: { label: 'Đã giao thành công', cls: 'bg-gray-100 text-gray-600 border-gray-200', dot: 'bg-gray-400' },
  };
  const c = cfg[status] || cfg.TRANSIT;
  return (
    <span className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-semibold border ${c.cls}`}>
      <span className={`w-1.5 h-1.5 rounded-full shrink-0 ${c.dot}`} />
      {c.label}
    </span>
  );
}

const SHIPMENT_PAGE_SIZE = 10;

export function AdminShippingPage({ initialShipmentId }: { initialShipmentId?: string }) {
  const [shipments, setShipments] = useState<AdminShipmentItem[]>([]);
  const [stats, setStats] = useState<AdminShippingStats | null>(null);
  const [statsError, setStatsError] = useState('');

  const [selectedId, setSelectedId] = useState(initialShipmentId ?? '');
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('Tất cả');
  const [carrierFilter, setCarrierFilter] = useState('Tất cả');
  const [page, setPage] = useState(1);
  const [totalItems, setTotalItems] = useState(0);
  const [loading, setLoading] = useState(true);
  const [loadedListKey, setLoadedListKey] = useState<string | null>(null);
  const listRequest = useRef(0);
  const listKey = JSON.stringify([search, statusFilter, carrierFilter, page]);
  const activeListKey = useRef(listKey);
  const canExport = !loading && loadedListKey === listKey && shipments.length > 0;

  // Modals state
  const [showOverrideModal, setShowOverrideModal] = useState(false);

  // Override modal fields
  const [overrideTargetStatus, setOverrideTargetStatus] = useState<string>('DELIVERED');
  const [overrideReason, setOverrideReason] = useState<string>('');
  const [overrideLocation, setOverrideLocation] = useState<string>('Trung tâm điều hành sàn (Hà Nội Hub)');
  const [overriding, setOverriding] = useState(false);

  // Fetch stats and shipments from backend
  const loadData = async () => {
    if (listKey !== activeListKey.current) return;
    const request = ++listRequest.current;
    try {
      setLoading(true);
      setLoadedListKey(null);
      const [statsData, listData] = await Promise.allSettled([
        adminService.getShippingStats(),
        adminService.listShipments({
          search: search.trim() || undefined,
          carrier: carrierFilter !== 'Tất cả' ? carrierFilter : undefined,
          status: statusFilter !== 'Tất cả' ? statusFilter : undefined,
          page,
          pageSize: SHIPMENT_PAGE_SIZE,
        }),
      ]);

      if (request !== listRequest.current) return;
      if (statsData.status === 'fulfilled') {
        setStats(statsData.value);
        setStatsError('');
      } else {
        setStatsError('Không thể tải thống kê vận chuyển.');
      }
      if (listData.status === 'fulfilled') {
        setShipments((prev) => {
          const prevMap = new Map(prev.map((p) => [p.id, p]));
          return listData.value.items.map((item) => {
            const existing = prevMap.get(item.id);
            return existing?.history?.length ? { ...item, history: existing.history } : item;
          });
        });
        setTotalItems(listData.value.totalItems);
        setLoadedListKey(listKey);
        if (!listData.value.items.some((s) => s.id === selectedId)) {
          setSelectedId(listData.value.items[0]?.id ?? '');
        }
      }
    } catch {
      // Keep existing data gracefully
    } finally {
      if (request === listRequest.current) setLoading(false);
    }
  };

  useEffect(() => {
    activeListKey.current = listKey;
    loadData();
  }, [search, statusFilter, carrierFilter, page]);

  const selected = useMemo(() => {
    return shipments.find((s) => s.id === selectedId) ?? shipments[0] ?? null;
  }, [shipments, selectedId]);

  const currentDisplayLocation = useMemo(() => {
    if (!selected) return 'Hà Nội';
    if (selected.history && selected.history.length > 0) {
      const locEv = selected.history.find((h) => h.location && h.location.trim());
      if (locEv && locEv.location) return locEv.location;
    }
    if (selected.currentLocation && selected.currentLocation.trim()) {
      return selected.currentLocation;
    }
    if (selected.status === 'DONE' && selected.recipientAddress) {
      return selected.recipientAddress;
    }
    return selected.senderLocation || 'Hà Nội';
  }, [selected]);

  const openOverrideModalFor = (ship: AdminShipmentItem) => {
    setSelectedId(ship.id);
    setOverrideTargetStatus(ship.rawStatus || 'DELIVERED');
    const loc =
      ship.currentLocation ||
      (ship.history && ship.history[0]?.location) ||
      ship.senderLocation ||
      'Trung tâm điều hành sàn (Hà Nội Hub)';
    setOverrideLocation(loc);
    setOverrideReason('');
    setShowOverrideModal(true);
  };

  // Fetch full details with tracking history if not present
  useEffect(() => {
    if (selected && (!selected.history || selected.history.length === 0)) {
      adminService
        .getShipmentDetail(selected.id)
        .then((detail) => {
          if (detail && detail.history) {
            setShipments((prev) =>
              prev.map((s) => (s.id === detail.id ? { ...s, history: detail.history } : s))
            );
          }
        })
        .catch(() => undefined);
    }
  }, [selected?.id]);

  // Export CSV handler
  const handleExport = () => {
    if (!canExport) return;
    const headers = [
      'Mã vận đơn',
      'Mã tracking',
      'Mã đơn hàng',
      'Người gửi',
      'Khu vực gửi',
      'Người nhận',
      'Số điện thoại nhận',
      'Địa chỉ nhận',
      'Đơn vị vận chuyển',
      'Khối lượng',
      'Trạng thái',
      'Ngày tạo',
    ];

    const escapeCsv = (val: unknown) => `"${String(val ?? '').replace(/"/g, '""')}"`;

    const rows = shipments.map((s) => [
      escapeCsv(s.shipmentCode),
      escapeCsv(s.trackingCode),
      escapeCsv(s.orderCode),
      escapeCsv(s.senderName),
      escapeCsv(s.senderLocation),
      escapeCsv(s.recipientName),
      escapeCsv(s.recipientPhone),
      escapeCsv(s.recipientAddress),
      escapeCsv(s.carrier),
      escapeCsv(s.weight),
      escapeCsv(s.rawStatus),
      escapeCsv(s.createdAt),
    ]);

    const csvContent = '\uFEFF' + [headers.join(','), ...rows.map((r) => r.join(','))].join('\r\n');
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.setAttribute('download', `nexus-van-chuyen-trang-${page}-${new Date().toISOString().slice(0, 10)}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
    toast.success(`Đã xuất ${shipments.length} lô hàng của trang ${page}.`);
  };

  // Manual override handler (SRS SHIPPING.MANUAL_OVERRIDE)
  const handleManualOverride = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selected) return;
    if (!overrideReason.trim() || overrideReason.trim().length < 5) {
      toast.error('Lý do ghi đè thủ công tối thiểu 5 ký tự để lưu vào Audit Log.');
      return;
    }
    try {
      setOverriding(true);
      const updated = await adminService.manualOverrideShipment(selected.id, {
        status: overrideTargetStatus,
        reason: overrideReason.trim(),
        location: overrideLocation.trim() || undefined,
      });
      toast.success(`Đã ghi đè trạng thái vận đơn sang ${overrideTargetStatus}.`);
      setShowOverrideModal(false);
      setOverrideReason('');
      
      // Update with latest shipment detail including status history
      const freshDetail = await adminService.getShipmentDetail(selected.id).catch(() => null);
      setShipments((prev) =>
        prev.map((s) => (s.id === selected.id ? (freshDetail || updated) : s))
      );
      await loadData();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Ghi đè trạng thái thất bại.');
    } finally {
      setOverriding(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* HEADER */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <div className="text-[11px] text-gray-400 font-medium">Thương mại &amp; Đấu giá &gt; Vận chuyển</div>
          <h1 className="text-xl font-black text-gray-900 tracking-tight mt-0.5">
            Quản lý &amp; Theo dõi vận chuyển lô hàng
          </h1>
          <p className="text-xs text-gray-500 mt-1">
            Kiểm soát lô hàng, xử lý vấn đề vận chuyển, xem định vị thực tế và theo dõi toàn bộ trạng thái giao hàng sàn từ điểm lấy đến điểm giao an toàn.
          </p>
        </div>
        <div className="flex items-center gap-2.5">
          <Link
            to="/admin/shipping/create"
            className="flex items-center gap-2 px-4 py-2 bg-[#059669] hover:bg-emerald-700 text-white text-xs font-bold rounded-xl shadow-sm shadow-emerald-950/20 transition-all cursor-pointer"
          >
            <span aria-hidden="true">+</span>
            <span>Tạo đơn vận chuyển</span>
          </Link>
        </div>
      </div>

      {/* 4 KPI CARDS */}
      {statsError && <div role="alert" className="flex items-center justify-between gap-3 rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-700"><span>{statsError}{stats ? ' Đang hiển thị số liệu từ lần tải thành công gần nhất.' : ''}</span><button type="button" disabled={loading} onClick={() => void loadData()} className="shrink-0 font-semibold underline disabled:opacity-50">Thử lại</button></div>}
      {!stats && !statsError && <div role="status" aria-label="Đang tải thống kê vận chuyển" className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">{[0,1,2,3].map(index => <div key={index} className="min-h-33 rounded-2xl border border-emerald-100 bg-emerald-50 p-5"><div className="h-3 w-32 rounded bg-emerald-100 motion-safe:animate-pulse" /><div className="mt-4 h-7 w-16 rounded bg-emerald-100 motion-safe:animate-pulse" /></div>)}</div>}
      {stats && <AdminSummaryCards items={[
          {
            label: 'LÔ ĐANG VẬN CHUYỂN',
            value: Number(stats.activeShipments).toLocaleString('vi-VN'),
            sub: stats.activeChange || undefined,
          },
          {
            label: 'GIAO HÀNG THÀNH CÔNG',
            value: Number(stats.deliveredCount).toLocaleString('vi-VN'),
            sub: `Hôm nay • ${stats.deliveredToday ?? 0} giao thành công`,
          },
          {
            label: 'VẤN ĐỀ VẬN CHUYỂN',
            value: Number(stats.issuesCount).toLocaleString('vi-VN'),
            sub: `${stats.issuesAttention ?? 0} lô cần chú ý xử lý`,
          },
          {
            label: 'TỶ LỆ THÀNH CÔNG',
            value: `${stats.successRate}%`,
            sub: stats.successRateChange || undefined,
          },
        ].map(card=>({key:card.label,label:card.label,value:card.value,detail:card.sub}))}/>}


      {/* MAIN 2-PANEL */}
      <div className="flex gap-5 items-start">
        {/* LEFT: SHIPMENT TABLE */}
        <div className="flex-1 min-w-0">
          {/* Search bar */}
          <div className="bg-white p-3.5 rounded-2xl border border-gray-200/80 shadow-xs mb-4 flex items-center gap-3">
            <div className="relative flex-1">
              <div className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400">
                <Icon name="search" size={14} />
              </div>
              <input
                value={search}
                onChange={e => { setSearch(e.target.value); setPage(1); }}
                placeholder="Tìm kiếm Mã vận đơn, người gửi, người nhận..."
                className="w-full pl-8 pr-4 py-2 bg-gray-50 border border-gray-200 rounded-xl text-xs text-gray-800 placeholder-gray-400 focus:outline-none focus:ring-2 focus:ring-emerald-500"
              />
            </div>
            <select
              value={statusFilter}
              onChange={e => { setStatusFilter(e.target.value); setPage(1); }}
              className="w-48 px-3 py-2 bg-gray-50 border border-gray-200 rounded-xl text-xs text-gray-700 font-medium focus:outline-none cursor-pointer"
            >
              <option value="Tất cả">Tất cả trạng thái</option>
              <option value="OVERRIDDEN">⚡ Đơn đã ghi đè (Admin Override)</option>
              <option value="Đang giao">Đang giao</option>
              <option value="Đang vận chuyển">Đang vận chuyển</option>
              <option value="Thất bại">Thất bại</option>
              <option value="Đã hoàn về kho">Đã hoàn về kho</option>
              <option value="Đã giao thành công">Đã giao thành công</option>
            </select>
            <select
              value={carrierFilter}
              onChange={e => { setCarrierFilter(e.target.value); setPage(1); }}
              className="w-32 px-3 py-2 bg-gray-50 border border-gray-200 rounded-xl text-xs text-gray-700 font-medium focus:outline-none cursor-pointer"
            >
              <option value="Tất cả">Tất cả carrier</option>
              <option value="GHN">GHN</option>
              <option value="GHTK">GHTK</option>
            </select>
          </div>

          <div className="bg-white rounded-2xl border border-gray-200/80 shadow-xs overflow-hidden">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 px-5 py-4">
              <h2 className="text-sm font-semibold text-slate-800">Danh sách vận chuyển</h2>
              <button
                type="button"
                onClick={handleExport}
                disabled={!canExport}
                className="inline-flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs font-semibold text-emerald-800 transition-colors hover:bg-emerald-100 disabled:cursor-not-allowed disabled:opacity-50"
              >
                <Icon name="external" size={14} />
                Xuất trang này (CSV)
              </button>
            </div>
            <table className="w-full text-xs border-collapse">
              <thead>
                <tr className="bg-gray-50/70 border-b border-gray-200/80 text-[10px] font-extrabold text-gray-500 uppercase tracking-wider">
                  <th className="py-3.5 px-4 text-left">MÃ VẬN ĐƠN / CARRIER</th>
                  <th className="py-3.5 px-4 text-left">NGƯỜI GỬI</th>
                  <th className="py-3.5 px-4 text-left">NGƯỜI NHẬN &amp; ĐỊA CHỈ</th>
                  <th className="py-3.5 px-4 text-left">KHỐI LƯỢNG</th>
                  <th className="py-3.5 px-4 text-left">TRẠNG THÁI</th>
                  <th className="py-3.5 px-4 text-left">Thao tác</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {shipments.map((ship) => (
                  <tr
                    key={ship.id}
                    onClick={() => setSelectedId(ship.id)}
                    className={`cursor-pointer transition-all ${
                      selectedId === ship.id
                        ? 'bg-emerald-50/60 ring-l-2 ring-emerald-500'
                        : 'hover:bg-gray-50/80'
                    } ${ship.status === 'FAILED' ? 'bg-rose-50/20' : ''}`}
                  >
                    <td className="py-3.5 px-4">
                      <div className="font-mono font-bold text-emerald-700 text-[11px]">
                        {ship.trackingCode}
                      </div>
                      <div className="flex items-center gap-1.5 text-[10px] text-gray-400 mt-0.5">
                        <span>{ship.carrier}</span>
                        {ship.currentLocation && (
                          <>
                            <span>•</span>
                            <span className="text-gray-600 font-medium truncate max-w-[140px]" title={ship.currentLocation}>
                              📍 {ship.currentLocation}
                            </span>
                          </>
                        )}
                      </div>
                    </td>
                    <td className="py-3.5 px-4">
                      <div className="font-semibold text-gray-900">{ship.senderName}</div>
                      <div className="text-[10px] text-gray-400">{ship.senderLocation}</div>
                    </td>
                    <td className="py-3.5 px-4">
                      <div className="font-semibold text-gray-900">{ship.recipientName}</div>
                      <div className="text-[10px] text-gray-400 max-w-[200px] truncate">
                        {ship.recipientAddress}
                      </div>
                    </td>
                    <td className="py-3.5 px-4 font-medium text-gray-700">{ship.weight}</td>
                    <td className="py-3.5 px-4">
                      <ShipStatusBadge status={ship.status} />
                    </td>
                    <td className="py-3.5 px-4 text-left align-middle">
                      <div className="flex items-center gap-2" onClick={event => event.stopPropagation()}>
                        <AdminRowAction action="view" label={`Xem vận đơn ${ship.trackingCode}`} onClick={() => setSelectedId(ship.id)} />
                        <AdminRowAction action="edit" label={`Ghi đè trạng thái vận đơn ${ship.trackingCode}`} onClick={() => openOverrideModalFor(ship)} />
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>

            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-gray-200/80 bg-gray-50/60 px-6 py-3 text-xs text-gray-500">
              <span>
                Tổng <strong>{totalItems.toLocaleString('vi-VN')}</strong> lô hàng
              </span>
              <Pagination page={page} totalPages={Math.ceil(totalItems / SHIPMENT_PAGE_SIZE)} onPageChange={setPage} disabled={loading} />
            </div>
          </div>
        </div>

        {/* RIGHT: DETAIL PANEL */}
        <div className="w-[340px] shrink-0">
          {selected ? (
            <div className="bg-white rounded-2xl border border-gray-200/80 shadow-xs p-5 space-y-4">
              {/* Header */}
              <div>
                <div className="flex items-center justify-between mb-2">
                  <div className="text-[10px] font-bold text-gray-400 uppercase tracking-wider">
                    VẬN ĐƠN ĐANG THEO DÕI
                  </div>
                </div>
                <div className="font-mono font-bold text-sm text-gray-900 tracking-tight">
                  {selected.trackingCode}
                </div>
                <div className="text-[11px] text-gray-400 mt-0.5">
                  {selected.carrier}
                </div>
                <div className="mt-2.5 flex items-center justify-between">
                  <ShipStatusBadge status={selected.status} />
                  {selected.failureReason && (
                    <span className="text-[10px] text-rose-500 font-medium truncate max-w-[130px]" title={selected.failureReason}>
                      {selected.failureReason}
                    </span>
                  )}
                </div>
              </div>

              {/* Product box */}
              <div className="bg-gray-50/70 border border-gray-100 rounded-xl p-3 flex items-start gap-3">
                <div className="w-12 h-12 rounded-xl bg-white border border-gray-200 overflow-hidden shrink-0 shadow-2xs flex items-center justify-center">
                  <img
                    src={
                      selected.productImage ||
                      (selected.productName?.toLowerCase().includes('gucci')
                        ? 'https://res.cloudinary.com/ni3gpjgl/image/upload/v1793606848/nexus/products/83f0ff0c-1659-4bd6-a9b9-6feec5bf4f2e.jpg'
                        : selected.productName?.toLowerCase().includes('rolex') || selected.productName?.toLowerCase().includes('rollex')
                        ? 'https://res.cloudinary.com/ni3gpjgl/image/upload/v1793184966/nexus/products/a3871f60-307f-413e-8aad-c84e0926d85b.jpg'
                        : selected.productName?.toLowerCase().includes('leica') || selected.productName?.toLowerCase().includes('camera') || selected.productName?.toLowerCase().includes('sony')
                        ? 'https://images.unsplash.com/photo-1516035069371-29a1b244cc32?auto=format&fit=crop&w=240&q=80'
                        : selected.productName?.toLowerCase().includes('iphone') || selected.productName?.toLowerCase().includes('macbook')
                        ? 'https://images.unsplash.com/photo-1592750475338-74b7b21085ab?auto=format&fit=crop&w=240&q=80'
                        : 'https://images.unsplash.com/photo-1523275335684-37898b6baf30?auto=format&fit=crop&w=240&q=80')
                    }
                    alt={selected.productName || 'Sản phẩm'}
                    className="w-full h-full object-cover"
                    onError={(e) => {
                      (e.currentTarget as HTMLImageElement).src =
                        'https://images.unsplash.com/photo-1523275335684-37898b6baf30?auto=format&fit=crop&w=240&q=80';
                    }}
                  />
                </div>
                <div className="flex-1 min-w-0">
                  <div className="font-bold text-gray-900 text-xs truncate">
                    {selected.productName || 'Rolex Submariner Date 126610LN'}
                  </div>
                  <div className="text-[10.5px] text-gray-400 mt-0.5">
                    #{selected.orderCode.replace(/^#/, '')}
                  </div>
                  <div className="font-black text-sm text-gray-900 mt-1">
                    {selected.orderPrice || '310,550,000 đ'}
                  </div>
                </div>
              </div>

              {/* Recipient section */}
              <div className="flex items-start justify-between gap-3 pt-1">
                <div className="flex-1 min-w-0">
                  <div className="text-[10px] text-gray-400 uppercase font-bold tracking-wider mb-1">
                    NGƯỜI NHẬN
                  </div>
                  <div className="font-bold text-gray-900 text-xs">
                    {selected.recipientName}
                  </div>
                  <div className="text-[11px] text-gray-500 mt-0.5 line-clamp-2">
                    {selected.recipientAddress}
                  </div>
                  <div className="text-[10.5px] text-gray-400 mt-1">
                    SĐT: {selected.recipientPhone}
                  </div>
                </div>
                <div className="w-8 h-8 rounded-full bg-emerald-100 text-emerald-700 font-bold text-xs flex items-center justify-center shrink-0">
                  {selected.recipientName ? selected.recipientName.slice(0, 2).toUpperCase() : 'KH'}
                </div>
              </div>

              {/* Map visual */}
              <div className="h-[140px] bg-[#e6f7f2] rounded-xl relative overflow-hidden flex items-center justify-center border border-emerald-100/60">
                <svg viewBox="0 0 320 140" className="absolute inset-0 w-full h-full opacity-35" fill="none">
                  <rect x="25" y="25" width="85" height="3" rx="1.5" fill="#10b981" />
                  <rect x="65" y="15" width="3" height="70" rx="1.5" fill="#10b981" />
                  <rect x="35" y="65" width="95" height="3" rx="1.5" fill="#10b981" />
                  <rect x="150" y="35" width="90" height="3" rx="1.5" fill="#10b981" />
                  <rect x="180" y="10" width="3" height="60" rx="1.5" fill="#10b981" />
                  <rect x="135" y="85" width="115" height="3" rx="1.5" fill="#10b981" />
                  <rect x="200" y="55" width="3" height="70" rx="1.5" fill="#10b981" />
                  <rect x="70" y="105" width="110" height="3" rx="1.5" fill="#10b981" />
                </svg>
                <div className="relative flex flex-col items-center z-10 px-3 text-center">
                  <div className="w-8 h-8 bg-rose-500 rounded-full border-2 border-white shadow-md flex items-center justify-center animate-bounce">
                    <svg className="w-3.5 h-3.5 text-white" fill="currentColor" viewBox="0 0 24 24">
                      <path d="M12 2C8.13 2 5 5.13 5 9c0 5.25 7 13 7 13s7-7.75 7-13c0-3.87-3.13-7-7-7zm0 9.5c-1.38 0-2.5-1.12-2.5-2.5s1.12-2.5 2.5-2.5 2.5 1.12 2.5 2.5-1.12 2.5-2.5 2.5z" />
                    </svg>
                  </div>
                  <div
                    className="mt-1.5 bg-white text-[11px] font-bold text-gray-900 px-3 py-0.5 rounded-full shadow-xs border border-gray-100 max-w-[260px] truncate"
                    title={currentDisplayLocation}
                  >
                    📍 {currentDisplayLocation}
                  </div>
                </div>
              </div>

              {/* Timeline */}
              <div className="pt-2 border-t border-gray-100">
                <div className="flex items-center justify-between mb-3">
                  <div className="text-xs font-black text-gray-900">Lịch sử vận chuyển</div>
                  <span className="text-[10px] text-gray-400">
                    {selected.history?.length ?? 0} sự kiện
                  </span>
                </div>
                <div className="space-y-3 relative max-h-[220px] overflow-y-auto pr-1">
                  <div className="absolute left-[11px] top-0 bottom-0 w-px bg-gray-200" />
                  {(selected.history && selected.history.length > 0
                    ? selected.history
                    : [
                        {
                          id: 'h-now',
                          historyId: 'h-now',
                          time: 'Hôm nay',
                          event: 'Đang lưu chuyển trong mạng lưới vận chuyển sàn',
                          location: selected.senderLocation || 'Hà Nội',
                          status: selected.rawStatus,
                          eventKey: 'current',
                          occurredAt: selected.updatedAt,
                        },
                      ]
                  ).map((ev, i) => {
                    const isOverride = ev.event?.includes('[Admin Manual Override]');
                    return (
                      <div key={ev.id || i} className="flex items-start gap-3 relative z-10">
                        <div
                          className={`w-[22px] h-[22px] rounded-full border-2 flex items-center justify-center shrink-0 mt-0.5 ${
                            isOverride
                              ? 'bg-rose-500 border-rose-600 text-white shadow-xs'
                              : i === 0
                              ? 'bg-emerald-500 border-emerald-600'
                              : 'bg-white border-gray-300'
                          }`}
                        >
                          {isOverride ? (
                            <span className="text-[10px] font-black">!</span>
                          ) : i === 0 ? (
                            <svg className="w-3 h-3 text-white" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={3} d="M5 13l4 4L19 7" />
                            </svg>
                          ) : null}
                        </div>
                        <div className="flex-1">
                          {isOverride ? (
                            <div className="bg-rose-50/70 border border-rose-200/60 rounded-lg p-2 mb-0.5">
                              <span className="inline-block text-[9px] font-black uppercase tracking-wider px-1.5 py-0.5 rounded bg-rose-100 text-rose-700 mb-1">
                                Admin Manual Override
                              </span>
                              <div className="text-xs font-bold text-rose-900 leading-snug">
                                {ev.event.replace('[Admin Manual Override]', '').trim()}
                              </div>
                            </div>
                          ) : (
                            <div className={`text-xs font-semibold ${i === 0 ? 'text-emerald-700' : 'text-gray-700'}`}>
                              {ev.event}
                            </div>
                          )}
                          <div className="text-[10.5px] text-gray-400 mt-0.5">
                            {ev.location} • {ev.time}
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>
          ) : (
            <div className="bg-white rounded-2xl border border-gray-200/80 shadow-xs p-8 flex flex-col items-center gap-3 text-center">
              <div className="w-12 h-12 rounded-full bg-gray-100 flex items-center justify-center text-gray-400">
                <Icon name="truck" size={22} />
              </div>
              <div className="text-sm font-semibold text-gray-500">Chọn một lô hàng để xem chi tiết</div>
            </div>
          )}
        </div>
      </div>


      {/* MODAL: GHI ĐÈ TRẠNG THÁI THỦ CÔNG (MANUAL OVERRIDE - SRS §3.6.2 & RBAC) */}
      {showOverrideModal && selected && (
        <div className="fixed inset-0 z-50 bg-black/40 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white w-full max-w-lg rounded-2xl shadow-2xl border border-gray-100 p-6 space-y-4">
            <div className="flex items-center justify-between border-b border-gray-100 pb-3">
              <div>
                <div className="flex items-center gap-2">
                  <h3 className="text-base font-black text-gray-900">Ghi đè trạng thái vận đơn</h3>
                  <span className="px-2 py-0.5 text-[9px] font-black uppercase tracking-wider bg-rose-100 text-rose-700 rounded-md">
                    Admin Override
                  </span>
                </div>
                <p className="text-xs text-gray-500 mt-0.5">
                  Quyền quản trị viên theo SRS §3.6.2 (SHIPPING.MANUAL_OVERRIDE). Mọi thao tác sẽ được lưu vào Audit Log.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowOverrideModal(false)}
                className="text-gray-400 hover:text-gray-600 p-1.5 rounded-lg"
              >
                ✕
              </button>
            </div>

            <div className="bg-gray-50 rounded-xl p-3 border border-gray-200/70 text-xs space-y-1">
              <div className="flex justify-between text-gray-600">
                <span>Vận đơn:</span>
                <span className="font-mono font-bold text-gray-900">{selected.trackingCode}</span>
              </div>
              <div className="flex justify-between text-gray-600">
                <span>Trạng thái hiện tại:</span>
                <span className="font-semibold text-emerald-700">{selected.rawStatus}</span>
              </div>
              <div className="flex justify-between text-gray-600">
                <span>Người nhận:</span>
                <span className="font-medium text-gray-900">{selected.recipientName} ({selected.recipientAddress})</span>
              </div>
            </div>

            <form onSubmit={handleManualOverride} className="space-y-4">
              <div>
                <label className="block text-xs font-bold text-gray-700 mb-1">
                  Trạng thái mới muốn ghi đè
                </label>
                <select
                  value={overrideTargetStatus}
                  onChange={(e) => setOverrideTargetStatus(e.target.value)}
                  className="w-full px-3 py-2 bg-gray-50 border border-gray-200 rounded-xl text-xs text-gray-800 font-semibold focus:outline-none focus:ring-2 focus:ring-emerald-500 cursor-pointer"
                >
                  <option value="DELIVERED">DELIVERED (Giao hàng thành công - Xác nhận bàn giao)</option>
                  <option value="IN_TRANSIT">IN_TRANSIT (Đang vận chuyển / Giao lại)</option>
                  <option value="FAILED">FAILED (Giao hàng thất bại / Lạc hàng)</option>
                  <option value="RETURNED">RETURNED (Đã hoàn về kho)</option>
                  <option value="CANCELLED">CANCELLED (Hủy bỏ vận đơn)</option>
                  <option value="PICKED_UP">PICKED_UP (Đã lấy hàng tại bưu cục)</option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-bold text-gray-700 mb-1">
                  Lý do ghi đè bắt buộc <span className="text-rose-500">*</span>
                </label>
                <textarea
                  value={overrideReason}
                  onChange={(e) => setOverrideReason(e.target.value)}
                  placeholder="Ví dụ: Đã nhận biên bản bàn giao có chữ ký người nhận từ carrier GHN; hoặc Khách khiếu nại sai địa chỉ cần chuyển hoàn..."
                  rows={3}
                  required
                  className="w-full px-3 py-2 bg-gray-50 border border-gray-200 rounded-xl text-xs text-gray-800 focus:outline-none focus:ring-2 focus:ring-emerald-500"
                />
                <p className="text-[10px] text-gray-400 mt-0.5">Tối thiểu 5 ký tự để đảm bảo truy vết kiểm toán.</p>
              </div>

              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="block text-xs font-bold text-gray-700">Vị trí cập nhật (Location)</label>
                  <span className="text-[10px] text-gray-400">Được đồng bộ lên bản đồ &amp; lịch sử</span>
                </div>
                <input
                  value={overrideLocation}
                  onChange={(e) => setOverrideLocation(e.target.value)}
                  placeholder="Trung tâm kiểm soát sàn (Admin Hub)..."
                  className="w-full px-3 py-2 bg-gray-50 border border-gray-200 rounded-xl text-xs text-gray-800 focus:outline-none focus:ring-2 focus:ring-emerald-500"
                />
                <div className="flex flex-wrap gap-1.5 mt-2">
                  {[
                    'Trung tâm điều hành sàn (Hà Nội Hub)',
                    'Kho Tân Bình (TP.HCM Hub)',
                    'Trung tâm điều hành sàn (ĐÀ NẴNG Hub)',
                    selected.recipientAddress || 'Địa chỉ người nhận',
                  ].map((locOption) => (
                    <button
                      key={locOption}
                      type="button"
                      onClick={() => setOverrideLocation(locOption)}
                      className="px-2 py-1 text-[10px] font-medium bg-gray-100 hover:bg-emerald-50 hover:text-emerald-700 hover:border-emerald-200 border border-gray-200 rounded-lg transition-colors cursor-pointer text-gray-700 max-w-[240px] truncate"
                      title={locOption}
                    >
                      📍 {locOption}
                    </button>
                  ))}
                </div>
              </div>

              <div className="flex items-center justify-end gap-2.5 pt-3 border-t border-gray-100">
                <button
                  type="button"
                  onClick={() => setShowOverrideModal(false)}
                  className="px-4 py-2 bg-gray-100 hover:bg-gray-200 text-gray-700 text-xs font-bold rounded-xl transition-colors cursor-pointer"
                >
                  Hủy bỏ
                </button>
                <button
                  type="submit"
                  disabled={overriding || !overrideReason.trim()}
                  className="px-5 py-2 bg-rose-600 hover:bg-rose-700 disabled:opacity-50 text-white text-xs font-bold rounded-xl shadow-sm transition-colors cursor-pointer"
                >
                  {overriding ? 'Đang thực hiện...' : 'Xác nhận Ghi đè (Override)'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
