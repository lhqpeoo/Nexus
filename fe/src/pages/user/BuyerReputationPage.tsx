import { useCallback, useEffect, useState } from 'react';
import { request } from '../../api/client';
import { Icon } from '../../components/common/primitives';
import { navigateToPath } from '../../components/ui/RouterShim';
import { BuyerOrderRatingDialog } from '../../features/iam/components/BuyerOrderRatingDialog';
import { RatingPhotoGallery } from '../../features/iam/components/RatingPhotoGallery';
import { formatVnd } from '../../utils/currency';
import { vietnamDateTime } from '../../utils/date-time';

interface UserReputationHistoryItem {
  eventId: string;
  title: string;
  pointsDelta: number;
  oldScore: number;
  newScore: number;
  reason: string;
  occurredAt: string;
}

interface UserReceivedRatingItem {
  ratingId: string;
  transactionCode: string;
  reviewerName: string;
  score: number;
  comment: string | null;
  imageIds?: string[];
  submittedAt: string;
}

interface UserEligibleRatingTransaction {
  orderId: string;
  orderCode: string;
  counterpartyName: string;
  itemsSummary: string;
  totalAmount: number;
  reviewed: boolean;
  ratingScore: number | null;
  ratingComment: string | null;
  ratingImageIds?: string[];
}

interface UserReputationSummaryDto {
  reputationScore: number;
  trustLevel: 'HIGH' | 'NORMAL' | 'LOW' | 'RESTRICTED';
  canBuy: boolean;
  canBid: boolean;
  minReputationToBuy: number;
  minReputationToBid: number;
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
  history: UserReputationHistoryItem[];
  receivedRatings: UserReceivedRatingItem[];
  eligibleTransactions: UserEligibleRatingTransaction[];
}

interface ApiEnvelope<T> {
  statusCode: number;
  message: string;
  data: T;
}

const TRUST_LABEL: Record<
  UserReputationSummaryDto['trustLevel'],
  { label: string; badgeCls: string; barCls: string }
> = {
  HIGH: {
    label: 'Uy tín cao',
    badgeCls: 'bg-emerald-50 text-emerald-700 border-emerald-200',
    barCls: 'bg-emerald-500',
  },
  NORMAL: {
    label: 'Bình thường',
    badgeCls: 'bg-blue-50 text-blue-700 border-blue-200',
    barCls: 'bg-blue-500',
  },
  LOW: {
    label: 'Cần lưu ý',
    badgeCls: 'bg-amber-50 text-amber-800 border-amber-200',
    barCls: 'bg-amber-500',
  },
  RESTRICTED: {
    label: 'Đang bị hạn chế',
    badgeCls: 'bg-rose-50 text-rose-700 border-rose-200',
    barCls: 'bg-rose-500',
  },
};

export function BuyerReputationPage() {
  const [data, setData] = useState<UserReputationSummaryDto | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<'RECEIVED' | 'RATE' | 'HISTORY'>('HISTORY');
  const [ratingTarget, setRatingTarget] = useState<UserEligibleRatingTransaction | null>(null);
  const loadReputation = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await request<ApiEnvelope<UserReputationSummaryDto>>(
        '/profile/reputation?role=BUYER',
        {},
        true,
      );
      setData(res.data);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không thể tải hồ sơ uy tín.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadReputation();
  }, [loadReputation]);

  return (
    <main className="mx-auto max-w-[1180px] space-y-6 p-4 pb-16 sm:p-6 lg:p-8">
      {/* Header */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <div className="flex items-center gap-2 text-xs text-slate-400 mb-1">
            <button
              type="button"
              onClick={() => navigateToPath('/buyer')}
              className="hover:text-emerald-700 cursor-pointer"
            >
              Trang chủ
            </button>
            <span>/</span>
            <span className="font-medium text-slate-700">Uy tín tài khoản</span>
          </div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">Uy tín của tôi</h1>
          <p className="mt-1 text-xs text-slate-500">
            Theo dõi điểm uy tín, đánh giá giao dịch và quyền lợi tài khoản.
          </p>
        </div>
      </div>

      {loading && !data ? (
        <div className="rounded-2xl border border-slate-200/80 bg-white py-16 text-center text-xs text-slate-400 shadow-2xs">
          Đang tải hồ sơ uy tín...
        </div>
      ) : error || !data ? (
        <div className="flex items-center justify-between rounded-2xl border border-rose-200 bg-rose-50 p-5 text-xs text-rose-700">
          <span>{error ?? 'Không thể tải thông tin uy tín.'}</span>
          <button
            type="button"
            onClick={() => void loadReputation()}
            className="rounded-lg bg-rose-600 px-3.5 py-1.5 font-semibold text-white cursor-pointer"
          >
            Thử lại
          </button>
        </div>
      ) : (
        <>
          {/* Hero Score Card */}
          <section className="rounded-2xl border border-emerald-200/70 bg-gradient-to-br from-emerald-50/90 via-white to-white p-6 shadow-2xs">
            <div className="grid gap-6 md:grid-cols-[1.2fr_1fr] md:items-center">
              <div className="space-y-3">
                <div className="flex flex-wrap items-center gap-2.5">
                  <span className="text-xs font-semibold uppercase tracking-wide text-emerald-800/80">
                    Điểm uy tín hiện tại
                  </span>
                  <span
                    className={`rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${
                      TRUST_LABEL[data.trustLevel].badgeCls
                    }`}
                  >
                    {TRUST_LABEL[data.trustLevel].label}
                  </span>
                </div>

                <div className="flex items-baseline gap-2">
                  <span className="text-4xl font-black tracking-tight text-slate-900">
                    {data.reputationScore}
                  </span>
                  <span className="text-sm font-semibold text-slate-400">/ 100 điểm</span>
                </div>

                <div className="h-2.5 w-full max-w-md overflow-hidden rounded-full bg-slate-100">
                  <div
                    className={`h-full rounded-full transition-all duration-500 ${
                      TRUST_LABEL[data.trustLevel].barCls
                    }`}
                    style={{ width: `${Math.min(100, Math.max(0, data.reputationScore))}%` }}
                  />
                </div>

                <p className="text-xs text-slate-500">
                  Cập nhật gần nhất: {vietnamDateTime(data.updatedAt)}
                </p>
              </div>

              <div className="space-y-2.5 rounded-2xl border border-slate-200/70 bg-white p-4 text-xs">
                <div className="font-bold text-slate-800">Quyền lợi tài khoản</div>
                <div className="flex items-center justify-between py-1">
                  <span className="text-slate-600">Tham gia đặt giá đấu giá</span>
                  <span
                    className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                      data.canBid
                        ? 'bg-emerald-50 text-emerald-700'
                        : 'bg-rose-50 text-rose-700'
                    }`}
                  >
                    {data.canBid ? 'Đủ điều kiện' : `Cần ít nhất ${data.minReputationToBid} điểm`}
                  </span>
                </div>
                <div className="flex items-center justify-between py-1 border-t border-slate-100">
                  <span className="text-slate-600">Mua hàng trực tiếp</span>
                  <span
                    className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                      data.canBuy
                        ? 'bg-emerald-50 text-emerald-700'
                        : 'bg-rose-50 text-rose-700'
                    }`}
                  >
                    {data.canBuy ? 'Đủ điều kiện' : `Cần ít nhất ${data.minReputationToBuy} điểm`}
                  </span>
                </div>
                <div className="flex items-center justify-between py-1 border-t border-slate-100">
                  <span className="text-slate-600">Đánh giá trung bình từ Shop</span>
                  <span className="font-bold text-amber-600">
                    {data.stats.receivedRatingsCount > 0
                      ? `${data.stats.averageRating} ★ (${data.stats.receivedRatingsCount})`
                      : 'Chưa có đánh giá'}
                  </span>
                </div>
              </div>
            </div>
          </section>

          {/* 4 KPI Cards */}
          <section className="grid grid-cols-2 gap-4 lg:grid-cols-4">
            <div className="rounded-2xl border border-emerald-100 bg-emerald-50 p-5">
              <span className="text-[11px] font-semibold uppercase tracking-wide text-emerald-800/80">
                Tổng giao dịch
              </span>
              <div className="mt-2 text-2xl font-bold text-slate-900">
                {data.stats.totalTransactions.toLocaleString('vi-VN')}
              </div>
              <span className="mt-1 block text-xs text-slate-500">Đơn hàng đã đặt</span>
            </div>
            <div className="rounded-2xl border border-emerald-100 bg-emerald-50 p-5">
              <span className="text-[11px] font-semibold uppercase tracking-wide text-emerald-800/80">
                Giao dịch thành công
              </span>
              <div className="mt-2 text-2xl font-bold text-emerald-800">
                {data.stats.completedTransactions.toLocaleString('vi-VN')}
              </div>
              <span className="mt-1 block text-xs text-slate-500">
                Tỷ lệ hoàn tất {data.stats.completionRate}%
              </span>
            </div>
            <div className="rounded-2xl border border-emerald-100 bg-emerald-50 p-5">
              <span className="text-[11px] font-semibold uppercase tracking-wide text-emerald-800/80">
                Đơn đã hủy / hoàn
              </span>
              <div className="mt-2 text-2xl font-bold text-slate-900">
                {data.stats.cancelledTransactions.toLocaleString('vi-VN')}
              </div>
              <span className="mt-1 block text-xs text-slate-500">
                Vi phạm ghi nhận: {data.stats.violationsCount} lần
              </span>
            </div>
            <div className="rounded-2xl border border-emerald-100 bg-emerald-50 p-5">
              <span className="text-[11px] font-semibold uppercase tracking-wide text-emerald-800/80">
                Phiên đấu giá đã thắng
              </span>
              <div className="mt-2 text-2xl font-bold text-slate-900">
                {data.stats.wonAuctions.toLocaleString('vi-VN')}
              </div>
              <span className="mt-1 block text-xs text-slate-500">Phiên đấu giá thành công</span>
            </div>
          </section>

          <section aria-label="Đánh giá và lịch sử uy tín" className="overflow-hidden rounded-2xl border border-slate-200/80 bg-white shadow-2xs">
            <nav aria-label="Mục uy tín" className="flex flex-wrap border-b border-slate-200/70 px-5">
              {([
                { id: 'HISTORY', label: `Lịch sử điểm uy tín (${data.history.length})` },
                { id: 'RECEIVED', label: `Đánh giá từ người bán (${data.receivedRatings.length})` },
                { id: 'RATE', label: 'Đánh giá người bán', pending: data.eligibleTransactions.filter(tx => !tx.reviewed).length },
              ] as const).map(tab => <button key={tab.id} type="button" aria-pressed={activeTab === tab.id}
                onClick={() => setActiveTab(tab.id)}
                className={`inline-flex min-h-12 items-center gap-2 border-b-2 px-3 text-xs font-semibold ${activeTab === tab.id ? 'border-emerald-600 text-emerald-700' : 'border-transparent text-slate-600 hover:text-emerald-700'}`}>
                {tab.label}
                {'pending' in tab && tab.pending > 0 && <span aria-label={`${tab.pending} giao dịch chờ đánh giá`}
                  className="rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] text-emerald-800">{tab.pending}</span>}
              </button>)}
            </nav>

            {activeTab === 'RECEIVED' && (data.receivedRatings.length === 0 ? (
              <p className="px-5 py-12 text-center text-xs text-slate-500">Chưa có đánh giá nào từ người bán.</p>
            ) : (
              <div className="divide-y divide-slate-100 px-5">
                {data.receivedRatings.map(item => <article key={item.ratingId} className="space-y-2 py-4 text-sm">
                  <div className="flex flex-wrap items-baseline justify-between gap-2">
                    <p className="font-semibold text-slate-900">{item.reviewerName} <span className="ml-2 text-xs font-normal text-slate-500">{item.transactionCode}</span></p>
                    <span className="text-xs text-slate-500">{vietnamDateTime(item.submittedAt)}</span>
                  </div>
                  <div role="img" aria-label={`${item.score}/5 sao`} className="flex items-center gap-1">
                    {[1, 2, 3, 4, 5].map(star => (
                      <span key={star} className={star <= item.score ? 'text-amber-500 [&>svg]:fill-current' : 'text-slate-400'}>
                        <Icon name="star" size={15} />
                      </span>
                    ))}
                  </div>
                  {item.comment && <p className="whitespace-pre-wrap break-words text-slate-700">{item.comment}</p>}
                  <RatingPhotoGallery imageIds={item.imageIds} />
                </article>)}
              </div>
            ))}

            {activeTab === 'RATE' && (data.eligibleTransactions.length === 0 ? (
              <p className="px-5 py-12 text-center text-xs text-slate-500">Xác nhận đã nhận hàng trong Đơn hàng của tôi để viết đánh giá.</p>
            ) : (
              <div className="divide-y divide-slate-100 px-5">
                {data.eligibleTransactions.map(tx => <article key={tx.orderId} className="flex flex-wrap items-start justify-between gap-3 py-4 text-sm">
                  <div className="min-w-0 space-y-1">
                    <p className="text-xs text-slate-500">{tx.orderCode}</p>
                    <p className="break-words font-semibold text-slate-900">{tx.itemsSummary}</p>
                    <p className="text-xs text-slate-600">{tx.counterpartyName} · {formatVnd(tx.totalAmount)}</p>
                    {tx.ratingComment && <p className="whitespace-pre-wrap break-words text-slate-700">{tx.ratingComment}</p>}
                    <RatingPhotoGallery imageIds={tx.ratingImageIds} />
                  </div>
                  {tx.reviewed ? <span className="rounded-full bg-emerald-50 px-3 py-1 text-xs font-semibold text-emerald-800">
                    Đã đánh giá{tx.ratingScore !== null && ` · ${tx.ratingScore}/5 sao`}
                  </span> : <button type="button" onClick={() => setRatingTarget(tx)}
                    className="rounded-lg bg-emerald-700 px-3 py-2 text-xs font-semibold text-white hover:bg-emerald-800">
                    Viết đánh giá
                  </button>}
                </article>)}
              </div>
            ))}

            {activeTab === 'HISTORY' && (data.history.length === 0 ? (
              <p className="px-5 py-12 text-center text-xs text-slate-500">Chưa có thay đổi điểm uy tín nào.</p>
            ) : (
              <div className="space-y-3 p-5">
                {data.history.map((ev) => (
                  <div
                    key={ev.eventId}
                    className="flex flex-wrap items-start justify-between gap-3 rounded-xl border border-slate-100 bg-slate-50/60 p-4 text-xs"
                  >
                    <div className="space-y-1">
                      <div className="font-bold text-slate-900">{ev.title}</div>
                      <p className="text-slate-600">{ev.reason}</p>
                      <div className="text-[11px] text-slate-400">
                        {vietnamDateTime(ev.occurredAt)}
                      </div>
                    </div>
                    <div className="text-right shrink-0">
                      <div
                        className={`text-sm font-black ${
                          ev.pointsDelta < 0 ? 'text-rose-600' : 'text-emerald-700'
                        }`}
                      >
                        {ev.pointsDelta > 0 ? `+${ev.pointsDelta}` : ev.pointsDelta} điểm
                      </div>
                      <div className="text-[11px] text-slate-500">
                        {ev.oldScore} → <strong>{ev.newScore}/100</strong>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            ))}
          </section>
        </>
      )}
      {ratingTarget && <BuyerOrderRatingDialog
        orderId={ratingTarget.orderId}
        orderCode={ratingTarget.orderCode}
        sellerName={ratingTarget.counterpartyName}
        onClose={() => setRatingTarget(null)}
        onAlreadyRated={() => void loadReputation()}
        onRated={rating => setData(current => current && ({
          ...current,
          eligibleTransactions: current.eligibleTransactions.map(tx => tx.orderId === ratingTarget.orderId
            ? { ...tx, ...rating, reviewed: true } : tx),
        }))}
      />}
    </main>
  );
}
