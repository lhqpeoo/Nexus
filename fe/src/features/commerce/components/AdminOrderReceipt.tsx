import { useOrderReceipt } from '../hooks/use-order-receipt';
import type { OrderPortal } from '../hooks/use-operator-order-updates';

export function AdminOrderReceipt({ orderId, portal }: { orderId: string; portal: OrderPortal }) {
  const state = useOrderReceipt(orderId, portal);
  const {data}=state;
  return <section className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5">
    <h2 className="font-semibold">Biên nhận</h2>
    {state.error&&<p role="alert" className="text-sm text-rose-700">{state.error} <button onClick={state.refresh} className="underline">Thử lại</button></p>}
    {!data&&state.loading&&<p role="status" className="text-sm text-slate-500">Đang tải…</p>}
    {data && (data.receipt
      ? <a href={`/receipts/${data.receipt.receiptId}`} className="block rounded-xl bg-emerald-50 p-3 text-sm font-semibold text-emerald-800">Xem / in biên nhận {data.receipt.number} →</a>
      : <p className="text-sm text-slate-500">Biên nhận được tự tạo sau khi đơn hoàn thành.</p>)}
  </section>;
}
