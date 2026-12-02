import { useEffect, useRef, useState } from 'react';
import { toast } from 'sonner';
import { BuyerAuctionOverview } from './BuyerAuctionOverview';
import { formatAuctionVnd } from '../utils/auction-formatters';
import {
  getBuyerAuction,
  getBuyerBidHistory,
  placeBuyerBid,
  subscribeBuyerAuction,
} from '../services/buyer-auction-service';
import type { BuyerAuctionDetail as Auction, BuyerBidHistoryItem } from '../types/buyer-auction-types';

function buyerReturnPath(): string {
  const rawQuery = window.location.search
    ? window.location.search.slice(1)
    : window.location.hash.includes('?')
      ? window.location.hash.slice(window.location.hash.indexOf('?') + 1)
      : '';
  if (!rawQuery) return '/buyer/auctions';
  const returnTo = new URLSearchParams(rawQuery).get('returnTo');
  if (!returnTo) return '/buyer/auctions';

  const returnQueryIndex = returnTo.indexOf('?');
  const rawRoute = returnQueryIndex < 0 ? returnTo : returnTo.slice(0, returnQueryIndex);
  const normalizedRoute = rawRoute.replace(/^#/, '');
  if (normalizedRoute !== '/buyer/auctions' && normalizedRoute !== '/buyer/my-auctions') {
    return '/buyer/auctions';
  }

  const params = new URLSearchParams(returnQueryIndex < 0 ? '' : returnTo.slice(returnQueryIndex + 1));
  if ([...params.keys()].some(key => !['tab', 'q', 'status', 'result', 'page'].includes(key))) {
    return '/buyer/auctions';
  }

  const tab = params.get('tab');
  if (tab !== null && tab !== 'following' && tab !== 'ended') return '/buyer/auctions';
  const mine = normalizedRoute === '/buyer/my-auctions' || tab === 'following';
  const page = params.get('page');
  if (page !== null && (!/^[1-9]\d*$/.test(page) || !Number.isSafeInteger(Number(page)))) {
    return '/buyer/auctions';
  }

  const status = params.get('status');
  const validStatuses = mine
    ? ['SCHEDULED', 'ACTIVE', 'ENDED', 'SETTLED', 'CANCELLED']
    : ['SCHEDULED', 'ACTIVE'];
  if (status !== null && !validStatuses.includes(status)) {
    return '/buyer/auctions';
  }

  const safeParams = new URLSearchParams();
  if (tab === 'ended') safeParams.set('tab', 'ended');
  else if (mine) safeParams.set('tab', 'following');
  const result = params.get('result');
  if (tab === 'ended' && (result === 'WON' || result === 'LOST' || result === 'PENDING_PAYMENT')) safeParams.set('result', result);
  const query = params.get('q');
  if (query) safeParams.set('q', query);
  if (page && Number(page) > 1) safeParams.set('page', page);
  const suffix = safeParams.toString();
  return `/buyer/auctions${suffix ? `?${suffix}` : ''}`;
}

export interface BuyerAuctionDetailProps {
  auctionId: string;
}

export function BuyerAuctionDetail({ auctionId }: BuyerAuctionDetailProps) {
  const [auction, setAuction] = useState<Auction | null>(null);
  const [history, setHistory] = useState<BuyerBidHistoryItem[]>([]);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [historyLoading, setHistoryLoading] = useState(false);
  const [historyError, setHistoryError] = useState('');
  const [historyVersion, setHistoryVersion] = useState(0);
  const [loadedHistoryVersion, setLoadedHistoryVersion] = useState(-1);
  const historyBidCount = useRef<number | null>(null);
  const lastAuctionToast = useRef('');
  const [amount, setAmount] = useState('');
  const [loading, setLoading] = useState(true);
  const [bidding, setBidding] = useState(false);
  const [loadFailed, setLoadFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [now, setNow] = useState(Date.now());
  const buyerLost = auction?.status === 'SETTLED' && auction.winner === 'OTHER' &&
    auction.your_highest_bid !== null;

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setLoadFailed(false);
    setAuction(null);
    setHistory([]);
    setHistoryOpen(false);
    setHistoryLoading(false);
    setHistoryError('');
    setHistoryVersion(0);
    setLoadedHistoryVersion(-1);
    historyBidCount.current = null;
    void getBuyerAuction(auctionId, controller.signal).then(detail => {
      if (!controller.signal.aborted) {
        setAuction(detail);
        setLoading(false);
      }
    }).catch((cause: unknown) => {
      if (!controller.signal.aborted) {
        const message = cause instanceof Error ? cause.message : 'Không thể tải chi tiết phiên.';
        setLoadFailed(true);
        toast.error(message, {
          action: { label: 'Thử lại', onClick: () => setAttempt(value => value + 1) },
        });
        setLoading(false);
      }
    });
    return () => controller.abort();
  }, [attempt, auctionId]);

  useEffect(() => {
    if (buyerLost) setHistoryOpen(true);
  }, [buyerLost]);

  useEffect(() => {
    if (!auction) return;
    let key = '';
    let message = '';
    let type: 'error' | 'success' | 'warning' = 'warning';
    if (buyerLost) {
      key = `${auction.auction_id}:lost`;
      message = 'Bạn đã thua phiên đấu giá này.';
    } else if (auction.winner === 'YOU' && auction.status === 'SETTLED') {
      if (auction.payment_status === 'PAID') {
        key = `${auction.auction_id}:paid`;
        message = 'Đã thanh toán thành công.';
        type = 'success';
      } else if (auction.payment_status === 'PAYMENT_TIMEOUT') {
        key = `${auction.auction_id}:timeout`;
        message = 'Đã hết hạn thanh toán.';
        type = 'error';
      } else if (auction.payment_status === 'PENDING' && !auction.payment_deadline_at) {
        key = `${auction.auction_id}:missing-deadline`;
        message = 'Chưa có thời hạn thanh toán từ máy chủ. Vui lòng tải lại sau.';
        type = 'error';
      } else if (auction.payment_status === 'PENDING') {
        key = `${auction.auction_id}:winner`;
        message = 'Bạn đã thắng đấu giá! Vui lòng thanh toán trong vòng 24 giờ.';
      } else if (auction.payment_status === 'FAILED') {
        key = `${auction.auction_id}:payment-failed`;
        message = 'Thanh toán chưa thành công.';
        type = 'error';
      }
    } else if (auction.winner && !(auction.winner === 'YOU' && auction.status === 'SETTLED')) {
      key = `${auction.auction_id}:result:${auction.winner}`;
      message = auction.winner === 'YOU' ? 'Bạn đang là người thắng phiên đấu giá.' : 'Phiên đấu giá đã có người thắng.';
    }
    if (!key || key === lastAuctionToast.current) return;
    lastAuctionToast.current = key;
    if (type === 'success') toast.success(message);
    else if (type === 'error') toast.error(message);
    else toast.warning(message);
  }, [auction, buyerLost]);

  useEffect(() => {
    const bidCount = auction?.bid_count;
    if (!historyOpen || bidCount === undefined ||
      (loadedHistoryVersion === historyVersion && historyBidCount.current === bidCount)) return;
    const controller = new AbortController();
    setHistoryLoading(true);
    setHistoryError('');
    void getBuyerBidHistory(auctionId, 1, 20, controller.signal)
      .then(result => {
        if (!controller.signal.aborted) {
          setHistory(result.items);
          setLoadedHistoryVersion(historyVersion);
          historyBidCount.current = bidCount;
        }
      })
      .catch((cause: unknown) => {
        if (!controller.signal.aborted) {
          const message = cause instanceof Error ? cause.message : 'Không thể tải lịch sử đấu giá.';
          setHistoryError(message);
          toast.error(message, {
            action: { label: 'Thử lại', onClick: () => setHistoryVersion(version => version + 1) },
          });
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) setHistoryLoading(false);
      });
    return () => controller.abort();
  }, [auction?.bid_count, auctionId, historyOpen, historyVersion, loadedHistoryVersion]);

  useEffect(() => {
    const shouldSubscribe = auction?.status === 'ACTIVE' || auction?.status === 'SCHEDULED' ||
      (auction?.winner === 'YOU' && auction.payment_status === 'PENDING');
    const subscriptionAuctionId = auction?.auction_id;
    if (!subscriptionAuctionId || !shouldSubscribe) return;
    const controller = new AbortController();
    const updateAuction = (detail: Auction) => {
      setAuction(detail);
    };
    void subscribeBuyerAuction(subscriptionAuctionId, controller.signal, updateAuction)
      .catch((cause: unknown) => {
        if (!controller.signal.aborted) {
          toast.error(cause instanceof Error ? cause.message : 'Mất kết nối cập nhật realtime.');
        }
      });
    return () => controller.abort();
  }, [auction?.auction_id, auction?.payment_status, auction?.status, auction?.winner]);

  useEffect(() => {
    if (auction?.payment_status !== 'PENDING' || !auction.payment_deadline_at) return;
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, [auction?.payment_deadline_at, auction?.payment_status]);

  const submitBid = async () => {
    if (!auction) return;
    setBidding(true);
    try {
      const result = await placeBuyerBid(auction.auction_id, amount.trim());
      setAmount('');
      toast.success(result.idempotent_replay ? 'Yêu cầu đặt giá đã được ghi nhận trước đó.' : 'Đặt giá thành công.');
      setAuction(current => current ? {
        ...current,
        current_price: result.current_price,
        bid_count: result.bid_count,
        your_highest_bid: result.bid_amount,
        is_outbid: false,
        end_at: result.end_at,
        status: result.status,
      } : current);
    } catch (cause) {
      const message = cause instanceof Error ? cause.message : 'Không thể đặt giá.';
      toast.error(message);
    } finally {
      setBidding(false);
    }
  };

  if (loading) return <main role="status" className="mx-auto max-w-5xl p-6">Đang tải chi tiết phiên đấu giá…</main>;
  if (loadFailed && !auction) return <main className="mx-auto max-w-5xl p-6"><a href={buyerReturnPath()} className="text-sm font-semibold text-emerald-700">← Trở về</a></main>;
  if (!auction) return null;
  const winnerSettled = auction.winner === 'YOU' && auction.status === 'SETTLED';

  return (
    <main className="mx-auto max-w-6xl space-y-5 p-4 sm:p-6">
      <a href={buyerReturnPath()} className="inline-flex items-center rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm font-semibold text-emerald-800 hover:bg-emerald-50">
        ← Quay lại danh sách
      </a>
      <BuyerAuctionOverview
        auction={auction}
        buyerLost={buyerLost}
        winnerSettled={winnerSettled}
        now={now}
        amount={amount}
        bidding={bidding}
        onAmountChange={setAmount}
        onBid={() => void submitBid()}
      />
      {!winnerSettled && (
        <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
          <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-4 sm:px-6">
            <h2 className="text-base font-bold text-slate-900">Lịch sử đặt giá</h2>
            <button type="button" aria-expanded={historyOpen} aria-controls="auction-bid-history" onClick={() => setHistoryOpen(open => !open)}
              className="cursor-pointer rounded-lg border border-slate-200 px-3 py-1.5 text-sm font-semibold text-emerald-800 hover:bg-emerald-50">
              {historyOpen ? 'Ẩn lịch sử' : 'Xem lịch sử'}
            </button>
          </div>
          <div id="auction-bid-history" hidden={!historyOpen}>
            {historyOpen && historyLoading && <p role="status" className="border-t border-slate-100 px-5 py-4 text-sm text-slate-600">Đang tải lịch sử đặt giá…</p>}
            {historyOpen && historyError && <p role="alert" className="border-t border-slate-100 px-5 py-4 text-sm text-rose-700">{historyError}</p>}
            {historyOpen && !historyLoading && !historyError && (history.length === 0 ? (
              <p className="border-t border-slate-100 px-5 py-4 text-sm text-slate-600">Chưa có lượt đặt giá.</p>
            ) : (
              <table className="w-full table-fixed text-sm">
                <thead className="bg-slate-50 text-left text-xs text-slate-600">
                  <tr>
                    <th scope="col" className="w-[34%] px-3 py-2.5 font-medium sm:px-6">Người đặt</th>
                    <th scope="col" className="w-[30%] px-2 py-2.5 text-right font-medium sm:px-4">Mức giá</th>
                    <th scope="col" className="px-3 py-2.5 text-right font-medium sm:px-6">Thời gian</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {history.map(bid => (
                    <tr key={bid.bid_id} className={bid.is_you ? 'bg-emerald-50 text-emerald-900' : 'text-slate-900'}>
                      <td className="break-words px-3 py-3 font-medium sm:px-6">{bid.is_you ? 'Bạn' : bid.bidder_label}</td>
                      <td className="break-words px-2 py-3 text-right font-semibold tabular-nums sm:px-4">{formatAuctionVnd(bid.bid_amount)}</td>
                      <td className="px-3 py-3 text-right text-xs text-slate-600 sm:px-6"><time dateTime={bid.placed_at}>{new Date(bid.placed_at).toLocaleString('vi-VN')}</time></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            ))}
          </div>
        </section>
      )}
    </main>
  );
}
