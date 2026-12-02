import { Pagination } from '../../components/ui/Pagination';
import { AdminWorkspaceHeader } from '../../components/shared/AdminWorkspaceHeader';
import { useEffect, useState, type FormEvent } from 'react';
import { toast } from 'sonner';
import { isSellerReplyOverdue, useComplaintClock } from '../../features/reputation/hooks/use-complaint-clock';
import { vietnamDateTime } from '../../utils/date-time';
import { Link } from '../../components/ui/RouterShim';
import { ComplaintEvidence, ComplaintEvidenceInput } from '../../features/reputation/components/ComplaintEvidence';
import {
  complaintStatusLabels, orderComplaintService, type OrderComplaint,
} from '../../features/reputation/services/order-complaint-service';

export function SellerComplaintsPage({ complaintId }: { complaintId?: string }) {
  const [page, setPage] = useState(1);
  const [reload, setReload] = useState(0);
  const [result, setResult] = useState<{ items: OrderComplaint[]; hasNext: boolean }>();
  const [selected, setSelected] = useState(complaintId);
  const [decision, setDecision] = useState<'AGREE' | 'DISAGREE' | ''>('');
  const [message, setMessage] = useState('');
  const [photos, setPhotos] = useState<File[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [submitError, setSubmitError] = useState('');
  const now = useComplaintClock(result?.items);

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setError('');
    void orderComplaintService.listForSeller(page, controller.signal, complaintId).then(data => {
      if (controller.signal.aborted) return;
      if (!data.items.length && page > 1) setPage(page - 1);
      else setResult(data);
    }).catch(cause => {
      if (!controller.signal.aborted) setError(cause instanceof Error ? cause.message : 'Không tải được khiếu nại.');
    }).finally(() => {
      if (!controller.signal.aborted) setLoading(false);
    });
    return () => controller.abort();
  }, [page, reload, complaintId]);

  useEffect(() => {
    const revalidate = () => setReload(value => value + 1);
    window.addEventListener('focus', revalidate);
    return () => window.removeEventListener('focus', revalidate);
  }, []);

  async function respond(event: FormEvent, item: OrderComplaint) {
    event.preventDefault();
    if (busy || !decision || (decision === 'DISAGREE' && (!message.trim() || !photos.length)) || isSellerReplyOverdue(item, Date.now())) return;
    setBusy(true);
    setSubmitError('');
    try {
      await orderComplaintService.respond(item.id, decision === 'AGREE', decision === 'DISAGREE' ? message : '', decision === 'DISAGREE' ? photos : []);
      toast.success(decision === 'AGREE' ? 'Đã ghi nhận vi phạm và cập nhật điểm uy tín.' : 'Đã gửi phản đối cho Support.');
      setDecision('');
      setMessage('');
      setPhotos([]);
      setReload(value => value + 1);
    } catch (cause) {
      setSubmitError(cause instanceof Error ? cause.message : 'Không gửi được phản hồi.');
    } finally {
      setBusy(false);
    }
  }

  function toggle(id: string) {
    setSelected(selected === id ? undefined : id);
    setDecision('');
    setMessage('');
    setPhotos([]);
    setSubmitError('');
  }

  return (
    <section className="space-y-6">
      <AdminWorkspaceHeader section="Vận hành bán hàng" title="Khiếu nại đơn hàng" description="Xem và phản hồi khiếu nại về đơn hàng của gian hàng.">
        {complaintId && <Link to="/seller/complaints" className="text-sm font-medium text-emerald-800">Quay lại danh sách</Link>}
      </AdminWorkspaceHeader>
      <div className="rounded-2xl border border-slate-200 bg-white shadow-sm">
        {loading ? <p role="status" className="p-6 text-sm text-slate-500">Đang tải khiếu nại…</p>
          : error ? <div role="alert" className="flex flex-wrap items-center gap-3 p-6 text-sm text-rose-700">
            {error}<button type="button" onClick={() => setReload(value => value + 1)} className="font-semibold underline">Thử lại</button>
          </div>
          : !result?.items.length ? <p className="p-6 text-sm text-slate-500">Chưa có khiếu nại được chuyển đến gian hàng.</p>
          : <div className="divide-y divide-slate-100">
            {result.items.map(item => {
              const overdue = isSellerReplyOverdue(item, now);
              const repeatsSellerReply = item.sellerReply?.agrees && item.sellerAtFault === true
                && item.resolution?.trim() === item.sellerReply.message.trim();
              return (
                <article key={item.id} className="p-4">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="min-w-0">
                      <p className="text-xs text-slate-500">{item.code} · {item.orderCode}</p>
                      <h2 className="mt-1 break-words text-sm font-semibold text-slate-900">{item.subject}</h2>
                    </div>
                    <div className="flex items-center gap-3">
                      <span className="rounded-full bg-emerald-50 px-3 py-1 text-xs font-medium text-emerald-800">{overdue ? 'Quá hạn phản hồi' : complaintStatusLabels[item.status]}</span>
                      <button type="button" disabled={busy} aria-expanded={selected === item.id} onClick={() => toggle(item.id)}
                        className="rounded-lg border border-slate-200 px-3 py-2 text-xs font-medium text-emerald-800 hover:bg-emerald-50">
                        {selected === item.id ? 'Thu gọn' : 'Xem chi tiết'}
                      </button>
                    </div>
                  </div>
                  {selected === item.id && <div className="mt-5 divide-y divide-slate-200 rounded-xl border border-slate-200 bg-slate-50/80 text-sm text-slate-700">
                    <div className="space-y-4 p-4 sm:p-5">
                      <div>
                        <h3 className="font-semibold text-slate-900">Nội dung khiếu nại</h3>
                        <p className="mt-2 leading-relaxed whitespace-pre-wrap wrap-anywhere">{item.description}</p>
                      </div>
                      {item.status === 'WAITING_SELLER' && item.sellerResponseDueAt && (
                        <p className="text-xs text-slate-600"><strong className="font-semibold">Hạn phản hồi</strong> · {vietnamDateTime(item.sellerResponseDueAt)}</p>
                      )}
                      <ComplaintEvidence label="Ảnh bằng chứng của người mua" ids={item.buyerImageIds} role="seller" />
                    </div>
                    {item.status === 'WAITING_SELLER' && !overdue && (
                      <form onSubmit={event => void respond(event, item)} className="space-y-4 p-4 sm:p-5">
                        <div className="flex flex-wrap gap-2" role="group" aria-label="Ý kiến của bạn">
                          <button type="button" disabled={busy} aria-pressed={decision === 'AGREE'} onClick={() => setDecision('AGREE')}
                            className="rounded-lg border border-emerald-200 bg-white px-4 py-2 font-semibold text-emerald-800 aria-pressed:bg-emerald-100">Đồng ý</button>
                          <button type="button" disabled={busy} aria-pressed={decision === 'DISAGREE'} onClick={() => setDecision('DISAGREE')}
                            className="rounded-lg border border-rose-200 bg-white px-4 py-2 font-semibold text-rose-800 aria-pressed:bg-rose-100">Phản đối</button>
                        </div>
                        {decision === 'AGREE' && <p className="text-sm text-slate-600">Khi bạn xác nhận, vi phạm và mức trừ điểm uy tín sẽ được ghi nhận ngay.</p>}
                        {decision === 'DISAGREE' && <label className="block font-semibold">Lý do phản đối
                          <textarea required rows={3} maxLength={2000} disabled={busy} value={message} onChange={event => setMessage(event.target.value)}
                            className="mt-1 block w-full rounded-lg border border-slate-200 bg-white p-2 font-normal" />
                        </label>}
                        {decision === 'DISAGREE' && <ComplaintEvidenceInput label="Ảnh bằng chứng đóng gói" photos={photos} disabled={busy} onChange={setPhotos} />}
                        {submitError && <p role="alert" className="text-rose-700">{submitError}</p>}
                        {decision && <button type="submit" disabled={busy || (decision === 'DISAGREE' && (!message.trim() || !photos.length))}
                          className="rounded-lg bg-emerald-700 px-4 py-2 font-semibold text-white disabled:opacity-50">
                          {busy ? 'Đang gửi…' : decision === 'AGREE' ? 'Xác nhận có lỗi' : 'Gửi phản đối'}
                        </button>}
                      </form>
                    )}
                    {(item.sellerReply || item.sellerImageIds?.length > 0) && <div className="space-y-4 p-4 sm:p-5">
                      {item.sellerReply && <div>
                        <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                          <h3 className="font-semibold text-slate-900">Phản hồi đã gửi</h3>
                          <span className={`rounded-md px-2.5 py-1 text-xs font-medium ${item.sellerReply.agrees ? 'bg-emerald-100 text-emerald-800' : 'bg-amber-100 text-amber-900'}`}>
                            {item.sellerReply.agrees ? 'Đồng ý với khiếu nại' : 'Phản đối khiếu nại'}
                          </span>
                        </div>
                        <p className="mt-2 leading-relaxed whitespace-pre-wrap wrap-anywhere">{item.sellerReply.message}</p>
                      </div>}
                      <ComplaintEvidence label="Ảnh bằng chứng đóng gói" ids={item.sellerImageIds} role="seller" />
                    </div>}
                    {item.resolution && !repeatsSellerReply && <div className="p-4 sm:p-5">
                      <h3 className="font-semibold text-slate-900">{item.sellerAtFault === null ? 'Kết quả xử lý' : item.sellerAtFault ? 'Người bán có lỗi' : 'Người bán không có lỗi'}</h3>
                      <p className="mt-2 leading-relaxed whitespace-pre-wrap wrap-anywhere">{item.resolution}</p>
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
