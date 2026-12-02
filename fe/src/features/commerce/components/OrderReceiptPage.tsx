import { useEffect, useState } from 'react';
import { orderReceiptService } from '../services/order-receipt-service';
import type { ReceiptDocument } from '../types/order-receipt-types';
import { formatVnd } from '../../../utils/currency';
import { vietnamDateTime } from '../../../utils/date-time';

export function ReceiptContent({ receipt }: { receipt: ReceiptDocument }) {
  return <article className="mx-auto max-w-3xl space-y-7 rounded-2xl border border-slate-200 bg-white p-6 sm:p-10 print:border-0 print:p-0">
    <header className="flex flex-wrap justify-between gap-4 border-b border-slate-200 pb-6">
      <div><p className="font-bold text-emerald-800">NEXUS</p><h1 className="mt-3 text-2xl font-semibold">Biên nhận đơn hàng</h1>
        <p className="mt-2 text-sm text-slate-500">Biên nhận nội bộ của nền tảng</p></div>
      <div className="text-sm"><p className="break-all font-semibold">{receipt.number}</p>
        <p className="mt-2 text-slate-500">Ngày lập {vietnamDateTime(receipt.issuedAt)}</p></div>
    </header>
    <dl className="grid gap-4 text-sm sm:grid-cols-2">
      <div><dt className="text-slate-500">Đơn hàng</dt><dd className="mt-1 break-all font-medium">{receipt.orderCode}</dd></div>
      <div><dt className="text-slate-500">Ngày đặt</dt><dd className="mt-1">{vietnamDateTime(receipt.orderedAt)}</dd></div>
      <div><dt className="text-slate-500">Người nhận</dt><dd className="mt-1">{receipt.recipient || 'Chưa có thông tin'}</dd></div>
      <div><dt className="text-slate-500">Địa chỉ</dt><dd className="mt-1 leading-6">{receipt.address || 'Chưa có thông tin'}</dd></div>
    </dl>
    <div className="overflow-x-auto"><table className="w-full text-left text-sm">
      <thead className="border-y border-slate-200 bg-slate-50"><tr><th className="p-3">Sản phẩm</th><th className="p-3">SL</th><th className="p-3 text-right">Đơn giá</th><th className="p-3 text-right">Thành tiền</th></tr></thead>
      <tbody>{receipt.items.map(item => <tr key={item.itemId} className="border-b border-slate-100">
        <td className="p-3"><p>{item.name}</p><p className="mt-1 break-all text-xs text-slate-500">{item.sku}</p></td>
        <td className="p-3">{item.quantity}</td><td className="whitespace-nowrap p-3 text-right">{formatVnd(item.price)}</td>
        <td className="whitespace-nowrap p-3 text-right">{formatVnd(item.total)}</td></tr>)}</tbody>
    </table></div>
    <dl className="ml-auto max-w-sm space-y-3 text-sm">
      {[['Tạm tính',receipt.subtotal],['Giảm giá',receipt.discount],['Thuế',receipt.tax],['Phí giao',receipt.shipping],['Tổng giá trị đơn',receipt.total]]
        .map(([label,value]) => <div key={label} className="flex justify-between gap-4"><dt className="text-slate-500">{label}</dt><dd className="font-medium">{formatVnd(value)}</dd></div>)}
    </dl>
    <footer className="space-y-2 border-t border-slate-200 pt-5 text-xs leading-5 text-slate-500">
      <p>Tên, giá và số lượng theo dữ liệu được lưu lúc đặt hàng.</p>
      <p>{receipt.verified ? 'Đã kiểm tra tính toàn vẹn dữ liệu biên nhận.' : 'Biên nhận cũ chưa có mã kiểm tra tính toàn vẹn.'}</p>
      <p className="break-all">Mã biên nhận {receipt.receiptId}</p>
    </footer>
  </article>;
}

export interface OrderReceiptPageProps { receiptId: string; ordersPath: string }
export function OrderReceiptPage({ receiptId, ordersPath }: OrderReceiptPageProps) {
  const [receipt,setReceipt] = useState<ReceiptDocument>();
  const [error,setError] = useState('');
  const [retry,setRetry] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    setReceipt(undefined);setError('');
    void orderReceiptService.receipt(receiptId,controller.signal).then(data => {
      if (!controller.signal.aborted) setReceipt(data);
    }).catch(cause => {
      if (!controller.signal.aborted) setError(cause instanceof Error ? cause.message : 'Không thể tải biên nhận.');
    });
    return () => controller.abort();
  },[receiptId,retry]);
  return <main className="min-h-screen bg-slate-50 px-4 py-8 text-slate-900 print:bg-white print:p-0">
    <nav className="mx-auto mb-5 flex max-w-3xl justify-between gap-4 text-sm print:hidden">
      <a href={ordersPath} className="text-emerald-800 underline">← Về danh sách đơn hàng</a>
      {receipt && <button onClick={() => window.print()} className="rounded-xl bg-emerald-700 px-5 py-2.5 font-semibold text-white">In / lưu PDF</button>}
    </nav>
    {error ? <div role="alert" className="mx-auto max-w-3xl rounded-xl bg-rose-50 p-5 text-rose-800">{error}
      <button onClick={() => setRetry(value => value+1)} className="ml-3 underline">Thử lại</button></div>
      : receipt ? <ReceiptContent receipt={receipt} /> : <p role="status" className="text-center">Đang tải biên nhận…</p>}
  </main>;
}
