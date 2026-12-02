import { AdminRowAction } from '../../../components/shared/AdminRowAction';
import { Pagination } from '../../../components/ui/Pagination';
import { AdminWorkspaceHeader } from '../../../components/shared/AdminWorkspaceHeader';
import { EmptyState } from '../../../components/ui/EmptyState';
import { useInventoryOptions, useSellerInventory } from '../hooks/use-seller-inventory';
import { inventoryQuantity, type InventoryQuery } from '../types/seller-inventory-types';
import { InventoryQuantityCards } from './InventoryQuantityCards';
import { InventoryProductIdentity } from './InventoryProductIdentity';
import { InventoryStockCard } from './InventoryStockCard';
export interface SellerInventoryListProps { onOpen: (inventoryId: string) => void }
export function SellerInventoryList({ onOpen }: SellerInventoryListProps) {
  const state = useSellerInventory(), settings = useInventoryOptions();
  const { query, data } = state;
  const filter = (changes: Partial<InventoryQuery>) => state.setQuery(current => ({ ...current, ...changes, page: 1 }));
  const button = 'rounded-lg border border-slate-200 bg-white px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50';
  return <div className="space-y-6 text-slate-800">
    <AdminWorkspaceHeader section="Vận hành bán hàng" title="Quản lý kho" description="Theo dõi số lượng hàng theo sản phẩm, mã SKU và kho." />
    {settings.options && <p className="rounded-xl border border-emerald-100 bg-emerald-50/60 px-4 py-3 text-xs leading-6 text-emerald-900">
      Kho mặc định: <strong>{settings.options.defaultWarehouseCode ?? 'Chưa cấu hình hợp lệ'}</strong> · {settings.options.multiWarehouseEnabled ? 'Hỗ trợ nhiều kho' : 'Đang sử dụng chế độ một kho'}.
      {' '}Có thể bán = Tổng tồn − Đang giữ chỗ − Không khả dụng.
    </p>}
    {settings.error && <p role="alert" className="rounded-lg bg-amber-50 p-3 text-sm text-amber-800">{settings.error} <button type="button" className="underline" onClick={settings.retry}>Thử lại</button></p>}
    <InventoryQuantityCards quantities={data?.summary} />
    <p className="rounded-xl bg-slate-50 px-4 py-3 text-xs leading-6 text-slate-600">Tổng tồn tự giảm khi vận đơn được cập nhật thành <strong>Đã lấy hàng</strong>. Bạn không cần xác nhận xuất kho riêng.</p>
    <p className="text-xs text-slate-500">Số liệu tổng hợp theo bộ lọc hiện tại · {data ? `${data.totalItems} bản ghi SKU – kho` : 'Đang tải dữ liệu'}</p>
    <section aria-label="Danh sách tồn kho" className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
      <div className="flex flex-wrap gap-3 border-b border-slate-100 p-4">
        <label className="min-w-48 flex-1"><span className="sr-only">Tìm sản phẩm hoặc SKU</span><input type="search" maxLength={120} value={query.q} onChange={event => filter({ q: event.target.value })} placeholder="Tìm tên sản phẩm hoặc mã SKU…" className="w-full rounded-lg border border-slate-200 px-3 py-2.5 text-sm outline-emerald-600" /></label>
        <label><span className="sr-only">Lọc theo kho</span><select value={query.warehouseId ?? ''} onChange={event => filter({ warehouseId: event.target.value || undefined })} className="max-w-64 rounded-lg border border-slate-200 px-3 py-2.5 text-sm"><option value="">Tất cả kho</option>{settings.options?.warehouses.map(w => <option key={w.warehouseId} value={w.warehouseId}>{w.warehouseName}</option>)}</select></label>
        <label><span className="sr-only">Tình trạng tồn kho</span><select value={query.status} onChange={event => filter({ status: event.target.value as InventoryQuery['status'] })} className="rounded-lg border border-slate-200 px-3 py-2.5 text-sm">
          <option value="ALL">Tất cả tình trạng</option><option value="AVAILABLE">Còn hàng có thể bán</option><option value="OUT_OF_STOCK">Hết hàng có thể bán</option><option value="RESERVED">Có hàng giữ chỗ</option><option value="UNAVAILABLE">Có hàng không khả dụng</option></select></label>
      </div>
      {state.loading ? <p role="status" className="p-12 text-center text-sm text-slate-500">Đang tải tồn kho…</p> : state.error ? <div role="alert" className="space-y-4 p-10 text-center text-sm text-rose-700"><p>{state.error}</p><button type="button" className={button} onClick={state.retry}>Thử lại</button></div>
        : !data?.items.length ? <EmptyState message="No Data" description="Chưa có tồn kho phù hợp. Sản phẩm được tạo với số lượng ban đầu sẽ xuất hiện tại đây." />
        : <><div className="grid gap-4 bg-slate-50/60 p-4 min-[1100px]:grid-cols-2 xl:hidden">{data.items.map(item => <InventoryStockCard key={item.inventoryId} item={item} onOpen={onOpen} />)}</div><div className="hidden overflow-x-auto xl:block"><table className="w-full min-w-[900px] text-left text-xs"><thead className="bg-slate-50 text-slate-500"><tr>{['Sản phẩm / Mã SKU', 'Kho', 'Tổng tồn', 'Có thể bán', 'Giữ chỗ', 'Không khả dụng', 'Thao tác'].map(label => <th scope="col" key={label} className="px-4 py-4 font-medium">{label}</th>)}</tr></thead>
          <tbody className="divide-y divide-slate-100">{data.items.map(item => <tr key={item.inventoryId} className="hover:bg-emerald-50/40">
            <td className="min-w-72 px-4 py-5"><InventoryProductIdentity item={item} compact /></td>
            <td className="max-w-40 px-4 py-5"><span className="block">{item.warehouseName}</span><span className="mt-1 block text-slate-500">{item.warehouseCode}</span></td>
            <td className="px-4 py-5 font-semibold">{inventoryQuantity(item.totalQuantity)}</td><td className="px-4 py-5 font-bold text-emerald-700">{inventoryQuantity(item.availableQuantity)}</td>
            <td className="px-4 py-5 text-amber-700">{inventoryQuantity(item.reservedQuantity)}</td><td className="px-4 py-5 text-rose-700">{inventoryQuantity(item.unavailableQuantity)}</td>
            <td className="px-4 py-5"><AdminRowAction action="view" label={"Xem kho của " + item.productName + " · " + item.skuCode} onClick={() => onOpen(item.inventoryId)} /></td>
          </tr>)}</tbody></table></div></>}
      {data && data.totalItems > 0 && !state.loading && !state.error && <footer className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 bg-slate-50/60 px-5 py-3.5 text-xs text-slate-500"><span>{data.totalItems} bản ghi</span><Pagination page={data.page} totalPages={data.totalPages} onPageChange={page => state.setQuery(current => ({ ...current, page }))} /></footer>}
    </section>
  </div>;
}
