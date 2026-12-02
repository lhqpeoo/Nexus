import { AdminSummaryCards } from '../../components/shared/AdminSummaryCards';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { toast } from 'sonner';
import { request } from '../../api/client';
import { RatingPhotoGallery } from '../../features/iam/components/RatingPhotoGallery';
import { formatVnd } from '../../utils/currency';
import { vietnamDateTime } from '../../utils/date-time';
import { Icon } from './SellerUIElements';

interface SellerReputationHistoryItem {
  eventId: string;
  title: string;
  pointsDelta: number;
  oldScore: number;
  newScore: number;
  reason: string;
  occurredAt: string;
}

interface SellerReceivedRatingItem {
  ratingId: string;
  transactionCode: string;
  transactionType: 'ORDER' | 'AUCTION';
  reviewerName: string;
  score: number;
  comment: string | null;
  imageIds?: string[];
  submittedAt: string;
}

interface SellerEligibleRatingTransaction {
  orderId: string;
  orderCode: string;
  transactionType: 'ORDER' | 'AUCTION';
  counterpartyId: string;
  counterpartyName: string;
  counterpartyRole: 'BUYER' | 'SELLER';
  itemsSummary: string;
  totalAmount: number;
  orderStatus: string;
  completedAt: string;
  reviewed: boolean;
  ratingScore: number | null;
  ratingComment: string | null;
  ratedAt: string | null;
}

interface SellerReputationSummaryDto {
  reputationScore: number;
  trustLevel: 'HIGH' | 'NORMAL' | 'LOW' | 'RESTRICTED';
  canSell: boolean;
  canBid: boolean;
  updatedAt: string;
  stats: {
    totalTransactions: number;
    completedTransactions: number;
    cancelledTransactions: number;
    wonAuctions: number;
    completionRate: number;
    violationsCount: number;
    averageRating: number;
    receivedRatingsCount: number;
  };
  history: SellerReputationHistoryItem[];
  receivedRatings: SellerReceivedRatingItem[];
  eligibleTransactions: SellerEligibleRatingTransaction[];
}

interface ApiEnvelope<T> {
  data: T;
}

const TRUST_META: Record<
  SellerReputationSummaryDto['trustLevel'],
  { label: string; badgeClass: string; barClass: string }
> = {
  HIGH: {
    label: 'Uy tín cao',
    badgeClass: 'bg-emerald-50 text-emerald-700 border border-emerald-200',
    barClass: 'bg-emerald-600',
  },
  NORMAL: {
    label: 'Ổn định',
    badgeClass: 'bg-blue-50 text-blue-700 border border-blue-200',
    barClass: 'bg-blue-600',
  },
  LOW: {
    label: 'Cần lưu ý',
    badgeClass: 'bg-amber-50 text-amber-700 border border-amber-200',
    barClass: 'bg-amber-500',
  },
  RESTRICTED: {
    label: 'Hạn chế',
    badgeClass: 'bg-rose-50 text-rose-700 border border-rose-200',
    barClass: 'bg-rose-600',
  },
};

function matchesPeriod(iso: string, period: 'ALL' | '7D' | '30D'): boolean {
  if (period === 'ALL') return true;
  const ts = Date.parse(iso);
  if (Number.isNaN(ts)) return false;
  const days = (Date.now() - ts) / (1000 * 60 * 60 * 24);
  return period === '7D' ? days <= 7 : days <= 30;
}

function renderStars(score: number) {
  const filled = Math.max(0, Math.min(5, Math.round(score)));
  return (
    <span className="inline-flex items-center gap-0.5 text-amber-500" aria-label={`${filled} trên 5 sao`}>
      {'★'.repeat(filled)}
      <span className="text-slate-300">{'★'.repeat(5 - filled)}</span>
    </span>
  );
}

export function SellerReputation() {
  const [data, setData] = useState<SellerReputationSummaryDto | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [tab, setTab] = useState<'received' | 'buyers' | 'history'>('history');
  const [search, setSearch] = useState('');
  const [period, setPeriod] = useState<'ALL' | '7D' | '30D'>('ALL');
  const [selectedTx, setSelectedTx] = useState<SellerEligibleRatingTransaction | null>(null);
  const [ratingScore, setRatingScore] = useState(5);
  const [ratingComment, setRatingComment] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const loadReputation = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const { data: summary } = await request<ApiEnvelope<SellerReputationSummaryDto>>(
        '/profile/reputation?role=SELLER',
        {},
        true,
      );
      setData(summary);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không thể tải thông tin uy tín gian hàng lúc này.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadReputation();
  }, [loadReputation]);

  const handleSubmitRating = async () => {
    if (!selectedTx || submitting || ratingScore < 1 || ratingScore > 5) return;
    setSubmitting(true);
    try {
      await request<ApiEnvelope<unknown>>('/profile/ratings', {
        method: 'POST',
        body: JSON.stringify({
          orderId: selectedTx.orderId,
          score: ratingScore,
          comment: ratingComment.trim() || undefined,
        }),
      }, true);
      toast.success('Đã gửi đánh giá người mua thành công.');
      setSelectedTx(null);
      setRatingScore(5);
      setRatingComment('');
      await loadReputation();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Không thể gửi đánh giá lúc này.');
    } finally {
      setSubmitting(false);
    }
  };

  const pendingReviewCount = useMemo(
    () => (data?.eligibleTransactions ?? []).filter((tx) => !tx.reviewed).length,
    [data],
  );

  const filteredReceived = useMemo(() => {
    const q = search.trim().toLowerCase();
    return (data?.receivedRatings ?? []).filter((item) => {
      if (!matchesPeriod(item.submittedAt, period)) return false;
      if (!q) return true;
      return `${item.transactionCode} ${item.reviewerName} ${item.comment ?? ''}`
        .toLowerCase()
        .includes(q);
    });
  }, [data, search, period]);

  const filteredTransactions = useMemo(() => {
    const q = search.trim().toLowerCase();
    return (data?.eligibleTransactions ?? []).filter((item) => {
      if (!q) return true;
      return `${item.orderCode} ${item.counterpartyName} ${item.itemsSummary}`
        .toLowerCase()
        .includes(q);
    });
  }, [data, search]);

  const trust = data ? (TRUST_META[data.trustLevel] ?? TRUST_META.NORMAL) : TRUST_META.NORMAL;

  return (
    <div className="mx-auto max-w-[1600px] px-5 py-6 sm:px-6">
      {/* Header */}
      <div className="mb-5 flex flex-wrap items-end justify-between gap-4">
        <div>
          <div className="mb-1.5 flex items-center gap-1.5 text-xs text-slate-400">
            <span>Kênh người bán</span>
            <Icon name="chevron" size={12} />
            <span className="font-semibold text-emerald-700">Uy tín gian hàng</span>
          </div>
          <h1 className="m-0 text-2xl font-semibold tracking-tight text-slate-900">
            Uy tín gian hàng
          </h1>
          <p className="mt-1 text-sm text-slate-500">
            Theo dõi điểm uy tín, đánh giá từ khách hàng và lịch sử giao dịch của gian hàng.
          </p>
        </div>
      </div>

      {loading && !data ? (
        <div className="rounded-2xl border border-slate-200 bg-white p-12 text-center text-sm text-slate-500">
          Đang tải thông tin uy tín gian hàng...
        </div>
      ) : error && !data ? (
        <div className="flex flex-col items-center justify-center gap-3 rounded-2xl border border-rose-200 bg-rose-50/60 p-10 text-center">
          <p className="text-sm font-medium text-rose-700">{error}</p>
          <button
            type="button"
            onClick={() => void loadReputation()}
            className="cursor-pointer rounded-xl bg-emerald-700 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-800"
          >
            Thử lại
          </button>
        </div>
      ) : data ? (
        <div className="space-y-5">
          {/* Overview Card */}
          <section className="grid grid-cols-1 gap-6 rounded-2xl border border-emerald-100 bg-gradient-to-br from-emerald-50/70 via-white to-white p-6 shadow-xs lg:grid-cols-[1.2fr_1fr]">
            <div className="flex flex-col justify-between gap-4">
              <div>
                <div className="flex flex-wrap items-center gap-3">
                  <span className="text-xs font-bold uppercase tracking-wider text-slate-500">
                    Điểm uy tín hiện tại
                  </span>
                  <span className={`rounded-full px-3 py-0.5 text-xs font-semibold ${trust.badgeClass}`}>
                    {trust.label}
                  </span>
                </div>
                <div className="mt-3 flex items-baseline gap-2">
                  <strong className="text-4xl font-extrabold tracking-tight text-slate-900">
                    {data.reputationScore}
                  </strong>
                  <span className="text-sm font-medium text-slate-400">/ 100 điểm</span>
                </div>
                <div className="mt-4 h-2.5 w-full max-w-md overflow-hidden rounded-full bg-slate-100">
                  <div
                    className={`h-full rounded-full transition-all duration-500 ${trust.barClass}`}
                    style={{ width: `${Math.min(100, Math.max(0, data.reputationScore))}%` }}
                  />
                </div>
              </div>
              <p className="text-xs text-slate-500">
                Cập nhật gần nhất: {vietnamDateTime(data.updatedAt)}
              </p>
            </div>

            <div className="rounded-xl border border-slate-100 bg-white/90 p-4">
              <h2 className="mb-3 text-sm font-bold text-slate-900">Quyền lợi gian hàng</h2>
              <div className="space-y-2.5 text-xs">
                <div className="flex items-center justify-between gap-3">
                  <span className="text-slate-600">Đăng bán sản phẩm & mở phiên đấu giá</span>
                  <span
                    className={`rounded-full px-2.5 py-0.5 font-semibold ${
                      data.canSell
                        ? 'bg-emerald-50 text-emerald-700'
                        : 'bg-rose-50 text-rose-700'
                    }`}
                  >
                    {data.canSell ? 'Đang hoạt động' : 'Tạm hạn chế'}
                  </span>
                </div>
                <div className="flex items-center justify-between gap-3">
                  <span className="text-slate-600">Đánh giá trung bình từ người mua</span>
                  <span className="font-semibold text-slate-800">
                    {data.stats.receivedRatingsCount > 0 ? (
                      <span className="inline-flex items-center gap-1.5">
                        {renderStars(data.stats.averageRating)}
                        <span>
                          {data.stats.averageRating.toFixed(1)}/5 ({data.stats.receivedRatingsCount})
                        </span>
                      </span>
                    ) : (
                      <span className="text-amber-600">Chưa có đánh giá</span>
                    )}
                  </span>
                </div>
                <div className="flex items-center justify-between gap-3">
                  <span className="text-slate-600">Tỷ lệ hoàn tất giao dịch</span>
                  <span className="font-semibold text-emerald-700">
                    {data.stats.completionRate}%
                  </span>
                </div>
              </div>
            </div>
          </section>

          <AdminSummaryCards items={[
            { key: "transactions", label: "Tổng giao dịch", value: data.stats.totalTransactions, detail: "Đơn hàng phát sinh tại gian hàng" },
            { key: "completed", label: "Giao dịch thành công", value: data.stats.completedTransactions, detail: "Tỷ lệ hoàn tất " + data.stats.completionRate + "%" },
            { key: "cancelled", label: "Đơn đã hủy / hoàn", value: data.stats.cancelledTransactions, detail: "Vi phạm ghi nhận: " + data.stats.violationsCount + " lần" },
            { key: "auctions", label: "Phiên đấu giá hoàn tất", value: data.stats.wonAuctions, detail: "Phiên đấu giá đã kết thúc thành công" },
          ]} />

          {/* Tabs Workspace */}
          <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xs">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 px-5 pt-3">
              <div className="flex flex-wrap items-center gap-1" role="tablist">
                <button
                  type="button"
                  role="tab"
                  aria-selected={tab === 'history'}
                  onClick={() => {
                    setTab('history');
                    setSearch('');
                  }}
                  className={`cursor-pointer border-b-2 px-4 py-3 text-sm font-semibold transition ${
                    tab === 'history'
                      ? 'border-emerald-600 text-emerald-700'
                      : 'border-transparent text-slate-500 hover:text-slate-800'
                  }`}
                >
                  Lịch sử điểm uy tín ({data.history.length})
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={tab === 'received'}
                  onClick={() => {
                    setTab('received');
                    setSearch('');
                  }}
                  className={`cursor-pointer border-b-2 px-4 py-3 text-sm font-semibold transition ${
                    tab === 'received'
                      ? 'border-emerald-600 text-emerald-700'
                      : 'border-transparent text-slate-500 hover:text-slate-800'
                  }`}
                >
                  Đánh giá từ người mua ({data.receivedRatings.length})
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={tab === 'buyers'}
                  onClick={() => {
                    setTab('buyers');
                    setSearch('');
                  }}
                  className={`cursor-pointer border-b-2 px-4 py-3 text-sm font-semibold transition ${
                    tab === 'buyers'
                      ? 'border-emerald-600 text-emerald-700'
                      : 'border-transparent text-slate-500 hover:text-slate-800'
                  }`}
                >
                  Đánh giá người mua
                  {pendingReviewCount > 0 && (
                    <span className="ml-2 rounded-full bg-emerald-100 px-2 py-0.5 text-[11px] font-bold text-emerald-700">
                      {pendingReviewCount}
                    </span>
                  )}
                </button>
              </div>
            </div>

            {tab !== 'history' && (
              <div className="flex flex-wrap items-center gap-3 border-b border-slate-100 bg-slate-50/50 px-5 py-3.5">
                <div className="relative min-w-[240px] flex-1">
                  <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-400">
                    <Icon name="search" size={15} />
                  </span>
                  <input
                    type="search"
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    placeholder={
                      tab === 'received'
                        ? 'Tìm theo mã đơn, tên người mua hoặc nội dung đánh giá...'
                        : 'Tìm theo mã đơn, người mua hoặc sản phẩm...'
                    }
                    className="w-full rounded-xl border border-slate-200 bg-white py-2 pl-9 pr-3 text-xs text-slate-800 outline-none focus:border-emerald-500"
                  />
                </div>
                {tab === 'received' && (
                  <select
                    value={period}
                    onChange={(e) => setPeriod(e.target.value as 'ALL' | '7D' | '30D')}
                    className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs text-slate-700 outline-none focus:border-emerald-500"
                  >
                    <option value="ALL">Tất cả thời gian</option>
                    <option value="7D">7 ngày gần đây</option>
                    <option value="30D">30 ngày gần đây</option>
                  </select>
                )}
                {(search || period !== 'ALL') && (
                  <button
                    type="button"
                    onClick={() => {
                      setSearch('');
                      setPeriod('ALL');
                    }}
                    className="cursor-pointer rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-600 hover:bg-slate-50"
                  >
                    Xóa bộ lọc
                  </button>
                )}
              </div>
            )}

            {/* Tab 1: Received Ratings */}
            {tab === 'received' && (
              <div className="divide-y divide-slate-100">
                {filteredReceived.length === 0 ? (
                  <div className="p-12 text-center text-sm text-slate-500">
                    Chưa có đánh giá nào từ người mua phù hợp với bộ lọc hiện tại.
                  </div>
                ) : (
                  filteredReceived.map((item) => (
                    <article
                      key={item.ratingId}
                      className="flex flex-wrap items-start justify-between gap-4 px-5 py-4"
                    >
                      <div className="flex items-start gap-3">
                        <div className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-emerald-50 text-xs font-bold text-emerald-700">
                          {item.reviewerName.slice(0, 2).toUpperCase()}
                        </div>
                        <div>
                          <div className="flex flex-wrap items-center gap-2">
                            <strong className="text-sm font-semibold text-slate-900">
                              {item.reviewerName}
                            </strong>
                            <span className="rounded-md bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-600">
                              {item.transactionCode}
                            </span>
                            <span className="rounded-md bg-emerald-50 px-2 py-0.5 text-[11px] font-medium text-emerald-700">
                              {item.transactionType === 'AUCTION' ? 'Đấu giá' : 'Đơn hàng'}
                            </span>
                          </div>
                          <div className="mt-1 flex items-center gap-2 text-xs">
                            {renderStars(item.score)}
                            <span className="font-semibold text-slate-700">{item.score}/5</span>
                          </div>
                          {item.comment && <p className="mt-1.5 text-sm text-slate-600">{item.comment}</p>}
                          <RatingPhotoGallery imageIds={item.imageIds} />
                        </div>
                      </div>
                      <time className="text-xs text-slate-400">
                        {vietnamDateTime(item.submittedAt)}
                      </time>
                    </article>
                  ))
                )}
              </div>
            )}

            {/* Tab 2: Rate Buyers */}
            {tab === 'buyers' && (
              <div>
                {filteredTransactions.length === 0 ? (
                  <div className="p-12 text-center text-sm text-slate-500">
                    Hiện chưa có giao dịch hoàn tất nào để đánh giá người mua.
                  </div>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-xs">
                      <thead className="bg-slate-50 text-[11px] uppercase tracking-wide text-slate-500">
                        <tr>
                          <th className="px-5 py-3 font-semibold">Mã đơn</th>
                          <th className="px-5 py-3 font-semibold">Người mua</th>
                          <th className="px-5 py-3 font-semibold">Sản phẩm</th>
                          <th className="px-5 py-3 font-semibold">Giá trị</th>
                          <th className="px-5 py-3 font-semibold">Trạng thái đánh giá</th>
                          <th className="px-5 py-3 text-right font-semibold">Thao tác</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {filteredTransactions.map((tx) => (
                          <tr key={tx.orderId} className="hover:bg-slate-50/60">
                            <td className="px-5 py-3.5 font-semibold text-emerald-700">
                              <div>{tx.orderCode}</div>
                              <div className="mt-0.5 text-[11px] font-normal text-slate-400">
                                {vietnamDateTime(tx.completedAt)}
                              </div>
                            </td>
                            <td className="px-5 py-3.5 font-medium text-slate-800">
                              {tx.counterpartyName}
                            </td>
                            <td className="max-w-[260px] truncate px-5 py-3.5 text-slate-600">
                              {tx.itemsSummary || 'Đơn hàng hoàn tất'}
                            </td>
                            <td className="whitespace-nowrap px-5 py-3.5 font-semibold text-slate-800">
                              {formatVnd(tx.totalAmount)}
                            </td>
                            <td className="px-5 py-3.5">
                              {tx.reviewed ? (
                                <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 px-2.5 py-1 text-[11px] font-semibold text-emerald-700">
                                  Đã đánh giá · {tx.ratingScore}/5★
                                </span>
                              ) : (
                                <span className="inline-flex items-center rounded-full bg-amber-50 px-2.5 py-1 text-[11px] font-semibold text-amber-700">
                                  Chờ đánh giá
                                </span>
                              )}
                            </td>
                            <td className="px-5 py-3.5 text-right">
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
                                  className="cursor-pointer rounded-lg bg-emerald-700 px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-emerald-800"
                                >
                                  Đánh giá
                                </button>
                              )}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            )}

            {/* Tab 3: Score History */}
            {tab === 'history' && (
              <div className="divide-y divide-slate-100">
                {data.history.length === 0 ? (
                  <div className="p-12 text-center text-sm text-slate-500">
                    Chưa có biến động điểm uy tín nào được ghi nhận.
                  </div>
                ) : (
                  data.history.map((item) => {
                    const positive = item.pointsDelta >= 0;
                    return (
                      <div
                        key={item.eventId}
                        className="flex flex-wrap items-center justify-between gap-4 px-5 py-4"
                      >
                        <div>
                          <strong className="block text-sm font-semibold text-slate-900">
                            {item.title}
                          </strong>
                          <p className="mt-0.5 text-xs text-slate-600">{item.reason}</p>
                          <span className="mt-1 block text-[11px] text-slate-400">
                            {vietnamDateTime(item.occurredAt)}
                          </span>
                        </div>
                        <div className="text-right">
                          <span
                            className={`block text-sm font-bold ${
                              positive ? 'text-emerald-700' : 'text-rose-600'
                            }`}
                          >
                            {positive ? `+${item.pointsDelta}` : item.pointsDelta} điểm
                          </span>
                          <span className="text-xs text-slate-400">
                            {item.oldScore} → {item.newScore}/100
                          </span>
                        </div>
                      </div>
                    );
                  })
                )}
              </div>
            )}
          </section>
        </div>
      ) : null}

      {/* Rating Modal */}
      {selectedTx && (
        <div
          className="fixed inset-0 z-50 grid place-items-center bg-slate-900/50 p-4 backdrop-blur-xs"
          onClick={() => !submitting && setSelectedTx(null)}
        >
          <div
            role="dialog"
            aria-modal="true"
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md overflow-hidden rounded-2xl bg-white shadow-xl"
          >
            <div className="flex items-center justify-between border-b border-slate-100 px-5 py-4">
              <div>
                <h2 className="text-base font-bold text-slate-900">Đánh giá người mua</h2>
                <p className="mt-0.5 text-xs text-slate-500">
                  {selectedTx.orderCode} · {selectedTx.counterpartyName}
                </p>
              </div>
              <button
                type="button"
                disabled={submitting}
                onClick={() => setSelectedTx(null)}
                className="cursor-pointer rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-600"
              >
                <Icon name="x" size={16} />
              </button>
            </div>

            <div className="space-y-4 p-5">
              <div>
                <span className="block text-xs font-semibold text-slate-700">
                  Mức độ hài lòng *
                </span>
                <div className="mt-2 flex items-center gap-1.5">
                  {[1, 2, 3, 4, 5].map((value) => (
                    <button
                      key={value}
                      type="button"
                      onClick={() => setRatingScore(value)}
                      className={`cursor-pointer border-0 bg-transparent p-0 text-3xl transition ${
                        ratingScore >= value ? 'text-amber-400' : 'text-slate-200 hover:text-amber-300'
                      }`}
                    >
                      ★
                    </button>
                  ))}
                  <span className="ml-2 text-xs font-semibold text-slate-600">
                    {ratingScore}/5 sao
                  </span>
                </div>
              </div>

              <label className="block">
                <span className="block text-xs font-semibold text-slate-700">
                  Nhận xét về người mua (không bắt buộc)
                </span>
                <textarea
                  rows={4}
                  maxLength={1000}
                  value={ratingComment}
                  onChange={(e) => setRatingComment(e.target.value)}
                  placeholder="Ví dụ: Thanh toán nhanh, giao tiếp lịch sự, nhận hàng đúng hẹn..."
                  className="mt-2 w-full resize-none rounded-xl border border-slate-200 p-3 text-xs text-slate-800 outline-none focus:border-emerald-500"
                />
              </label>
            </div>

            <div className="flex justify-end gap-2.5 border-t border-slate-100 bg-slate-50 px-5 py-3.5">
              <button
                type="button"
                disabled={submitting}
                onClick={() => setSelectedTx(null)}
                className="cursor-pointer rounded-xl border border-slate-200 bg-white px-4 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-100 disabled:opacity-50"
              >
                Hủy
              </button>
              <button
                type="button"
                disabled={submitting || ratingScore < 1}
                onClick={() => void handleSubmitRating()}
                className="cursor-pointer rounded-xl bg-emerald-700 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-800 disabled:opacity-50"
              >
                {submitting ? 'Đang gửi...' : 'Gửi đánh giá'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
