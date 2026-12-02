import { useState } from 'react';
import { useInventoryOptions } from '../hooks/use-seller-inventory';
import { useSellerInventoryDetail } from '../hooks/use-seller-inventory-detail';
import { inventoryDate } from '../types/seller-inventory-types';
import { InventoryQuantityCards } from './InventoryQuantityCards';
import { InventoryMovementList } from './InventoryMovementList';
import { InventoryAdjustmentDialog } from './InventoryAdjustmentDialog';
import { InventoryProductIdentity } from './InventoryProductIdentity';
export interface SellerInventoryDetailProps { inventoryId: string }
export function SellerInventoryDetail({ inventoryId }: SellerInventoryDetailProps) {
  const state = useSellerInventoryDetail(inventoryId), settings = useInventoryOptions();
  const [adjusting, setAdjusting] = useState(false), [notice, setNotice] = useState('');
  const item = state.item;
  return <div className="space-y-6 text-slate-800">
    <div className="flex flex-wrap justify-between gap-4"><div><a href="#/seller/inventory" className="text-xs text-emerald-700">← Quản lý kho</a><h1 className="mt-2 text-2xl font-semibold tracking-tight text-slate-900">Chi tiết tồn kho</h1><p className="mt-2 text-sm text-slate-500">Theo dõi và điều chỉnh một mã hàng tại kho.</p></div>
      <div className="flex items-start gap-2">
        {settings.options?.canAdjust && <button type="button" disabled={!item || adjusting || item.warehouseStatus !== 'ACTIVE' || item.skuStatus !== 'ACTIVE'} onClick={() => { setNotice(''); setAdjusting(true); }} className="rounded-lg bg-emerald-700 px-4 py-2.5 text-xs font-semibold text-white disabled:opacity-50">Điều chỉnh tồn kho</button>}</div></div>
    {notice && <p role="status" className="rounded-lg bg-emerald-50 p-4 text-sm text-emerald-800">{notice}</p>}
    {state.loading ? <p role="status" className="p-10 text-center text-sm text-slate-500">Đang tải chi tiết tồn kho…</p> : state.error ? <div role="alert" className="space-y-3 rounded-xl border border-rose-100 bg-white p-8 text-sm text-rose-700"><p>{state.error}</p><button type="button" className="underline" onClick={state.refresh}>Thử lại</button></div> : item && <>
      <section className="rounded-xl border border-emerald-900/10 bg-white p-5"><div className="flex flex-wrap justify-between gap-4"><InventoryProductIdentity item={item} /><div className="text-xs leading-6 text-slate-500"><strong className="text-slate-800">{item.warehouseName}</strong><p>{item.warehouseCode} · {item.warehouseStatus === 'ACTIVE' ? 'Kho đang hoạt động' : 'Kho ngừng hoạt động'}</p><p>Cập nhật: {inventoryDate(item.updatedAt)}</p></div></div>
        <a href={`#/seller/products/${encodeURIComponent(item.productId)}`} className="mt-4 inline-block text-xs font-semibold text-emerald-700">Xem sản phẩm →</a></section>
      <InventoryQuantityCards quantities={item} />
      <p className="text-xs leading-6 text-slate-500">Hàng giữ chỗ được quản lý bởi luồng đơn hàng/đấu giá. Thao tác kho không thể xuất hoặc chuyển hàng đang giữ chỗ sang không khả dụng.</p>
      {settings.error && <p role="alert" className="text-sm text-amber-800">{settings.error} <button type="button" className="underline" onClick={settings.retry}>Thử lại cấu hình</button></p>}
      {settings.options && !settings.options.canAdjust && <p className="text-xs text-slate-500">Bạn có quyền xem kho. Cần quyền sửa sản phẩm để điều chỉnh số lượng.</p>}
      <InventoryMovementList data={state.movements} loading={state.ledgerLoading} error={state.ledgerError} onPage={state.setPage} onRetry={state.refresh} />
      {adjusting && <InventoryAdjustmentDialog key={item.inventoryId} item={item} onClose={() => setAdjusting(false)} onReload={() => { setAdjusting(false); state.refresh(); }} onSaved={() => { setAdjusting(false); setNotice('Đã lưu điều chỉnh tồn kho và ghi nhận lịch sử.'); state.refresh(); }} />}
    </>}
  </div>;
}
