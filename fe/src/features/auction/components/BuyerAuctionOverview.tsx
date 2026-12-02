import { Icon } from '../../../components/common/primitives';
import { triggerOpenChat } from '../../chat/utils/chat-trigger';
import type { BuyerAuctionDetail } from '../types/buyer-auction-types';
import { formatAuctionDateTime, formatAuctionPaymentCountdown, formatAuctionVnd } from '../utils/auction-formatters';

const statusLabels = {
  SCHEDULED: 'Sắp diễn ra',
  ACTIVE: 'Đang diễn ra',
  ENDED: 'Đã kết thúc',
  SETTLED: 'Đã kết thúc',
  CANCELLED: 'Đã hủy',
} as const;

const paymentLabels = {
  PAID: 'Đã thanh toán',
  PAYMENT_TIMEOUT: 'Đã hết hạn',
  PENDING: 'Chưa thanh toán',
  FAILED: 'Thanh toán thất bại',
} as const;

interface BuyerAuctionOverviewProps {
  auction: BuyerAuctionDetail;
  buyerLost: boolean;
  winnerSettled: boolean;
  now: number;
  amount: string;
  bidding: boolean;
  onAmountChange: (value: string) => void;
  onBid: () => void;
}

export function BuyerAuctionOverview({
  auction, buyerLost, winnerSettled, now, amount, bidding, onAmountChange, onBid,
}: BuyerAuctionOverviewProps) {
  const active = auction.status === 'ACTIVE';
  const scheduled = auction.status === 'SCHEDULED';
  const statusLabel = buyerLost ? 'Bạn đã thua' : winnerSettled ? 'Bạn đã thắng' : statusLabels[auction.status];
  const statusColor = buyerLost ? 'bg-rose-100 text-rose-800'
    : active || winnerSettled ? 'bg-emerald-100 text-emerald-900' : 'bg-slate-100 text-slate-700';
  const priceLabel = winnerSettled ? 'Giá trúng' : scheduled ? 'Giá khởi điểm'
    : active || auction.status === 'CANCELLED' ? 'Giá hiện tại' : 'Giá kết thúc';
  const price = auction.final_price ?? (scheduled ? auction.starting_price : auction.current_price);
  const remaining = auction.payment_deadline_at ? Date.parse(auction.payment_deadline_at) - now : 0;
  const paymentPending = winnerSettled && auction.payment_status === 'PENDING' && remaining > 0;
  const stats = [
    ...(scheduled ? [{ label: 'Bắt đầu', value: formatAuctionDateTime(auction.start_at) }] : []),
    ...(auction.status !== 'CANCELLED' ? [{ label: 'Thời gian kết thúc', value: formatAuctionDateTime(auction.end_at) }] : []),
    { label: 'Lượt đặt giá', value: auction.bid_count.toLocaleString('vi-VN') },
    ...(auction.your_highest_bid !== null ? [{ label: 'Giá cao nhất của bạn', value: formatAuctionVnd(auction.your_highest_bid) }] : []),
    ...(winnerSettled && auction.payment_deadline_at ? [{ label: 'Hạn thanh toán', value: formatAuctionDateTime(auction.payment_deadline_at) }] : []),
    ...(active ? [
      { label: 'Giá khởi điểm', value: formatAuctionVnd(auction.starting_price) },
      { label: 'Bước giá', value: formatAuctionVnd(auction.bid_increment) },
    ] : []),
  ];

  return (
    <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
      <header className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 px-5 py-4 sm:px-6">
        <div className="min-w-0">
          <p className="font-mono text-xs text-slate-500">{auction.auction_code}</p>
          <h1 className="mt-1 break-words text-2xl font-bold text-slate-900">{auction.product_name}</h1>
        </div>
        <span className={`inline-flex rounded-full px-3 py-1 text-xs font-semibold ${statusColor}`}>
          {statusLabel}
        </span>
      </header>

      <div className="grid items-start gap-6 p-5 sm:p-6 md:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
        <div className="relative aspect-[4/3] overflow-hidden rounded-xl border border-slate-100 bg-slate-50">
          {auction.image_url
            ? <img src={auction.image_url} alt={auction.product_name} className="absolute inset-0 size-full object-contain" />
            : <p className="absolute inset-0 grid place-items-center text-sm text-slate-500">Không có ảnh sản phẩm</p>}
        </div>

        <div className="space-y-4">
          <div className="rounded-xl bg-emerald-50 px-4 py-3">
            <p className="text-sm text-emerald-900">{priceLabel}</p>
            <p className="mt-0.5 text-2xl font-bold tabular-nums text-emerald-950">{formatAuctionVnd(price)}</p>
          </div>

          <dl className="grid grid-cols-2 gap-x-3 gap-y-3 px-1 text-sm">
            {stats.map(({ label, value }) => (
              <div key={label}><dt className="text-xs text-slate-500">{label}</dt><dd className="mt-0.5 font-semibold text-slate-900">{value}</dd></div>
            ))}
          </dl>

          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-3">
            <div className="flex min-w-0 items-center gap-2.5">
              <span className="grid size-9 shrink-0 place-items-center rounded-lg bg-slate-100 text-emerald-800"><Icon name="bag" size={16} /></span>
              <div className="min-w-0">
                <p className="text-xs text-slate-500">Người bán</p>
                <p className="break-words text-sm font-semibold text-slate-900">{auction.seller_name || 'Chưa có thông tin'}</p>
              </div>
            </div>
            {!buyerLost && (
              <button
                type="button"
                onClick={() => triggerOpenChat({ targetUserId: 'AUTO', roleHint: 'BUYER', contextType: 'AUCTION', contextId: auction.auction_id || auction.auction_code })}
                className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg px-2 py-1.5 text-sm font-semibold text-emerald-800 hover:bg-emerald-50"
              >
                <Icon name="message" size={15} /> Chat với người bán
              </button>
            )}
          </div>

          {winnerSettled && auction.payment_status && (
            <div className="rounded-xl border border-slate-200 p-4">
              <p className="text-sm font-semibold text-slate-800">{paymentLabels[auction.payment_status]}</p>
              {paymentPending && (
                <>
                  <p role="timer" aria-label="Thời gian thanh toán còn lại" className="mt-2 text-xl font-bold tabular-nums text-amber-800">{formatAuctionPaymentCountdown(remaining)}</p>
                  <a href={`#/buyer/auction-checkout/${encodeURIComponent(auction.auction_id)}`} className="mt-3 block rounded-lg bg-emerald-700 px-4 py-2.5 text-center text-sm font-semibold text-white hover:bg-emerald-800">Thanh toán</a>
                </>
              )}
            </div>
          )}
          {active && <AuctionBidPanel auction={auction} amount={amount} bidding={bidding} onAmountChange={onAmountChange} onBid={onBid} />}
        </div>
      </div>
    </section>
  );
}

function AuctionBidPanel({ auction, amount, bidding, onAmountChange, onBid }: Pick<BuyerAuctionOverviewProps, 'auction' | 'amount' | 'bidding' | 'onAmountChange' | 'onBid'>) {
  const increment = BigInt(auction.bid_increment);
  const minimum = BigInt(auction.current_price) + (auction.bid_count ? increment : 0n);
  const suggestedBids = [minimum.toString(), (minimum + increment).toString()];
  return (
    <div className="space-y-3 rounded-xl border border-slate-200 p-4">
      <p className="text-sm text-slate-600">Giá đặt tối thiểu <strong className="ml-1 text-slate-900">{formatAuctionVnd(suggestedBids[0])}</strong></p>
      <div className="flex flex-wrap gap-2">
        {suggestedBids.map((suggested, index) => (
          <button key={index} type="button" disabled={bidding} aria-label={`Chọn giá gợi ý ${formatAuctionVnd(suggested)}`}
            onClick={() => onAmountChange(suggested)} className="rounded-lg border border-emerald-200 px-3 py-1.5 text-sm font-semibold text-emerald-800 hover:bg-emerald-50 disabled:opacity-50">
            {formatAuctionVnd(suggested)}
          </button>
        ))}
      </div>
      <label className="block text-sm font-medium text-slate-800">Giá bạn muốn đặt
        <input type="number" min={suggestedBids[0]} step={auction.bid_increment} value={amount} onChange={event => onAmountChange(event.target.value)} disabled={bidding} className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2" />
      </label>
      <button type="button" disabled={bidding || !amount} onClick={onBid} className="w-full rounded-lg bg-emerald-700 px-4 py-2.5 text-sm font-semibold text-white hover:bg-emerald-800 disabled:cursor-not-allowed disabled:opacity-50">
        {bidding ? 'Đang đặt giá…' : 'Đặt giá'}
      </button>
    </div>
  );
}
