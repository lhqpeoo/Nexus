import { inventoryDate, type MovementPage } from '../types/seller-inventory-types';
import { EmptyState } from '../../../components/ui/EmptyState';
export interface InventoryMovementListProps { data?: MovementPage; loading: boolean; error: string; onPage: (page: number) => void; onRetry: () => void }
const movementLabels: Record<string, string> = { INBOUND: 'Nhập kho', OUTBOUND: 'Xuất kho', ADJUSTMENT: 'Điều chỉnh trạng thái hàng', RESERVE: 'Giữ chỗ', RESERVED: 'Giữ chỗ', RELEASE: 'Giải phóng giữ chỗ', COMMIT: 'Xuất hàng đã giữ', SHIPMENT: 'Xuất giao hàng' };
export function InventoryMovementList({ data, loading, error, onPage, onRetry }: InventoryMovementListProps) {
  return <section aria-label="Lịch sử biến động kho" className="overflow-hidden rounded-xl border border-emerald-900/10 bg-white">
    <div className="border-b border-slate-100 p-5"><h2 className="font-bold">Lịch sử biến động kho</h2><p className="mt-2 text-xs leading-5 text-slate-500">Mỗi lần nhập, xuất hoặc điều chỉnh đều được ghi lại. Lịch sử chỉ được xem, không sửa hoặc xóa.</p></div>
    {loading ? <p role="status" className="p-10 text-center text-sm text-slate-500">Đang tải lịch sử…</p> : error ? <div role="alert" className="space-y-3 p-8 text-sm text-rose-700"><p>{error}</p><button type="button" className="underline" onClick={onRetry}>Thử lại</button></div> : !data?.items.length ? <EmptyState message="No Data" description="Chưa có biến động cho mã hàng tại kho này." /> : <>
      <div className="overflow-x-auto"><table className="w-full min-w-[680px] text-left text-xs"><thead className="bg-slate-50 text-slate-500"><tr>{['Thời gian', 'Loại biến động', 'Thay đổi tổng tồn', 'Nội dung / Lý do'].map(label => <th key={label} scope="col" className="px-5 py-4 font-medium">{label}</th>)}</tr></thead><tbody className="divide-y divide-slate-100">{data.items.map(item => <tr key={item.movementId}>
        <td className="whitespace-nowrap px-5 py-4">{inventoryDate(item.createdAt)}</td><td className="px-5 py-4 font-semibold">{movementLabels[item.movementType] ?? 'Biến động tồn kho'}</td>
        <td className={`px-5 py-4 font-bold ${item.quantityDelta > 0 ? 'text-emerald-700' : item.quantityDelta < 0 ? 'text-rose-700' : 'text-slate-500'}`}>{item.quantityDelta > 0 ? '+' : ''}{item.quantityDelta.toLocaleString('vi-VN')}</td>
        <td className="max-w-md whitespace-pre-wrap break-words px-5 py-4 leading-6 text-slate-600">{item.note === 'Initial product stock' ? 'Tồn kho ban đầu khi tạo sản phẩm' : item.note ?? 'Không có ghi chú'}</td>
      </tr>)}</tbody></table></div>
      <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 px-5 py-4 text-xs text-slate-500"><span>{data.totalItems} biến động · Trang {data.page}/{data.totalPages}</span><div className="flex gap-3"><button type="button" disabled={data.page <= 1} onClick={() => onPage(data.page - 1)} className="rounded-lg border border-slate-200 px-3 py-2 disabled:opacity-50">← Trước</button><button type="button" disabled={data.page >= data.totalPages} onClick={() => onPage(data.page + 1)} className="rounded-lg border border-slate-200 px-3 py-2 disabled:opacity-50">Sau →</button></div></div>
    </>}
  </section>;
}
