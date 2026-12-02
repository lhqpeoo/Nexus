import { useEffect, useRef, useState, type FormEvent } from 'react';
import { toast } from 'sonner';
import { ApiError } from '../../../api/client';
import { vietnamDateTime } from '../../../utils/date-time';
import { isSellerReplyOverdue, useComplaintClock } from '../hooks/use-complaint-clock';
import { complaintStatusLabels, orderComplaintService, type OrderComplaint } from '../services/order-complaint-service';
import { ComplaintEvidence, ComplaintEvidenceInput } from './ComplaintEvidence';

interface Props {
  orderId?: string;
  orderCode: string;
  complaint?: OrderComplaint;
  onClose: () => void;
  onRefresh: () => Promise<void>;
  onCreated?: () => void;
}

const complaintReasons = [
  'Sai hoặc thiếu sản phẩm',
  'Sai tình trạng sản phẩm',
];

const buyerComplaintStatusLabels = {
  ...complaintStatusLabels,
  OPEN: 'Chờ bộ phận hỗ trợ tiếp nhận',
  IN_PROGRESS: 'Bộ phận hỗ trợ đang xem xét khiếu nại',
  SELLER_RESPONDED: 'Bộ phận hỗ trợ đang xem xét phản hồi của người bán',
  RESOLVED: 'Đã có kết quả xử lý',
};

export function BuyerOrderComplaintDialog({ orderId, orderCode, complaint, onClose, onRefresh, onCreated }: Props) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [reason, setReason] = useState('');
  const [customSubject, setCustomSubject] = useState('');
  const [description, setDescription] = useState('');
  const [photos, setPhotos] = useState<File[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [sentCode, setSentCode] = useState('');
  const complaintCode = complaint?.code || sentCode;
  const subject = reason === 'OTHER' ? customSubject.trim() : reason;
  const now = useComplaintClock(complaint ? [complaint] : undefined);
  const overdue = complaint && isSellerReplyOverdue(complaint, now);

  useEffect(() => { dialog.current?.showModal(); }, []);

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (!orderId || busy || complaint || sentCode || !subject || !description.trim() || !photos.length) return;
    setBusy(true);
    setError('');
    try {
      const result = await orderComplaintService.create(orderId, { subject, description }, photos);
      setSentCode(result.code);
      onCreated?.();
      toast.success('Đã gửi khiếu nại.');
      void onRefresh();
    } catch (cause) {
      if (cause instanceof ApiError && cause.code === 'ORDER_COMPLAINT_EXISTS') void onRefresh();
      setError(cause instanceof Error ? cause.message : 'Không gửi được khiếu nại.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <dialog ref={dialog} aria-labelledby="buyer-complaint-title"
      onCancel={event => { event.preventDefault(); if (!busy) onClose(); }}
      className="m-auto max-h-[calc(100dvh_-_2rem)] w-[calc(100%_-_2rem)] max-w-lg overflow-y-auto rounded-2xl border border-slate-200 bg-white p-6 shadow-xl backdrop:bg-slate-950/50">
      <h2 id="buyer-complaint-title" className="text-lg font-semibold text-slate-900">Khiếu nại đơn hàng</h2>
      <dl className="mt-2 flex flex-wrap gap-x-6 gap-y-2 text-xs text-slate-500">
        <div><dt>Mã đơn hàng</dt><dd className="mt-0.5 break-all font-medium text-slate-700">{orderCode}</dd></div>
        {complaintCode && <div><dt>Mã khiếu nại</dt><dd className="mt-0.5 break-all font-medium text-slate-700">{complaintCode}</dd></div>}
      </dl>

      {complaintCode ? (
        <section className="mt-4 space-y-3 text-sm text-slate-700">
          <dl className="space-y-3">
            <div className="rounded-lg bg-emerald-50 px-3 py-2.5">
              <dt className="text-xs font-medium text-emerald-800">Trạng thái khiếu nại</dt>
              <dd className="mt-1 font-semibold text-emerald-900">
                {overdue ? 'Người bán đã quá hạn phản hồi' : buyerComplaintStatusLabels[complaint?.status ?? 'OPEN']}
              </dd>
            </div>
            {complaint?.status === 'WAITING_SELLER' && complaint.sellerResponseDueAt && (
              <div className="text-xs text-slate-500">
                <dt>Hạn phản hồi của người bán</dt>
                <dd className="mt-1 font-medium text-slate-700">{vietnamDateTime(complaint.sellerResponseDueAt)}</dd>
              </div>
            )}
            <div>
              <dt className="font-semibold">Lý do khiếu nại</dt>
              <dd className="mt-1 break-words">{complaint?.subject ?? subject}</dd>
            </div>
            <div>
              <dt className="font-semibold">Nội dung khiếu nại</dt>
              <dd className="mt-1 whitespace-pre-wrap break-words">{complaint?.description ?? description}</dd>
            </div>
          </dl>
          <ComplaintEvidence label="Ảnh bằng chứng đã gửi" ids={complaint?.buyerImageIds} role="buyer" />
          {complaint?.resolution && <div className="rounded-lg bg-emerald-50 p-3">
            <h3 className="font-semibold">{complaint.sellerAtFault === null ? 'Kết quả xử lý' : complaint.sellerAtFault ? 'Người bán có lỗi' : 'Người bán không có lỗi'}</h3>
            <p className="mt-1 whitespace-pre-wrap break-words">{complaint.resolution}</p>
            <p className="mt-2 text-xs text-emerald-800">
              {complaint.allowReceiptConfirmation === true
                ? 'Bạn có thể xác nhận nhận hàng ở danh sách đơn.'
                : 'Đơn này chưa thể xác nhận nhận hàng.'}
            </p>
          </div>}
          <div className="flex justify-end"><button type="button" onClick={onClose} className="rounded-lg border border-slate-200 px-4 py-2">Đóng</button></div>
        </section>
      ) : (
        <form onSubmit={submit} className="mt-4 space-y-4 text-sm">
          <label className="block font-medium text-slate-700">Lý do khiếu nại
            <select required disabled={busy} value={reason} onChange={event => setReason(event.target.value)}
              className="mt-1.5 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 font-normal">
              <option value="" disabled hidden>Chọn lý do khiếu nại</option>
              {complaintReasons.map(item => <option key={item} value={item}>{item}</option>)}
              <option value="OTHER">Lý do khác</option>
            </select>
          </label>
          {reason === 'OTHER' && (
            <label className="block font-medium text-slate-700">Tiêu đề khác
              <input required maxLength={120} disabled={busy} value={customSubject} onChange={event => setCustomSubject(event.target.value)}
                className="mt-1.5 w-full rounded-lg border border-slate-200 px-3 py-2 font-normal" />
            </label>
          )}
          <label className="block font-medium text-slate-700">Nội dung khiếu nại
            <textarea required rows={4} maxLength={2000} disabled={busy} value={description} onChange={event => setDescription(event.target.value)}
              className="mt-1.5 w-full rounded-lg border border-slate-200 px-3 py-2 font-normal" />
          </label>
          <ComplaintEvidenceInput label="Ảnh bằng chứng" photos={photos} onChange={setPhotos} disabled={busy} />
          {error && <p role="alert" className="text-rose-700">{error}</p>}
          <div className="flex justify-end gap-2">
            <button type="button" onClick={onClose} disabled={busy} className="rounded-lg border border-slate-200 px-4 py-2">Đóng</button>
            <button type="submit" disabled={busy || !subject || !description.trim() || !photos.length}
              className="rounded-lg bg-emerald-700 px-4 py-2 font-semibold text-white disabled:opacity-50">
              {busy ? 'Đang gửi…' : 'Gửi khiếu nại'}
            </button>
          </div>
        </form>
      )}
    </dialog>
  );
}
