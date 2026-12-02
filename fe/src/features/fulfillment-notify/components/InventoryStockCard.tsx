import { Icon } from '../../../components/common/primitives';
import { inventoryQuantity, type InventoryItem } from '../types/seller-inventory-types';
import { InventoryProductIdentity } from './InventoryProductIdentity';

export interface InventoryStockCardProps { item: InventoryItem; onOpen: (inventoryId: string) => void }

export function InventoryStockCard({ item, onOpen }: InventoryStockCardProps) {
  const available = item.availableQuantity > 0;
  return <article className="flex min-w-0 flex-col rounded-2xl border border-slate-200/80 bg-white shadow-sm shadow-slate-900/[0.02] transition-colors hover:border-emerald-200">
    <div className="flex-1 p-5">
      <InventoryProductIdentity item={item} compact>
        <div className="pt-2"><span className="inline-flex max-w-full items-start gap-1.5 rounded-lg bg-slate-50 px-2 py-1.5 text-[11px] leading-5 text-slate-500">
          <span className="mt-0.5 shrink-0 text-slate-400"><Icon name="warehouse" size={14} /></span><span className="break-words">{item.warehouseName}</span>
        </span></div>
      </InventoryProductIdentity>
    </div>
    <dl className="grid grid-cols-4 border-y border-slate-100 bg-slate-50/70">
      {([{ label: 'Tổng tồn', quantity: item.totalQuantity, color: 'text-slate-800' },
        { label: 'Có thể bán', quantity: item.availableQuantity, color: 'text-emerald-700', background: 'bg-emerald-50/70' },
        { label: 'Giữ chỗ', quantity: item.reservedQuantity, color: 'text-amber-600' },
        { label: 'Không khả dụng', quantity: item.unavailableQuantity, color: 'text-rose-600' }] as const).map((stat, index) =>
        <div key={stat.label} className={`min-w-0 px-2 py-3 text-center ${index ? 'border-l border-slate-100' : ''} ${'background' in stat ? stat.background : ''}`}>
          <dt className="flex min-h-8 items-center justify-center text-[10px] leading-4 text-slate-500">{stat.label}</dt>
          <dd className={`mt-1 break-all text-xl font-semibold tabular-nums ${stat.color}`}>{inventoryQuantity(stat.quantity)}</dd>
        </div>)}
    </dl>
    <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-3">
      <span className={`inline-flex items-center gap-1.5 text-[11px] font-medium ${available ? 'text-emerald-700' : 'text-slate-500'}`}>
        <span aria-hidden="true" className={`size-1.5 rounded-full ${available ? 'bg-emerald-500' : 'bg-slate-400'}`} />{available ? 'Còn hàng có thể bán' : 'Hết hàng có thể bán'}
      </span>
      <button type="button" onClick={() => onOpen(item.inventoryId)} aria-label={`Xem tồn kho ${item.productName} · ${item.skuCode}`}
        className="rounded-lg px-2 py-1.5 text-xs font-semibold text-emerald-700 transition-colors hover:bg-emerald-50 focus-visible:outline-2 focus-visible:outline-emerald-600">Xem chi tiết <span aria-hidden="true" className="ml-1">→</span></button>
    </div>
  </article>;
}
