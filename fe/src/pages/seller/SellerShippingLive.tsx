import { useState } from 'react';
import { AdminRowAction } from '../../components/shared/AdminRowAction';
import { AdminSummaryCards } from '../../components/shared/AdminSummaryCards';
import { AdminWorkspaceHeader } from '../../components/shared/AdminWorkspaceHeader';
import { EmptyState } from '../../components/ui/EmptyState';
import { adminOrderLabels } from '../../features/commerce/types/admin-order-types';
import { useSellerShipping } from '../../features/fulfillment-notify/hooks/use-seller-shipping';
import { sellerStatusActions, labels, money, dateTime, normalizeSearchText } from '../../features/fulfillment-notify/types/shipping-presentation';
import type { CarrierCode, ShippingProduct } from '../../services/shipping.service';

const shippingTabs = [
  { id: 'create', label: 'Tạo vận đơn' },
  { id: 'manage', label: 'Quản lý vận đơn' },
] as const;

function ShippingFilters<Status extends string>({ label, placeholder, search, setSearch, carrier, setCarrier, status, setStatus, statuses }: {
  label: string;
  placeholder: string;
  search: string;
  setSearch: (value: string) => void;
  carrier: 'ALL' | CarrierCode;
  setCarrier: (value: 'ALL' | CarrierCode) => void;
  status: Status;
  setStatus: (value: Status) => void;
  statuses: Record<string, string>;
}) {
  return <section aria-label={label} className="flex flex-wrap items-center gap-3 rounded-2xl border border-slate-200 bg-white p-3 shadow-sm">
    <input aria-label={placeholder} value={search} onChange={event => setSearch(event.target.value)} placeholder={placeholder} className="min-w-[220px] flex-1 rounded border border-slate-300 px-3 py-2 text-sm" />
    <label className="flex items-center gap-2 text-xs text-slate-500">Đơn vị
      <select value={carrier} onChange={event => setCarrier(event.target.value as typeof carrier)} className="rounded border border-slate-300 bg-white px-3 py-2 text-sm text-slate-700">
        <option value="ALL">Tất cả</option><option value="GHN">GHN</option><option value="GHTK">GHTK</option>
      </select>
    </label>
    <label className="flex items-center gap-2 text-xs text-slate-500">Trạng thái
      <select value={status} onChange={event => setStatus(event.target.value as Status)} className="rounded border border-slate-300 bg-white px-3 py-2 text-sm text-slate-700">
        <option value="ALL">Tất cả</option>{Object.entries(statuses).map(([value, text]) => <option key={value} value={value}>{text}</option>)}
      </select>
    </label>
    <button type="button" className="px-2 py-2 text-sm font-medium text-emerald-800 hover:text-emerald-950" onClick={() => { setCarrier('ALL'); setStatus('ALL' as Status); setSearch(''); }}>Xóa lọc</button>
  </section>;
}

function ShippingProducts({ products, showDetails = false }: {
  products?: readonly (Pick<ShippingProduct, 'orderItemId' | 'productName' | 'imageUrl'> & Partial<Pick<ShippingProduct, 'skuCode' | 'quantity'>>)[];
  showDetails?: boolean;
}) {
  if (!products?.length) return null;
  const imageSize = showDetails ? 56 : 36;
  return <ul aria-label="Sản phẩm trong đơn" className={`mt-2 flex flex-col gap-2 ${showDetails ? '' : 'items-start'}`}>
    {products.map((product, index) => <li key={product.orderItemId ?? index} className={`flex max-w-full items-center gap-3 rounded-lg bg-slate-50 text-sm ${showDetails ? 'px-3 py-2' : 'px-2 py-1'}`}>
      {product.imageUrl && <img src={product.imageUrl} alt="" loading="lazy" width={imageSize} height={imageSize}
        className="shrink-0 rounded bg-white object-contain" onError={event => { event.currentTarget.hidden = true; }} />}
      <div className="min-w-0">
        <p className={`break-words ${showDetails ? 'font-semibold' : ''}`}>{product.productName}</p>
        {showDetails && <p className="mt-1 text-xs text-slate-600">SKU {product.skuCode} · Số lượng {product.quantity}</p>}
      </div>
    </li>)}
  </ul>;
}

export interface SellerShippingLiveProps { initialTracking?: string; onClearTarget: () => void }
export function SellerShippingLive({ initialTracking, onClearTarget }: SellerShippingLiveProps) {
  const [tab, setTab] = useState<(typeof shippingTabs)[number]['id']>('manage');
  const [orderSearch, setOrderSearch] = useState('');
  const [orderCarrier, setOrderCarrier] = useState<'ALL' | CarrierCode>('ALL');
  const [orderStatus, setOrderStatus] = useState('ALL');
  const { shipments, eligibleOrders, selectedId, setSelectedId, detail, detailLoading, search, setSearch, carrierFilter, setCarrierFilter, statusFilter, setStatusFilter, loading, loadFailed, busyKey, error, setError, pendingOperation, filteredShipments, createShipment, updateGhnStatus, retry, closeDetail, shipmentStatusLabel } = useSellerShipping(initialTracking, onClearTarget);
  const activeStatusButton = detail
    ? ['PICKING', 'PICKED_UP', 'IN_TRANSIT'].some(status => status === detail.status)
      ? 'IN_TRANSIT'
      : detail.status
    : null;
  const orderStatuses = Object.fromEntries(eligibleOrders.map(order => [order.status, adminOrderLabels[order.status] ?? order.status]));
  const activeOrderStatus = orderStatus in orderStatuses ? orderStatus : 'ALL';
  const orderQuery = normalizeSearchText(orderSearch);
  const filteredOrders = eligibleOrders.filter(order =>
    (orderCarrier === 'ALL' || order.shippingMethod === orderCarrier) &&
    (activeOrderStatus === 'ALL' || order.status === activeOrderStatus) &&
    normalizeSearchText([order.orderCode, order.recipient.recipientName, ...(order.products ?? []).map(product => product.productName)].join(' ')).includes(orderQuery));
  return <div data-ui="seller-fulfillment-page" className="space-y-6 text-slate-800">
    <AdminWorkspaceHeader section="Vận hành bán hàng" title="Quản lý vận chuyển" description="Tạo vận đơn để chuẩn bị giao hàng. Tồn kho được cập nhật khi vận đơn chuyển sang đang vận chuyển.">
      {selectedId && <button className="rounded border border-slate-300 bg-white px-3 py-2 text-sm shadow-sm" onClick={() => { setTab('manage'); closeDetail(); }}>Trở về danh sách</button>}
    </AdminWorkspaceHeader>

    {error && <div role="alert" className="flex items-center justify-between gap-3 rounded border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800"><span>{error}</span><div className="flex items-center gap-3"><button disabled={Boolean(busyKey)} onClick={() => void retry()}>Thử lại</button><button aria-label="Đóng thông báo" onClick={() => setError('')}>×</button></div></div>}

    {pendingOperation && !busyKey && <p role="status" className="rounded-lg bg-amber-50 p-3 text-sm text-amber-900">Chưa xác định kết quả thao tác trước. <button type="button" onClick={() => void retry()} className="font-semibold underline">Thử lại thao tác an toàn</button></p>}
    {!selectedId && <AdminSummaryCards label="Thống kê vận chuyển" items={[
      { key: "shipment-0", label: "Tổng vận đơn", value: shipments.length, detail: "Thuộc Seller hiện tại" },
      { key: "shipment-1", label: "Chờ lấy", value: shipments.filter(item => item.status === 'READY_FOR_PICKUP').length, detail: "Đã tạo, chờ bàn giao" },
      { key: "shipment-2", label: "Đang vận chuyển", value: shipments.filter(item => ['PICKING', 'PICKED_UP', 'IN_TRANSIT'].includes(item.status)).length, detail: "Đã bàn giao cho vận chuyển" },
      { key: "shipment-3", label: "Đã giao", value: shipments.filter(item => item.status === 'DELIVERED').length, detail: "Được xác nhận hoàn tất" },
    ]} />}
    {!selectedId && <div role="group" aria-label="Chế độ vận đơn" className="inline-flex flex-wrap gap-1 rounded-xl border border-slate-200 bg-white p-1 shadow-sm">
      {shippingTabs.map(({ id, label }) => <button
        key={id}
        type="button"
        aria-pressed={tab === id}
        onClick={() => setTab(id)}
        className={`rounded-lg px-4 py-2 text-sm font-semibold ${tab === id ? 'bg-emerald-700 text-white' : 'bg-slate-50 text-slate-600 hover:bg-emerald-50 hover:text-emerald-800'}`}
      >{label}</button>)}
    </div>}

    {selectedId ? <section className="space-y-4">
      {detailLoading ? <p role="status" className="py-10 text-center text-sm text-slate-500">Đang tải chi tiết vận đơn...</p> : !detail ? <EmptyState message="No Data" description="Không tải được chi tiết vận đơn. Hãy thử lại hoặc trở về danh sách." /> : <>
        <div className="grid gap-3 rounded border border-slate-200 bg-white p-4 sm:grid-cols-2 lg:grid-cols-4">
          <div><p className="text-xs text-slate-500">Mã vận đơn MVP</p><strong>{detail.trackingNumber}</strong></div>
          <div><p className="text-xs text-slate-500">Đơn hàng</p><strong>{detail.orderCode}</strong></div>
          <div><p className="text-xs text-slate-500">Đơn vị / dịch vụ</p><strong>{detail.carrierCode} · {detail.serviceType}</strong></div>
          <div><p className="text-xs text-slate-500">Phí vận chuyển</p><strong>{money(detail.shippingFee)}</strong></div>
          <div><p className="text-xs text-slate-500">Trạng thái</p><span className="mt-1 inline-flex rounded-full bg-emerald-50 px-2.5 py-1 text-sm font-semibold text-emerald-800">{shipmentStatusLabel(detail.status)}</span></div>
          <div><p className="text-xs text-slate-500">Người nhận</p><strong>{detail.recipient.recipientName} · {detail.recipient.phone}</strong></div>
          <div className="sm:col-span-2"><p className="text-xs text-slate-500">Địa chỉ giao hàng</p><strong>{detail.recipient.addressLine || 'Chưa có địa chỉ chi tiết'}</strong></div>
          {detail.failureReason && <div className="sm:col-span-2"><p className="text-xs text-red-700">Lý do giao thất bại</p><strong className="text-red-700">{detail.failureReason}</strong></div>}
        </div>
        <section className="rounded border border-slate-200 bg-white p-4">
          <h2 className="font-semibold">Sản phẩm trong đơn</h2>
          {detail.products.length ? <ShippingProducts products={detail.products} showDetails /> : <p className="mt-2 text-sm text-slate-500">Chưa có thông tin sản phẩm.</p>}
        </section>
        <section className="rounded border border-slate-200 bg-white p-4">
          <h2 className="mb-3 font-semibold">Cập nhật trạng thái</h2>
          <p className="mb-3 text-sm text-slate-500">Chọn trạng thái GHN để cập nhật NEXUS; hủy và hoàn hàng sẽ đồng bộ GHN nếu vận đơn có mã thật.</p>
          <div className="flex flex-wrap gap-2">{sellerStatusActions.map(action => <button key={action.status} disabled={Boolean(busyKey) || Boolean(pendingOperation) || activeStatusButton === action.status} onClick={() => void updateGhnStatus(action.status, action.ghnStatus)} className="rounded bg-emerald-700 px-3 py-2 text-sm font-semibold text-white disabled:opacity-50">{busyKey ? 'Đang cập nhật...' : action.label}</button>)}</div>
        </section>
        <section className="rounded border border-slate-200 bg-white p-4">
          <h2 className="mb-3 font-semibold">Lịch sử vận chuyển</h2>
          <ol className="space-y-3">{detail.history.map(event => <li key={event.historyId} className="border-l-2 border-emerald-600 pl-3"><strong>{shipmentStatusLabel(event.status)}</strong><p className="text-sm text-slate-600">{event.description}{event.location ? ` · ${event.location}` : ''}</p><time className="text-xs text-slate-400">{dateTime(event.occurredAt)}</time></li>)}</ol>
        </section>
      </>}
    </section> : tab === 'create' ? <>
      <ShippingFilters label="Bộ lọc đơn chờ tạo vận đơn" placeholder="Tìm mã đơn, người nhận hoặc sản phẩm"
        search={orderSearch} setSearch={setOrderSearch} carrier={orderCarrier} setCarrier={setOrderCarrier}
        status={activeOrderStatus} setStatus={setOrderStatus} statuses={orderStatuses} />
      <section className="rounded border border-slate-200 bg-white p-4">
        <h2 className="mb-3 font-semibold">Đơn hàng đủ điều kiện tạo vận đơn</h2>
        {loading ? <p className="text-sm text-slate-500">Đang tải đơn hàng đủ điều kiện...</p> : loadFailed ? <p role="status" className="text-sm text-red-700">Không tải được đơn hàng đủ điều kiện.</p> : filteredOrders.length === 0 ? <EmptyState message={eligibleOrders.length ? 'Không tìm thấy đơn phù hợp' : 'Không có đơn hàng đang chờ tạo vận đơn'} /> : <div className="space-y-3">{filteredOrders.map(order => <div key={order.orderId} className="grid gap-3 border-b border-slate-100 pb-3 last:border-0 sm:grid-cols-[1fr_auto] sm:items-center">
          <div>
            <strong>{order.orderCode}</strong>
            <p className="text-sm text-slate-500">{order.recipient.recipientName} · {order.itemsCount} sản phẩm</p>
            <p className="mt-1 text-sm text-emerald-800">Phí vận chuyển {money(order.shippingFee)}</p>
            <ShippingProducts products={order.products} />
          </div>
          <button disabled={Boolean(busyKey) || Boolean(pendingOperation)} onClick={() => void createShipment(order)} className="rounded bg-emerald-700 px-3 py-2 text-sm text-white disabled:opacity-50">{busyKey === `create:${order.orderId}` ? 'Đang tạo...' : 'Tạo vận đơn'}</button>
        </div>)}</div>}
      </section>
    </> : <>
      <ShippingFilters label="Bộ lọc vận đơn" placeholder="Tìm mã vận đơn, mã đơn hoặc sản phẩm"
        search={search} setSearch={setSearch} carrier={carrierFilter} setCarrier={setCarrierFilter}
        status={statusFilter} setStatus={setStatusFilter} statuses={labels} />

      <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 p-4"><h2 className="font-semibold">Vận đơn của gian hàng</h2></div>
        {loading ? <p className="p-8 text-center text-sm text-slate-500">Đang tải...</p> : loadFailed ? <p role="status" className="p-8 text-center text-sm text-red-700">Không tải được danh sách shipment.</p> : filteredShipments.length === 0 ? <EmptyState message="No Data" description={shipments.length ? 'Không có vận đơn phù hợp. Hãy thử từ khóa khác hoặc xóa bộ lọc.' : 'Gian hàng chưa có vận đơn.'} actionLabel="Xóa bộ lọc" onAction={() => { setSearch(''); setCarrierFilter('ALL'); setStatusFilter('ALL'); }} /> : <div className="overflow-x-auto"><table className="w-full min-w-[820px] text-left text-sm"><thead className="bg-slate-50 text-xs uppercase text-slate-500"><tr><th className="p-3">Vận đơn</th><th className="p-3">Đơn hàng</th><th className="p-3">Đơn vị</th><th className="p-3">Phí</th><th className="p-3">Trạng thái</th><th className="p-3">Cập nhật</th><th className="p-3">Thao tác</th></tr></thead><tbody>{filteredShipments.map(shipment => <tr key={shipment.shipmentId} className="border-t border-slate-100"><td className="p-3 font-medium">{shipment.trackingNumber}</td><td className="p-3">{shipment.orderCode}<ShippingProducts products={shipment.products} /></td><td className="p-3">{shipment.carrierCode}</td><td className="p-3">{money(shipment.shippingFee)}</td><td className="p-3"><span className="inline-flex rounded-full bg-emerald-50 px-2.5 py-1 text-xs font-semibold text-emerald-800">{shipmentStatusLabel(shipment.status)}</span></td><td className="p-3">{dateTime(shipment.updatedAt)}</td><td className="p-3"><AdminRowAction action="view" label="Xem chi tiết vận đơn" onClick={() => setSelectedId(shipment.shipmentId)} /></td></tr>)}</tbody></table></div>}
      </section>
    </>}
  </div>;
}
