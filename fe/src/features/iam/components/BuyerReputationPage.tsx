import { useCallback, useEffect, useState } from 'react';
import { toast } from 'sonner';
import { Icon } from '../../../components/common/primitives';
import { navigateToPath } from '../../../components/ui/RouterShim';
import {
  reputationService,
  type UserEligibleRatingTransaction,
  type UserReputationSummary,
} from '../services/reputation-service';
import { vietnamDateTime } from '../../../utils/date-time';

const TRUST_LABEL: Record<
  UserReputationSummary['trustLevel'],
  { label: string; badgeCls: string; barCls: string }
> = {
  HIGH: {
    label: 'Uy tín cao',
    badgeCls: 'bg-emerald-100 text-emerald-800 border border-emerald-200',
    barCls: 'bg-emerald-600',
  },
  NORMAL: {
    label: 'Đạt chuẩn giao dịch',
    badgeCls: 'bg-blue-50 text-blue-700 border border-blue-200',
    barCls: 'bg-blue-600',
  },
  LOW: {
    label: 'Cần lưu ý',
    badgeCls: 'bg-amber-50 text-amber-800 border border-amber-200',
    barCls: 'bg-amber-500',
  },
  RESTRICTED: {
    label: 'Đang hạn chế',
    badgeCls: 'bg-rose-50 text-rose-700 border border-rose-200',
    barCls: 'bg-rose-500',
  },
};

function formatVnd(amount: number): string {
  return `${new Intl.NumberFormat('vi-VN').format(Math.round(amount))} đ`;
}

export function BuyerReputationPage() {
  const [data, setData] = useState<UserReputationSummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [activeTab, setActiveTab] = useState<'history' | 'received' | 'rate'>('history');

  // Rating modal state
  const [selectedTx, setSelectedTx] = useState<UserEligibleRatingTransaction | null>(null);
  const [ratingScore, setRatingScore] = useState(5);
  const [ratingComment, setRatingComment] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const loadReputation = useCallback(async (signal?: AbortSignal) => {
    setLoading(true);
    setError('');
    try {
      const res = await reputationService.getMyReputation('BUYER', signal);
      if (!signal?.aborted) setData(res);
    } catch (err) {
      if (!signal?.aborted) {
        setError(err instanceof Error ? err.message : 'Không thể tải thông tin uy tín lúc này.');
      }
    } finally {
      if (!signal?.aborted) setLoading(false);
    }
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    void loadReputation(controller.signal);
    return () => controller.abort();
  }, [loadReputation]);

  const handleSubmitRating = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedTx || submitting) return;
    setSubmitting(true);
    try {
      const updatedTx = await reputationService.submitRating({
        orderId: selectedTx.orderId,
        score: ratingScore,
        comment: ratingComment.trim() || undefined,
      });
      setData((prev) =>
        prev
          ? {
              ...prev,
              eligibleTransactions: prev.eligibleTransactions.map((tx) =>
                tx.orderId === updatedTx.orderId ? updatedTx : tx,
              ),
            }
          : prev,
      );
      setSelectedTx(null);
      setRatingComment('');
      setRatingScore(5);
      toast.success('Cảm ơn bạn! Đánh giá đã được ghi nhận.');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Không thể gửi đánh giá lúc này.');
    } finally {
      setSubmitting(false);
    }
  };

  if (loading && !data) {
    return (
      <main className="mx-auto max-w-[1180px] p-6 sm:p-8">
        <div role="status" className="rounded-2xl border border-slate-200 bg-white p-14 text-center text-xs text-slate-400">
          Đang tải hồ sơ uy tín...
        </div>
      </main>
    );
  }

  if (error && !data) {
    return (
      <main className="mx-auto max-w-[1180px] p-6 sm:p-8">
        <div role="alert" className="flex flex-col items-center gap-3 rounded-2xl border border-rose-200 bg-rose-50 p-8 text-center">
          <p className="text-sm font-semibold text-rose-700">{error}</p>
          <button
            type="button"
            onClick={() => void loadReputation()}
            className="cursor-pointer rounded-xl bg-rose-600 px-4 py-2 text-xs font-semibold text-white hover:bg-rose-700"
          >
            Thử lại
          </button>
        </div>
      </main>
    );
  }

  if (!data) return null;

  const trustMeta = TRUST_LABEL[data.trustLevel];
  const pendingRatingsCount = data.eligibleTransactions.filter((t) => !t.reviewed).length;

  return (
    <main className="mx-auto max-w-[1180px] space-y-6 p-4 pb-16 sm:p-6 lg:p-8">
      {/* Header */}
      <header>
        <nav aria-label="Đường dẫn" className="mb-1 flex items-center gap-2 text-xs text-slate-400">
          <button
            type="button"
            onClick={() => navigateToPath('/buyer')}
            className="cursor-pointer transition hover:text-emerald-700"
          >
            Trang chủ
          </button>
          <span>/</span>
          <span className="font-medium text-slate-700">Uy tín tài khoản</span>
        </nav>
        <h1 className="text-2xl font-bold tracking-tight text-slate-900">Uy tín của tôi</h1>
        <p className="mt-1 text-xs text-slate-500">
          Theo dõi điểm tin cậy, quyền lợi mua sắm và đánh giá giao dịch của bạn trên NEXUS.
        </p>
      </header>

      {/* Main Score Overview Card */}
      <section className="rounded-2xl border border-emerald-200/70 bg-gradient-to-br from-emerald-50/90 via-white to-white p-6 shadow-2xs">
        <div className="grid gap-6 md:grid-cols-[1.2fr_1fr]">
          <div className="space-y-3">
            <div className="flex flex-wrap items-center gap-2.5">
              <span className="text-xs font-bold uppercase tracking-wide text-emerald-800/80">
                Điểm uy tín hiện tại
              </span>
              <span className={`rounded-full px-2.5 py-0.5 text-[11px] font-bold ${trustMeta.badgeCls}`}>
                {trustMeta.label}
              </span>
            </div>
            <div className="flex items-baseline gap-1.5">
              <span className="text-4xl font-black tracking-tight text-emerald-800">
                {data.reputationScore}
              </span>
              <span className="text-sm font-semibold text-slate-400">/ 100 điểm</span>
            </div>
            <div className="h-2.5 w-full max-w-md overflow-hidden rounded-full bg-slate-100">
              <div
                className={`h-full rounded-full transition-all duration-500 ${trustMeta.barCls}`}
                style={{ width: `${Math.min(100, Math.max(0, data.reputationScore))}%` }}
              />
            </div>
            <p className="text-xs text-slate-500">
              Cập nhật gần nhất: <strong className="text-slate-700">{vietnamDateTime(data.updatedAt)}</strong>
            </p>
          </div>

          <div className="flex flex-col justify-center gap-2.5 rounded-xl border border-slate-200/70 bg-white p-4 text-xs">
            <div className="text-[11px] font-bold uppercase tracking-wide text-slate-400">
              Quyền lợi tài khoản
            </div>
            <div className="flex items-center justify-between">
              <span className="text-slate-600">Tham gia đấu giá trực tuyến</span>
              <span
                className={`rounded-full px-2.5 py-0.5 text-[11px] font-bold ${
                  data.canBid ? 'bg-emerald-50 text-emerald-700' : 'bg-rose-50 text-rose-700'
                }`}
              >
                {data.canBid ? '✓ Đủ điều kiện' : `Cần ít nhất ${data.minReputationToBid} điểm`}
              </span>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-slate-600">Mua hàng trực tiếp</span>
              <span
                className={`rounded-full px-2.5 py-0.5 text-[11px] font-bold ${
                  data.canBuy ? 'bg-emerald-50 text-emerald-700' : 'bg-amber-50 text-amber-800'
                }`}
              >
                {data.canBuy ? '✓ Đủ điều kiện' : `Cần ít nhất ${data.minReputationToBuy} điểm`}
              </span>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-slate-600">Tỷ lệ hoàn tất giao dịch</span>
              <strong className="text-emerald-700">{data.stats.completionRate}%</strong>
            </div>
          </div>
        </div>
      </section>

      {/* 4 KPI Cards */}
      <section className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <div className="rounded-2xl border border-slate-200/80 bg-white p-4 shadow-2xs">
          <span className="text-[11px] font-semibold uppercase text-slate-400">Tổng giao dịch</span>
          <div className="mt-2 text-2xl font-bold text-slate-900">
            {data.stats.totalTransactions.toLocaleString('vi-VN')}
          </div>
          <p className="mt-1 text-[11px] text-slate-500">Đơn hàng đã đặt trên sàn</p>
        </div>
        <div className="rounded-2xl border border-slate-200/80 bg-white p-4 shadow-2xs">
          <span className="text-[11px] font-semibold uppercase text-slate-400">Giao dịch thành công</span>
          <div className="mt-2 text-2xl font-bold text-emerald-700">
            {data.stats.completedTransactions.toLocaleString('vi-VN')}
          </div>
          <p className="mt-1 text-[11px] text-slate-500">Đã thanh toán &amp; hoàn tất</p>
        </div>
        <div className="rounded-2xl border border-slate-200/80 bg-white p-4 shadow-2xs">
          <span className="text-[11px] font-semibold uppercase text-slate-400">Đơn đã hủy</span>
          <div className="mt-2 text-2xl font-bold text-rose-600">
            {data.stats.cancelledTransactions.toLocaleString('vi-VN')}
          </div>
          <p className="mt-1 text-[11px] text-slate-500">Hủy hoặc hoàn tiền</p>
        </div>
        <div className="rounded-2xl border border-slate-200/80 bg-white p-4 shadow-2xs">
          <span className="text-[11px] font-semibold uppercase text-slate-400">Đấu giá đã thắng</span>
          <div className="mt-2 text-2xl font-bold text-amber-600">
            {data.stats.wonAuctions.toLocaleString('vi-VN')}
          </div>
          <p className="mt-1 text-[11px] text-slate-500">Phiên đấu giá thắng cuộc</p>
        </div>
      </section>

      {/* Tabs Workspace */}
      <section className="overflow-hidden rounded-2xl border border-slate-200/80 bg-white shadow-2xs">
        <div className="flex items-center gap-2 overflow-x-auto border-b border-slate-200/70 px-5 sm:gap-5">
          <button
            type="button"
            onClick={() => setActiveTab('history')}
            className={`cursor-pointer whitespace-nowrap border-b-2 py-3.5 text-xs font-semibold transition ${
              activeTab === 'history'
                ? 'border-emerald-600 text-emerald-700'
                : 'border-transparent text-slate-500 hover:text-slate-800'
            }`}
          >
            Lịch sử điểm uy tín ({data.history.length})
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('received')}
            className={`cursor-pointer whitespace-nowrap border-b-2 py-3.5 text-xs font-semibold transition ${
              activeTab === 'received'
                ? 'border-emerald-600 text-emerald-700'
                : 'border-transparent text-slate-500 hover:text-slate-800'
            }`}
          >
            Đánh giá từ người bán ({data.receivedRatings.length})
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('rate')}
            className={`flex cursor-pointer items-center gap-1.5 whitespace-nowrap border-b-2 py-3.5 text-xs font-semibold transition ${
              activeTab === 'rate'
                ? 'border-emerald-600 text-emerald-700'
                : 'border-transparent text-slate-500 hover:text-slate-800'
            }`}
          >
            <span>Đánh giá giao dịch</span>
            {pendingRatingsCount > 0 && (
              <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-bold text-emerald-800">
                {pendingRatingsCount} chờ
              </span>
            )}
          </button>
        </div>

        <div className="p-5 sm:p-6">
          {activeTab === 'history' && (
            data.history.length === 0 ? (
              <div className="rounded-xl bg-slate-50 p-10 text-center text-xs text-slate-400">
                Tài khoản của bạn chưa có biến động điểm uy tín nào. Hãy duy trì thanh toán đúng hạn để giữ mức uy tín cao.
              </div>
            ) : (
              <div className="space-y-3">
                {data.history.map((item) => (
                  <div
                    key={item.eventId}
                    className="flex flex-wrap items-start justify-between gap-3 rounded-xl border border-slate-100 bg-slate-50/50 p-4 text-xs"
                  >
                    <div className="space-y-1">
                      <div className="font-bold text-slate-900">{item.title}</div>
                      <p className="text-slate-600">{item.reason}</p>
                      <div className="text-[11px] text-slate-400">{vietnamDateTime(item.occurredAt)}</div>
                    </div>
                    <div className="shrink-0 text-right">
                      <div
                        className={`text-sm font-black ${
                          item.pointsDelta < 0 ? 'text-rose-600' : 'text-emerald-700'
                        }`}
                      >
                        {item.pointsDelta > 0 ? `+${item.pointsDelta}` : item.pointsDelta} điểm
                      </div>
                      <div className="text-[11px] text-slate-500">
                        {item.oldScore} → <strong>{item.newScore}/100</strong>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )
          )}

          {activeTab === 'received' && (
            data.receivedRatings.length === 0 ? (
              <div className="rounded-xl bg-slate-50 p-10 text-center text-xs text-slate-400">
                Chưa có đánh giá nào từ người bán. Các đánh giá sau khi hoàn tất đơn hàng sẽ hiển thị tại đây.
              </div>
            ) : (
              <div className="divide-y divide-slate-100">
                {data.receivedRatings.map((r) => (
                  <article key={r.ratingId} className="flex items-start gap-3.5 py-4 first:pt-0 last:pb-0">
                    <div className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-emerald-50 text-xs font-bold text-emerald-800">
                      {r.reviewerName.slice(0, 2).toUpperCase()}
                    </div>
                    <div className="min-w-0 flex-1 space-y-1 text-xs">
                      <div className="flex flex-wrap items-center gap-2">
                        <strong className="text-slate-900">{r.reviewerName}</strong>
                        <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[10.5px] font-medium text-slate-600">
                          {r.transactionCode}
                        </span>
                        <span className="ml-auto text-[11px] text-slate-400">
                          {vietnamDateTime(r.submittedAt)}
                        </span>
                      </div>
                      <div className="text-sm text-amber-500">
                        {'★'.repeat(r.score)}
                        {'☆'.repeat(5 - r.score)}{' '}
                        <span className="ml-1 text-xs font-semibold text-slate-600">{r.score}/5</span>
                      </div>
                      {r.comment && <p className="text-slate-600">“{r.comment}”</p>}
                    </div>
                  </article>
                ))}
              </div>
            )
          )}

          {activeTab === 'rate' && (
            data.eligibleTransactions.length === 0 ? (
              <div className="rounded-xl bg-slate-50 p-10 text-center text-xs text-slate-400">
                Bạn chưa có đơn hàng hoàn tất nào để đánh giá.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-slate-100 bg-slate-50/80 text-[11px] font-semibold text-slate-500">
                    <tr>
                      <th className="py-3 px-4">Mã đơn hàng</th>
                      <th className="py-3 px-4">Sản phẩm &amp; Người bán</th>
                      <th className="py-3 px-4 text-right">Giá trị</th>
                      <th className="py-3 px-4">Trạng thái</th>
                      <th className="py-3 px-4 text-right">Thao tác</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {data.eligibleTransactions.map((tx) => (
                      <tr key={tx.orderId} className="hover:bg-slate-50/60">
                        <td className="py-3.5 px-4 font-mono font-semibold text-slate-900">
                          #{tx.orderCode}
                        </td>
                        <td className="py-3.5 px-4">
                          <div className="font-semibold text-slate-900">{tx.itemsSummary}</div>
                          <div className="text-[11px] text-slate-500">Shop: {tx.counterpartyName}</div>
                        </td>
                        <td className="py-3.5 px-4 text-right font-semibold text-slate-900 whitespace-nowrap">
                          {formatVnd(tx.totalAmount)}
                        </td>
                        <td className="py-3.5 px-4">
                          {tx.reviewed ? (
                            <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-700">
                              Đã đánh giá · {tx.ratingScore}/5 ★
                            </span>
                          ) : (
                            <span className="inline-flex items-center rounded-full bg-amber-50 px-2.5 py-0.5 text-[11px] font-semibold text-amber-800">
                              Chờ đánh giá
                            </span>
                          )}
                        </td>
                        <td className="py-3.5 px-4 text-right">
                          {tx.reviewed ? (
                            <span className="text-[11px] text-slate-400">Đã gửi</span>
                          ) : (
                            <button
                              type="button"
                              onClick={() => {
                                setSelectedTx(tx);
                                setRatingScore(5);
                                setRatingComment('');
                              }}
                              className="cursor-pointer rounded-xl bg-emerald-700 px-3.5 py-1.5 text-xs font-semibold text-white transition hover:bg-emerald-800"
                            >
                              Viết đánh giá
                            </button>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )
          )}
        </div>
      </section>

      {/* Rating Modal */}
      {selectedTx && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4 backdrop-blur-xs"
          onClick={() => !submitting && setSelectedTx(null)}
        >
          <div
            className="w-full max-w-md overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-slate-100 px-6 py-4">
              <div>
                <h3 className="text-sm font-bold text-slate-900">Đánh giá người bán</h3>
                <p className="mt-0.5 text-xs text-slate-500">
                  Đơn #{selectedTx.orderCode} · {selectedTx.counterpartyName}
                </p>
              </div>
              <button
                type="button"
                disabled={submitting}
                onClick={() => setSelectedTx(null)}
                className="cursor-pointer text-slate-400 hover:text-slate-700"
              >
                <Icon name="x" size={16} />
              </button>
            </div>
            <form onSubmit={(e) => void handleSubmitRating(e)} className="space-y-4 p-6 text-xs">
              <div>
                <span className="block text-[11px] font-bold uppercase text-slate-500">
                  Mức độ hài lòng của bạn
                </span>
                <div className="mt-2 flex items-center gap-2">
                  {[1, 2, 3, 4, 5].map((star) => (
                    <button
                      key={star}
                      type="button"
                      onClick={() => setRatingScore(star)}
                      className={`cursor-pointer text-2xl transition ${
                        star <= ratingScore ? 'text-amber-500' : 'text-slate-200 hover:text-amber-300'
                      }`}
                    >
                      ★
                    </button>
                  ))}
                  <span className="ml-2 font-bold text-slate-700">{ratingScore}/5 sao</span>
                </div>
              </div>

              <div>
                <label className="block text-[11px] font-bold uppercase text-slate-500">
                  Nhận xét (không bắt buộc)
                </label>
                <textarea
                  rows={4}
                  maxLength={1000}
                  value={ratingComment}
                  onChange={(e) => setRatingComment(e.target.value)}
                  placeholder="Chia sẻ trải nghiệm mua hàng của bạn với người bán này..."
                  className="mt-1.5 w-full rounded-xl border border-slate-200 p-3 text-xs text-slate-800 outline-none focus:border-emerald-500"
                />
              </div>

              <div className="flex justify-end gap-2 pt-1">
                <button
                  type="button"
                  disabled={submitting}
                  onClick={() => setSelectedTx(null)}
                  className="cursor-pointer rounded-xl border border-slate-200 px-4 py-2 font-semibold text-slate-600 hover:bg-slate-50"
                >
                  Hủy
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="cursor-pointer rounded-xl bg-emerald-700 px-5 py-2 font-semibold text-white hover:bg-emerald-800 disabled:opacity-50"
                >
                  {submitting ? 'Đang gửi...' : 'Gửi đánh giá'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </main>
  );
}
