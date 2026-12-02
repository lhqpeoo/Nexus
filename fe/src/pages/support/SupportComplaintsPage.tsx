import { Pagination } from '../../components/ui/Pagination';
import { AdminWorkspaceHeader } from '../../components/shared/AdminWorkspaceHeader';
import { useEffect, useState } from 'react';
import { toast } from 'sonner';
import {
  complaintStatusLabels, orderComplaintService, type ComplaintStatus, type OrderComplaint,
} from '../../features/reputation/services/order-complaint-service';
import { vietnamDateTime } from '../../utils/date-time';
import { isSellerReplyOverdue, useComplaintClock } from '../../features/reputation/hooks/use-complaint-clock';
import { Link } from '../../components/ui/RouterShim';
import { ComplaintEvidence } from '../../features/reputation/components/ComplaintEvidence';

export function SupportComplaintsPage({ complaintId }: { complaintId?: string }) {
  const [status, setStatus] = useState<ComplaintStatus | ''>('');
  const [page, setPage] = useState(1);
  const [reload, setReload] = useState(0);
  const [result, setResult] = useState<{ items: OrderComplaint[]; hasNext: boolean }>();
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [selected, setSelected] = useState(complaintId ?? '');
  const [resolution, setResolution] = useState('');
  const [timeoutReason, setTimeoutReason] = useState('');
  const [receiptDecision, setReceiptDecision] = useState<'ALLOW' | 'BLOCK' | ''>('');
  const [faultDecision, setFaultDecision] = useState('');
  const [busy, setBusy] = useState(false);
  const now = useComplaintClock(result?.items);

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setError('');
    void orderComplaintService.listForSupport(page, status, controller.signal, complaintId).then(data => {
      if (!controller.signal.aborted) {
        if (!data.items.length && page > 1) setPage(page - 1);
        else setResult(data);
      }
    }).catch(cause => {
      if (!controller.signal.aborted) setError(cause instanceof Error ? cause.message : 'Không tải được khiếu nại.');
    }).finally(() => {
      if (!controller.signal.aborted) setLoading(false);
    });
    return () => controller.abort();
  }, [page, reload, status, complaintId]);

  useEffect(() => {
    const revalidate = () => setReload(value => value + 1);
    window.addEventListener('focus', revalidate);
    return () => window.removeEventListener('focus', revalidate);
  }, []);

  async function update(item: OrderComplaint, action: 'forward' | 'resolve') {
    const overdue = isSellerReplyOverdue(item, Date.now());
    if (busy || (action === 'resolve' && (!resolution.trim() || !receiptDecision || !faultDecision || (overdue && !timeoutReason.trim())))) return;
    setBusy(true);
    try {
      if (action === 'forward') await orderComplaintService.forward(item.id);
      else await orderComplaintService.resolve(item.id, resolution, faultDecision === 'FAULT', receiptDecision === 'ALLOW', overdue ? timeoutReason : undefined);
      const messages = {
        forward: 'Đã chuyển khiếu nại cho người bán.',
        resolve: 'Đã lưu kết quả xử lý.',
      };
      toast.success(messages[action]);
      setResolution('');
      setTimeoutReason('');
      setReceiptDecision('');
      setFaultDecision('');
    } catch (cause) {
      toast.error(cause instanceof Error ? cause.message : 'Không cập nhật được khiếu nại.');
    } finally {
      setReload(value => value + 1);
      setBusy(false);
    }
  }

  return (
    <section className="mx-auto max-w-[1500px] space-y-5">
      <AdminWorkspaceHeader section="Xử lý yêu cầu" title="Khiếu nại đơn hàng" description="Tiếp nhận khiếu nại và theo dõi phản hồi của người bán." />

      <div className="rounded-2xl border border-slate-200 bg-white shadow-sm">
        <div className="flex items-center justify-between gap-3 border-b border-slate-200 p-4">
          <h2 className="text-sm font-semibold text-slate-800">Danh sách khiếu nại</h2>
          {complaintId ? <Link to="/support/complaints" className="text-sm font-medium text-emerald-800">Quay lại danh sách</Link> :
          <select aria-label="Lọc theo trạng thái" value={status} disabled={busy}
            onChange={event => { setStatus(event.target.value as ComplaintStatus | ''); setPage(1); setSelected(''); setResolution(''); setReceiptDecision(''); }}
            className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm">
            <option value="">Tất cả trạng thái</option>
            {Object.entries(complaintStatusLabels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
          </select>}
        </div>

        {loading ? <p role="status" className="p-6 text-sm text-slate-500">Đang tải khiếu nại…</p>
          : error ? <div role="alert" className="flex flex-wrap items-center gap-3 p-6 text-sm text-rose-700">
            {error}<button type="button" onClick={() => setReload(value => value + 1)} className="font-semibold underline">Thử lại</button>
          </div>
          : !result?.items.length ? <p className="p-6 text-sm text-slate-500">Chưa có khiếu nại phù hợp.</p>
          : <div className="divide-y divide-slate-100">
            {result.items.map(item => {
              const overdue = isSellerReplyOverdue(item, now);
              return (
                <article key={item.id} className="p-4">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="min-w-0">
                      <p className="text-xs text-slate-500">{item.code} · {item.orderCode}</p>
                      <h3 className="mt-1 break-words text-sm font-semibold text-slate-900">{item.subject}</h3>
                      <p className="mt-1 text-xs text-slate-500">{item.requesterName} · {vietnamDateTime(item.createdAt)}</p>
                    </div>
                    <div className="flex items-center gap-3">
                      <span className="rounded-full bg-emerald-50 px-3 py-1 text-xs font-medium text-emerald-800">{overdue ? 'Quá hạn phản hồi' : complaintStatusLabels[item.status]}</span>
                      <button type="button" disabled={busy} aria-expanded={selected === item.id}
                        onClick={() => { setSelected(selected === item.id ? '' : item.id); setResolution(item.resolution ?? ''); setReceiptDecision(''); setFaultDecision(''); setTimeoutReason(''); }}
                        className="rounded-lg border border-slate-200 px-3 py-2 text-xs font-medium text-emerald-800 hover:bg-emerald-50">
                        {selected === item.id ? 'Thu gọn' : 'Xem chi tiết'}
                      </button>
                    </div>
                  </div>

                  {selected === item.id && <div className="mt-4 space-y-3 rounded-lg bg-slate-50 p-4 text-sm text-slate-700">
                    <p><strong>Người bán</strong> · {item.sellerName}</p>
                    {item.status === 'WAITING_SELLER' && item.sellerResponseDueAt && (
                      <p><strong>Hạn phản hồi</strong> · {vietnamDateTime(item.sellerResponseDueAt)}</p>
                    )}
                    {item.assigneeName && <p><strong>Người phụ trách</strong> · {item.assigneeName}</p>}
                    <div><h4 className="font-semibold">Nội dung khiếu nại</h4><p className="mt-1 whitespace-pre-wrap break-words">{item.description}</p></div>
                    <ComplaintEvidence label="Ảnh bằng chứng của người mua" ids={item.buyerImageIds} role="support" />
                    {(item.status === 'OPEN' || (item.status === 'IN_PROGRESS' && item.assignedToMe)) && (
                      <button type="button" onClick={() => void update(item, 'forward')} disabled={busy}
                        className="rounded-lg bg-emerald-700 px-4 py-2 font-semibold text-white disabled:opacity-50">
                        Xác nhận
                      </button>
                    )}
                    {item.sellerReply && <div className="rounded-lg border border-slate-200 bg-white p-3">
                      <h4 className="font-semibold">Phản hồi của người bán</h4>
                      <p className="mt-1 font-medium">{item.sellerReply.agrees ? 'Đồng ý với khiếu nại' : 'Không đồng ý với khiếu nại'}</p>
                      <p className="mt-1 whitespace-pre-wrap break-words">{item.sellerReply.message}</p>
                    </div>}
                    <ComplaintEvidence label="Ảnh bằng chứng đóng gói" ids={item.sellerImageIds} role="support" />
                    {item.assignedToMe && (item.status === 'SELLER_RESPONDED' || overdue || (item.status === 'RESOLVED' && item.allowReceiptConfirmation === null && item.sellerAtFault === null)) && (
                      <form onSubmit={event => { event.preventDefault(); void update(item, 'resolve'); }} className="space-y-2">
                        <label className="block font-semibold">Kết luận về người bán
                          <select required disabled={busy} value={faultDecision} onChange={event => setFaultDecision(event.target.value)}
                            className="mt-1 block w-full rounded-lg border border-slate-200 bg-white p-2 font-normal">
                            <option value="" disabled hidden>Chọn kết luận</option>
                            <option value="FAULT">Người bán có lỗi</option>
                            <option value="NO_FAULT">Người bán không có lỗi</option>
                          </select>
                        </label>
                        <label className="block font-semibold">Kết quả xử lý
                          <textarea required maxLength={2000} rows={3} disabled={busy} value={resolution} onChange={event => setResolution(event.target.value)}
                            className="mt-1 block w-full rounded-lg border border-slate-200 bg-white p-2 font-normal" />
                        </label>
                        {overdue && <label className="block font-semibold">Lý do xử lý khi quá hạn
                          <textarea required maxLength={1000} rows={2} disabled={busy} value={timeoutReason} onChange={event => setTimeoutReason(event.target.value)}
                            className="mt-1 block w-full rounded-lg border border-slate-200 bg-white p-2 font-normal" />
                        </label>}
                        <label className="block font-semibold">Buyer xác nhận nhận hàng
                          <select required disabled={busy} value={receiptDecision} onChange={event => setReceiptDecision(event.target.value as typeof receiptDecision)}
                            className="mt-1 block w-full rounded-lg border border-slate-200 bg-white p-2 font-normal">
                            <option value="" disabled hidden>Chọn theo kết quả xử lý</option>
                            <option value="ALLOW">Cho phép xác nhận</option>
                            <option value="BLOCK">Tiếp tục khóa xác nhận</option>
                          </select>
                        </label>
                        <button type="submit" disabled={busy || !resolution.trim() || !receiptDecision || !faultDecision || (overdue && !timeoutReason.trim())}
                          className="rounded-lg bg-emerald-700 px-4 py-2 font-semibold text-white disabled:opacity-50">Lưu kết quả</button>
                      </form>
                    )}
                    {item.resolution && <div>
                      <h4 className="font-semibold">{item.sellerAtFault === null ? 'Kết quả xử lý' : item.sellerAtFault ? 'Người bán có lỗi' : 'Người bán không có lỗi'}</h4>
                      <p className="mt-1 whitespace-pre-wrap break-words">{item.resolution}</p>
                      {item.allowReceiptConfirmation !== null && <p className="mt-1 text-xs text-slate-600">
                        {item.allowReceiptConfirmation ? 'Buyer có thể xác nhận nhận hàng.' : 'Buyer chưa thể xác nhận nhận hàng.'}
                      </p>}
                      <p className="mt-1 text-xs text-slate-500">{vietnamDateTime(item.updatedAt)}</p>
                    </div>}
                  </div>}
                </article>
              );
            })}
          </div>}
        {result && (page > 1 || result.hasNext) && !error && <footer className="flex justify-end border-t border-slate-100 bg-slate-50/60 px-5 py-3.5">
          <Pagination page={page} hasNext={result.hasNext} onPageChange={setPage} disabled={loading || busy} />
        </footer>}
      </div>
    </section>
  );
}
