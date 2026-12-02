import { AdminAnimatedStat } from '../../../components/shared/AdminAnimatedStat';
import { Icon } from '../../../components/common/primitives';
import { inventoryQuantity, type InventoryOverview } from '../types/seller-inventory-types';
export interface InventoryDashboardMetricProps { data?: InventoryOverview; loading: boolean; error: string }
export function InventoryDashboardMetric({ data, loading, error }: InventoryDashboardMetricProps) {
  return <a href="#/seller/inventory" className="block min-h-33 rounded-2xl border border-emerald-100 bg-emerald-50 p-5 text-slate-800 shadow-sm transition-colors hover:border-emerald-400">
    <div className="flex items-center justify-between gap-2 text-xs font-semibold tracking-wide text-emerald-800/80"><span>SKU CÓ THỂ BÁN</span><Icon name="warehouse" size={18} /></div>
    <strong className="mt-3 block text-2xl font-semibold tracking-tight text-slate-900"><AdminAnimatedStat>{loading ? '—' : inventoryQuantity(data?.availableSkuCount)}</AdminAnimatedStat></strong>
    <p className="mt-3 text-xs leading-5 text-slate-500">{error ? 'Không tải được dữ liệu kho' : loading ? 'Đang tải tồn kho…' : `${inventoryQuantity(data?.skuCount)} mã hàng trong kho`}</p>
  </a>;
}
