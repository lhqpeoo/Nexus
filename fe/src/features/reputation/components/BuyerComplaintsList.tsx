import { useEffect, useState } from 'react';
import { BuyerOrderComplaintDialog } from './BuyerOrderComplaintDialog';
import { isSellerReplyOverdue, useComplaintClock } from '../hooks/use-complaint-clock';
import { complaintStatusLabels, orderComplaintService, type OrderComplaint } from '../services/order-complaint-service';
import { vietnamDateTime } from '../../../utils/date-time';

export function BuyerComplaintsList({ complaintId, onCloseLinkedComplaint }: {
  complaintId?: string;
  onCloseLinkedComplaint: () => void;
}) {
  const [items, setItems] = useState<OrderComplaint[]>();
  const [error, setError] = useState('');
  const [reload, setReload] = useState(0);
  const [selected, setSelected] = useState(complaintId);
  const [page, setPage] = useState(1);
  const now = useComplaintClock(items);
  const detail = items?.find(item => item.id === selected);
  const pageCount = Math.max(1, Math.ceil((items?.length ?? 0) / 10));

  useEffect(() => {
    const controller = new AbortController();
    void orderComplaintService.listForBuyer(controller.signal).then(data => {
      if (!controller.signal.aborted) setItems(data);
    }).catch(cause => {
      if (!controller.signal.aborted) setError(cause instanceof Error ? cause.message : 'Không tải được khiếu nại.');
    });
    return () => controller.abort();
  }, [reload]);

  return <>
    <section aria-label="Danh sách khiếu nại" className="divide-y divide-slate-100 rounded-xl border border-slate-200 bg-white">
      {error && <div role="alert" className="p-5 text-sm text-rose-700">
        {error}<button type="button" className="ml-3 underline" onClick={() => { setError(''); setReload(value => value + 1); }}>Thử lại</button>
      </div>}
      {!error && !items && <p role="status" className="p-5 text-sm text-slate-600">Đang tải khiếu nại…</p>}
      {items?.length === 0 && <p className="p-5 text-sm text-slate-600">Bạn chưa gửi khiếu nại nào.</p>}
      {items && selected && !detail && <p role="alert" className="p-5 text-sm text-rose-700">Không tìm thấy khiếu nại trong tài khoản của bạn.</p>}
      {items?.slice((page - 1) * 10, page * 10).map(item => <article key={item.id} className="flex flex-wrap items-center justify-between gap-3 p-5">
        <div className="min-w-0">
          <p className="text-xs text-slate-600">{item.code} · {item.orderCode} · {vietnamDateTime(item.createdAt)}</p>
          <h2 className="mt-1 break-words font-semibold text-slate-900">{item.subject}</h2>
          <p className="mt-1 text-sm text-slate-600">{item.sellerName}</p>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <span className="rounded-full bg-emerald-50 px-3 py-1 text-xs font-medium text-emerald-800">
            {isSellerReplyOverdue(item, now) ? 'Quá hạn phản hồi' : complaintStatusLabels[item.status]}
          </span>
          <button type="button" className="rounded-lg border border-slate-200 px-3 py-2 text-sm text-emerald-800"
            onClick={() => setSelected(item.id)}>Xem chi tiết</button>
        </div>
      </article>)}
      {pageCount > 1 && <nav aria-label="Phân trang khiếu nại" className="flex items-center justify-end gap-3 p-4 text-sm">
        <button type="button" disabled={page === 1} onClick={() => setPage(page - 1)} className="disabled:opacity-40">Trước</button>
        <span>{page}/{pageCount}</span>
        <button type="button" disabled={page === pageCount} onClick={() => setPage(page + 1)} className="disabled:opacity-40">Sau</button>
      </nav>}
    </section>
    {detail && <BuyerOrderComplaintDialog key={detail.id} orderCode={detail.orderCode} complaint={detail}
      onClose={() => {
        setSelected(undefined);
        if (detail.id === complaintId) onCloseLinkedComplaint();
      }} onRefresh={async () => setReload(value => value + 1)} />}
  </>;
}
