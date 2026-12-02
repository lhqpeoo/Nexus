import { inventoryAvailablePercent, inventoryQuantity, type InventoryOverview } from '../types/seller-inventory-types';
export interface InventoryDashboardPanelProps { data?: InventoryOverview; loading: boolean; error: string; onRetry: () => void }
export function InventoryDashboardPanel({ data, loading, error, onRetry }: InventoryDashboardPanelProps) {
  const percent = inventoryAvailablePercent(data);
  return <section aria-label="Tổng quan kho" className="space-y-5 rounded-xl border border-emerald-900/10 bg-white p-5 text-slate-800 shadow-xs">
    <h2 className="text-sm font-bold">Tình trạng kho</h2>
    {loading ? <p role="status" className="py-6 text-sm text-slate-500">Đang tải thống kê kho…</p> : error ? <div role="alert" className="text-xs leading-6 text-rose-700"><p>{error}</p><button type="button" onClick={onRetry} className="font-semibold underline">Thử lại</button></div> : data && <>
      <div><strong className="text-3xl font-bold text-emerald-700">{percent}%</strong><p className="mt-2 text-xs text-slate-500">Số lượng có thể bán trên tổng tồn</p></div>
      <progress aria-label="Tỷ lệ hàng có thể bán" max={100} value={percent} className="h-3 w-full overflow-hidden rounded-full accent-emerald-600 [&::-webkit-progress-bar]:bg-slate-100 [&::-webkit-progress-value]:bg-emerald-600" />
      <dl className="space-y-3 text-xs">{([{ label: 'Tổng tồn', value: data.totalQuantity }, { label: 'Có thể bán', value: data.availableQuantity }, { label: 'Đang giữ chỗ', value: data.reservedQuantity }, { label: 'Không khả dụng', value: data.unavailableQuantity }, { label: 'SKU hết hàng có thể bán', value: data.emptySkuCount }] as const).map(row => <div key={row.label} className="flex justify-between gap-3"><dt className="text-slate-500">{row.label}</dt><dd className="font-semibold">{inventoryQuantity(row.value)}</dd></div>)}</dl>
    </>}
    <a href="#/seller/inventory" className="inline-block text-xs font-semibold text-emerald-700">Mở quản lý kho →</a>
  </section>;
}
