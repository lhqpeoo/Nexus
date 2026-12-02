import { AdminSummaryCard } from '../../components/shared/AdminSummaryCards';
import { AdminWorkspaceHeader } from '../../components/shared/AdminWorkspaceHeader';
import { useInventoryOverview } from '../../features/fulfillment-notify/hooks/use-inventory-overview';
import { InventoryDashboardMetric } from '../../features/fulfillment-notify/components/InventoryDashboardMetric';
import { InventoryDashboardPanel } from '../../features/fulfillment-notify/components/InventoryDashboardPanel';
import { lazy, useEffect, useState, type ReactNode } from 'react';
import { request } from '../../api/client';
import { useAuth } from '../../context/AuthContext';
import { sellerOrderService } from '../../features/commerce/services/seller-order-service';
import { orderLabels, type SellerOrderSummary } from '../../features/commerce/types/seller-order-types';
import { getSellerAuctions } from '../../features/auction/services/auction-service';
import { formatVnd } from '../../utils/currency';
import { Icon, Button, Badge } from './SellerUIElements';
import { type IconName } from '../../types/presentation';
import { tailwindClasses } from '../../styles/tailwind-variants';
import type { SellerPage } from './sellerData';

const SellerProducts = lazy(() => import('./SellerProductsPage').then(module => ({ default: module.SellerProducts })));
const SellerInventory = lazy(() => import('./SellerInventoryPage').then(module => ({ default: module.SellerInventory })));
const SellerOrders = lazy(() => import('./SellerOrdersPage').then(module => ({ default: module.SellerOrders })));
const SellerAuctions = lazy(() => import('./SellerAuctionsPage').then(module => ({ default: module.SellerAuctions })));
const SellerFulfillment = lazy(() => import('./SellerShippingLive').then(module => ({ default: module.SellerShippingLive })));
const SellerReputation = lazy(() => import('./SellerReputationPage').then(module => ({ default: module.SellerReputation })));
const SellerNotifications = lazy(() => import('./SellerNotificationsPage').then(module => ({ default: module.SellerNotifications })));

export type {
  SellerPage,
  SellerProduct,
  SellerProductStatus,
  SellerOrder,
  SellerShipment,
  SellerAuction,
  SellerNotification,
} from './sellerData';

export {
  SellerProducts,
  SellerInventory,
  SellerOrders,
  SellerAuctions,
  SellerFulfillment,
  SellerReputation,
  SellerNotifications,
};

interface SellerDashboardReputation {
  reputationScore: number;
  trustLevel: 'HIGH' | 'NORMAL' | 'LOW' | 'RESTRICTED';
  stats?: {
    averageRating?: number;
    receivedRatingsCount?: number;
  };
}

const TRUST_LABEL: Record<SellerDashboardReputation['trustLevel'], string> = {
  HIGH: 'Uy tín cao',
  NORMAL: 'Ổn định',
  LOW: 'Cần lưu ý',
  RESTRICTED: 'Hạn chế',
};

function getVietnameseGreeting(): string {
  const hour = new Date().getHours();
  if (hour < 12) return 'Chào buổi sáng';
  if (hour < 18) return 'Chào buổi chiều';
  return 'Chào buổi tối';
}

function formatRelativeTime(iso?: string): string {
  if (!iso) return '';
  const ts = Date.parse(iso);
  if (Number.isNaN(ts)) return '';
  const diffMin = Math.max(0, Math.floor((Date.now() - ts) / 60000));
  if (diffMin < 1) return 'Vừa xong';
  if (diffMin < 60) return `${diffMin} phút trước`;
  const diffHour = Math.floor(diffMin / 60);
  if (diffHour < 24) return `${diffHour} giờ trước`;
  const diffDay = Math.floor(diffHour / 24);
  return `${diffDay} ngày trước`;
}

const TERMINAL_ORDER_STATUSES = new Set(['COMPLETED', 'DELIVERED', 'CANCELLED', 'REFUNDED']);

export function SellerDashboard({
  onNavigate,
}: {
  onNavigate?: (page: string, targetId?: string) => void;
}) {
  const { session } = useAuth();
  const inventoryOverview = useInventoryOverview();
  const [loadingStats, setLoadingStats] = useState(true);
  const [pendingOrdersCount, setPendingOrdersCount] = useState(0);
  const [totalOrdersCount, setTotalOrdersCount] = useState(0);
  const [actionOrders, setActionOrders] = useState<SellerOrderSummary[]>([]);
  const [activeAuctionsCount, setActiveAuctionsCount] = useState(0);
  const [totalAuctionsCount, setTotalAuctionsCount] = useState(0);
  const [reputation, setReputation] = useState<SellerDashboardReputation | null>(null);

  const navigate = (nextPage: string, targetId?: string) => {
    onNavigate?.(nextPage, targetId);
  };

  useEffect(() => {
    const controller = new AbortController();
    let active = true;
    setLoadingStats(true);

    const loadOrders = sellerOrderService
      .list({ q: '', status: '', paymentStatus: '', from: '', to: '' }, 1, controller.signal)
      .then((res) => {
        if (!active || controller.signal.aborted) return;
        const items = res.items ?? [];
        const actionable = items.filter((o) => !TERMINAL_ORDER_STATUSES.has(String(o.status).toUpperCase()));
        setTotalOrdersCount(res.totalItems ?? items.length);
        setPendingOrdersCount(actionable.length);
        setActionOrders(actionable.slice(0, 5));
      })
      .catch(() => undefined);

    const loadAuctions = getSellerAuctions(
      { page: 1, pageSize: 20, q: '', status: 'ALL' },
      { signal: controller.signal },
    )
      .then((res) => {
        if (!active || controller.signal.aborted) return;
        const items = res.items ?? [];
        const liveCount = items.filter((a) =>
          ['ACTIVE', 'LIVE'].includes(String(a.status).toUpperCase()),
        ).length;
        setActiveAuctionsCount(liveCount);
        setTotalAuctionsCount(res.totalItems ?? items.length);
      })
      .catch(() => undefined);

    const loadReputation = request<{ data: SellerDashboardReputation }>('/profile/reputation?role=SELLER', {
      signal: controller.signal,
    }, true)
      .then(({ data }) => {
        if (!active || controller.signal.aborted) return;
        if (typeof data?.reputationScore === 'number' && data?.trustLevel) {
          setReputation(data);
        }
      })
      .catch(() => undefined);

    void Promise.allSettled([loadOrders, loadAuctions, loadReputation]).finally(() => {
      if (active && !controller.signal.aborted) {
        setLoadingStats(false);
      }
    });

    return () => {
      active = false;
      controller.abort();
    };
  }, []);

  const sellerName = session?.user?.name || 'Người bán';
  const reputationValue = reputation?.reputationScore ?? (loadingStats ? 'Đang tải…' : '—');
  const reputationNote =
    reputation?.stats && (reputation.stats.receivedRatingsCount ?? 0) > 0
      ? `${(reputation.stats.averageRating ?? 0).toFixed(1)}★ (${reputation.stats.receivedRatingsCount} đánh giá)`
      : 'Chưa có đánh giá';

  return (
    <div data-ui="page" className="space-y-6 pb-10">
      <AdminWorkspaceHeader section="Kênh người bán" title={getVietnameseGreeting() + ", " + sellerName}
        description="Theo dõi sản phẩm, tồn kho, đơn hàng và hiệu suất đấu giá của gian hàng.">
        <Button icon="plus" onClick={() => navigate("Sản phẩm")}>Quản lý sản phẩm</Button>
      </AdminWorkspaceHeader>
      <section aria-label="Thống kê gian hàng" className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <AdminSummaryCard item={{ key: "orders", label: "Đơn hàng chờ xử lý", value: loadingStats ? "—" : pendingOrdersCount, detail: totalOrdersCount + " đơn hàng của gian hàng" }} />
        <AdminSummaryCard item={{ key: "auctions", label: "Phiên đấu giá đang mở", value: loadingStats ? "—" : activeAuctionsCount, detail: "Trên tổng " + totalAuctionsCount + " phiên đã tạo" }} />
        <InventoryDashboardMetric {...inventoryOverview} />
        <AdminSummaryCard item={{ key: "reputation", label: "Điểm uy tín", value: reputationValue, detail: reputation ? (TRUST_LABEL[reputation.trustLevel] ?? "Ổn định") + " · " + reputationNote : reputationNote }} />
      </section>

      {/* Main Two-Column Content */}
      <div
        data-ui="two-col"
        className={
          'grid [grid-template-columns:1.5fr_1fr] gap-4 [@media(width<=900px)]:[grid-template-columns:1fr]'
        }
      >
        {/* Left Column: Orders & Quick Shortcuts */}
        <div className="flex flex-col gap-4">
          {/* Orders needing processing */}
          <section
            data-ui="panel simple-panel"
            className={
              '[background:white] [border:1px_solid_#e9edf5] rounded-2xl shadow-sm p-5'
            }
          >
            <div
              data-ui="panel-heading"
              className={
                'flex justify-between items-start gap-4 mb-[12px] [&_h2]:text-[12px] [&_h2]:m-[0] [&_h2]:[color:#17233a] [&_h2]:flex [&_h2]:items-center [&_h2]:gap-[6px] [&_p]:m-[4px_0_0] [&_p]:text-[8px] [&_p]:[color:#8390a5]'
              }
            >
              <h2>Đơn hàng cần xử lý</h2>
              <button
                data-ui="text-link"
                className={
                  'cursor-pointer [border:0] [background:transparent] [color:#16835d] text-[9px] flex items-center gap-[4px] hover:underline'
                }
                onClick={() => navigate('Đơn hàng')}
              >
                Xem tất cả <Icon name="arrow" />
              </button>
            </div>
            {loadingStats ? (
              <div className="py-6 text-center text-xs text-slate-400">
                Đang tải danh sách đơn hàng...
              </div>
            ) : actionOrders.length === 0 ? (
              <div className="py-6 text-center text-xs text-slate-500">
                Hiện chưa có đơn hàng nào cần xử lý.
              </div>
            ) : (
              actionOrders.map((order, i) => {
                const statusLabel = orderLabels[order.status] ?? order.status;
                const timeAgo = formatRelativeTime(order.createdAt);
                const isUrgent = ['PENDING', 'PAYMENT_PENDING', 'DISPUTED'].includes(
                  String(order.status).toUpperCase(),
                );
                return (
                  <div
                    data-ui="task-row clickable"
                    className={tailwindClasses('task-row clickable')}
                    key={order.orderId}
                    role="button"
                    tabIndex={0}
                    onClick={() => navigate('Đơn hàng', order.orderId)}
                    onKeyDown={(event) => {
                      if (event.key === 'Enter') navigate('Đơn hàng', order.orderId);
                    }}
                  >
                    <span
                      data-ui={`priority p${i % 4}`}
                      className={tailwindClasses(`priority p${i % 4}`)}
                    />
                    <div>
                      <strong>{order.orderCode}</strong>
                      <span>
                        {statusLabel} · {order.recipientName || 'Khách hàng'} ·{' '}
                        {formatVnd(order.totalAmount)}
                      </span>
                    </div>
                    <Badge tone={isUrgent ? 'warning' : 'info'}>{timeAgo || statusLabel}</Badge>
                    <Icon name="chevron" />
                  </div>
                );
              })
            )}
          </section>

          {/* Quick Access Shortcuts */}
          <section
            data-ui="panel simple-panel"
            className={
              '[background:white] [border:1px_solid_#e9edf5] rounded-2xl shadow-sm p-5'
            }
          >
            <div
              data-ui="panel-heading"
              className={
                'flex justify-between items-start gap-4 mb-[12px] [&_h2]:text-[12px] [&_h2]:m-[0] [&_h2]:[color:#17233a] [&_h2]:flex [&_h2]:items-center [&_h2]:gap-[6px]'
              }
            >
              <h2>Truy cập nhanh</h2>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-[8px]">
              {(
                [
                  ['Sản phẩm', 'Quản lý sản phẩm & biến thể', 'box'],
                  ['Kho & SKU', 'Theo dõi tồn kho theo SKU', 'warehouse'],
                  ['Đơn hàng', 'Xử lý đơn & phê duyệt', 'bag'],
                  ['Đấu giá', 'Quản lý phiên đấu giá', 'gavel'],
                  ['Fulfillment & Shipping', 'Vận đơn & giao vận', 'truck'],
                  ['Uy tín', 'Hồ sơ đánh giá gian hàng', 'star'],
                  ['Thông báo', 'Cài đặt & trung tâm thông báo', 'bell'],
                ] as [SellerPage, string, IconName][]
              ).map(([target, description, icon]) => (
                <button
                  key={target}
                  type="button"
                  onClick={() => navigate(target)}
                  className="flex items-center justify-between p-[10px_12px] rounded-[8px] border border-[#e5eaf2] bg-[#fbfcfc] hover:bg-[#edf8f3] hover:border-[#a8ddc9] text-left transition-all cursor-pointer group"
                >
                  <div className="flex items-center gap-[10px] min-w-0">
                    <span className="w-[30px] h-[30px] rounded-[6px] bg-[#e8f7f0] text-[#16835d] grid place-items-center shrink-0 group-hover:bg-[#16835d] group-hover:text-white transition-colors">
                      <Icon name={icon} size={15} />
                    </span>
                    <div className="min-w-0">
                      <div className="text-[11px] font-bold text-[#17243a] group-hover:text-[#16835d] truncate">
                        {target === 'Kho & SKU'
                          ? 'Quản lý kho'
                          : target === 'Fulfillment & Shipping'
                            ? 'Giao hàng & Vận đơn'
                            : target}
                      </div>
                      <div className="text-[9px] text-[#78889e] truncate">
                        {description}
                      </div>
                    </div>
                  </div>
                  <span className="text-[#96a2b5] group-hover:text-[#16835d] shrink-0">
                    <Icon name="chevron" size={13} />
                  </span>
                </button>
              ))}
            </div>
          </section>
        </div>

        <InventoryDashboardPanel {...inventoryOverview} onRetry={inventoryOverview.retry} />
      </div>
    </div>
  );
}

/**
 * Giao diện Seller chuẩn hóa 100% Tailwind CSS.
 */
export default function SellerUI({
  page: initialPage = 'Bảng điều khiển',
  targetId: initialTargetId,
  onNavigate: externalNavigate,
}: {
  page?: SellerPage;
  targetId?: string;
  onNavigate?: (page: string, targetId?: string) => void;
}) {
  const [currentPage, setCurrentPage] = useState<SellerPage>(initialPage);
  const [orderTarget, setOrderTarget] = useState<string | undefined>(
    initialPage === 'Đơn hàng' ? initialTargetId : undefined,
  );
  const [shipmentTarget, setShipmentTarget] = useState<string | undefined>(
    initialPage === 'Fulfillment & Shipping' ? initialTargetId : undefined,
  );

  useEffect(() => {
    setCurrentPage(initialPage);
  }, [initialPage]);

  useEffect(() => {
    if (initialPage === 'Đơn hàng' && initialTargetId) {
      setOrderTarget(initialTargetId);
    }
    if (initialPage === 'Fulfillment & Shipping' && initialTargetId) {
      setShipmentTarget(initialTargetId);
    }
  }, [initialPage, initialTargetId]);

  const navigate = (nextPage: string, targetId?: string) => {
    if (
      [
        'Bảng điều khiển',
        'Sản phẩm',
        'Kho & SKU',
        'Đơn hàng',
        'Đấu giá',
        'Fulfillment & Shipping',
        'Uy tín',
        'Thông báo',
      ].includes(nextPage)
    ) {
      setCurrentPage(nextPage as SellerPage);
    }
    externalNavigate?.(nextPage, targetId);
  };

  let content: ReactNode;
  if (currentPage === 'Sản phẩm') {
    content = <SellerProducts />;
  } else if (currentPage === 'Kho & SKU') {
    content = <SellerInventory />;
  } else if (currentPage === 'Đơn hàng') {
    content = (
      <SellerOrders
        initialOrderId={orderTarget}
        onClearTarget={() => setOrderTarget(undefined)}
        onOpenShipping={(tracking) => {
          setShipmentTarget(tracking);
          navigate('Fulfillment & Shipping', tracking);
        }}
      />
    );
  } else if (currentPage === 'Đấu giá') {
    content = <SellerAuctions />;
  } else if (currentPage === 'Fulfillment & Shipping') {
    content = (
      <SellerFulfillment
        initialTracking={shipmentTarget}
        onClearTarget={() => setShipmentTarget(undefined)}
      />
    );
  } else if (currentPage === 'Uy tín') {
    content = <SellerReputation />;
  } else if (currentPage === 'Thông báo') {
    content = (
      <SellerNotifications
        onNavigate={(nextPage, targetId) => {
          if (targetId && nextPage === 'Đơn hàng') setOrderTarget(targetId);
          if (targetId && nextPage === 'Fulfillment & Shipping')
            setShipmentTarget(targetId);
          navigate(nextPage, targetId);
        }}
      />
    );
  } else {
    content = <SellerDashboard onNavigate={navigate} />;
  }

  return content;
}

export { SellerUI };
