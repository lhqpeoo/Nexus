import { Fragment, useEffect, useState, type FormEvent } from 'react';
import { ComplaintEvidence } from '../../features/reputation/components/ComplaintEvidence';
import { orderComplaintService, type SellerViolation } from '../../features/reputation/services/order-complaint-service';
import { vietnamDateTime } from '../../utils/date-time';

const decisionLabels: Record<SellerViolation['decisionSource'], string> = {
  SELLER_ACCEPTED: 'Người bán nhận lỗi',
  SUPPORT_REVIEW: 'Support xác nhận có lỗi',
  SUPPORT_TIMEOUT: 'Support kết luận sau khi quá hạn',
};

export function AdminSellerViolationsPage() {
  const [month, setMonth] = useState(() => new Intl.DateTimeFormat('sv-SE', {
    timeZone: 'Asia/Ho_Chi_Minh', year: 'numeric', month: '2-digit',
  }).format());
  const [sellerInput, setSellerInput] = useState('');
  const [seller, setSeller] = useState('');
  const [page, setPage] = useState(1);
  const [reload, setReload] = useState(0);
  const [result, setResult] = useState<{ items: SellerViolation[]; hasNext: boolean }>();
  const [error, setError] = useState('');
  const [selected, setSelected] = useState('');

  useEffect(() => {
    const controller = new AbortController();
    setResult(undefined);
    setError('');
    setSelected('');
    void orderComplaintService.listViolations(month, seller, page, controller.signal).then(data => {
      if (!controller.signal.aborted) setResult(data);
    }).catch(cause => {
      if (!controller.signal.aborted) setError(cause instanceof Error ? cause.message : 'Không tải được lịch sử vi phạm.');
    });
    return () => controller.abort();
  }, [month, seller, page, reload]);

  function search(event: FormEvent) {
    event.preventDefault();
    setPage(1);
    setSeller(sellerInput.trim());
  }

  return <section className="mx-auto max-w-[1500px] space-y-5">
    <header>
      <p className="text-xs text-slate-500">Tín nhiệm / Vi phạm người bán</p>
      <h1 className="mt-1 text-2xl font-semibold text-slate-900">Vi phạm người bán</h1>
    </header>
    <form onSubmit={search} className="flex flex-wrap items-end gap-3 rounded-xl border border-slate-200 bg-white p-4 text-sm">
      <label className="grid gap-1 text-slate-700">Tháng ghi nhận
        <input type="month" value={month} onChange={event => { if (event.target.value) { setMonth(event.target.value); setPage(1); } }}
          className="rounded-lg border border-slate-200 px-3 py-2" />
      </label>
      <label className="grid min-w-[210px] flex-1 gap-1 text-slate-700">Người bán
        <input value={sellerInput} maxLength={120} onChange={event => setSellerInput(event.target.value)} placeholder="Tên hoặc tên đăng nhập"
          className="rounded-lg border border-slate-200 px-3 py-2" />
      </label>
      <button type="submit" className="rounded-lg bg-emerald-700 px-4 py-2 font-semibold text-white">Tìm kiếm</button>
    </form>
    <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white">
      {error ? <p role="alert" className="p-5 text-sm text-rose-700">{error} <button type="button" onClick={() => setReload(value => value + 1)} className="font-medium underline">Thử lại</button></p>
        : !result ? <p role="status" className="p-5 text-sm text-slate-600">Đang tải lịch sử vi phạm…</p>
        : !result.items.length ? <p className="p-5 text-sm text-slate-600">Chưa có vi phạm phù hợp.</p>
        : <table className="w-full min-w-[880px] text-left text-sm">
          <thead className="bg-slate-50 text-xs text-slate-600"><tr>
            {['Người bán', 'Khiếu nại', 'Lần trong tháng', 'Điểm phạt', 'Điểm uy tín', 'Ngày ghi nhận', 'Thao tác'].map(label =>
              <th key={label} scope="col" className="px-4 py-3 font-semibold">{label}</th>)}
          </tr></thead>
          <tbody className="divide-y divide-slate-100">
            {result.items.map(item => <Fragment key={item.id}>
              <tr>
                <td className="px-4 py-3"><strong>{item.sellerName}</strong><p className="text-xs text-slate-500">{item.sellerUsername}</p></td>
                <td className="px-4 py-3">{item.complaintCode}<p className="text-xs text-slate-500">{item.orderCode}</p></td>
                <td className="px-4 py-3">{item.monthlyNumber}</td>
                <td className="px-4 py-3 font-semibold text-rose-700">−{item.penaltyPoints}</td>
                <td className="whitespace-nowrap px-4 py-3">{item.scoreBefore} → {item.scoreAfter}</td>
                <td className="px-4 py-3">{vietnamDateTime(item.createdAt)}</td>
                <td className="px-4 py-3"><button type="button" aria-expanded={selected === item.id}
                  onClick={() => setSelected(selected === item.id ? '' : item.id)} className="whitespace-nowrap rounded-lg border px-3 py-2 text-emerald-800">
                  {selected === item.id ? 'Thu gọn' : 'Chi tiết'}
                </button></td>
              </tr>
              {selected === item.id && <tr><td colSpan={7} className="space-y-3 bg-slate-50 px-4 py-4">
                <p className="font-semibold">{item.subject}</p>
                <p>{decisionLabels[item.decisionSource]} · {item.decidedBy}</p>
                <ComplaintEvidence label="Ảnh bằng chứng của người mua" ids={item.buyerImageIds} role="admin" />
                <ComplaintEvidence label="Ảnh bằng chứng đóng gói" ids={item.sellerImageIds} role="admin" />
              </td></tr>}
            </Fragment>)}
          </tbody>
        </table>}
      {result && (page > 1 || result.hasNext) && <nav aria-label="Phân trang vi phạm" className="flex items-center justify-end gap-3 border-t border-slate-100 p-4 text-sm">
        <button type="button" disabled={page === 1} onClick={() => setPage(page - 1)} className="disabled:opacity-40">Trước</button>
        <span>Trang {page}</span>
        <button type="button" disabled={!result.hasNext} onClick={() => setPage(page + 1)} className="disabled:opacity-40">Sau</button>
      </nav>}
    </div>
  </section>;
}
