import { useEffect, useMemo, useState } from 'react';
import { toast } from 'sonner';
import { useAuth } from '../../../context/AuthContext';
import {
  getBuyerAuction,
  getBuyerAuctions,
  placeBuyerBid,
  subscribeBuyerAuction,
} from '../../auction/services/buyer-auction-service';
import type { BuyerAuctionDetail } from '../../auction/types/buyer-auction-types';

function formatVnd(value: string): string {
  return `${Number(value).toLocaleString('vi-VN')} ₫`;
}

function countdownLabel(milliseconds: number): string {
  const seconds = Math.max(0, Math.floor(milliseconds / 1000));
  const days = Math.floor(seconds / 86400);
  const hours = Math.floor((seconds % 86400) / 3600);
  const minutes = Math.floor((seconds % 3600) / 60);
  const remainder = seconds % 60;
  return days > 0
    ? `${days} ngày ${hours.toString().padStart(2, '0')}:${minutes.toString().padStart(2, '0')}:${remainder.toString().padStart(2, '0')}`
    : `${hours.toString().padStart(2, '0')}:${minutes.toString().padStart(2, '0')}:${remainder.toString().padStart(2, '0')}`;
}

export function ProductAuctionPanel({ productId }: { productId: string }) {
  const { session } = useAuth();
  const isBuyer = Boolean(session?.user.roles.includes('BUYER'));
  const [auction, setAuction] = useState<BuyerAuctionDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [remaining, setRemaining] = useState(0);
  const [amount, setAmount] = useState('');
  const [bidding, setBidding] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!isBuyer) {
      setLoading(false);
      return;
    }
    const controller = new AbortController();
    setLoading(true);
    setError('');
    setAuction(null);
    void getBuyerAuctions({ productId, page: 1, pageSize: 10 }, controller.signal)
      .then(result => {
        const productAuctions = result.items.filter(item => item.product_id === productId);
        const selected = productAuctions.find(item => item.status === 'ACTIVE')
          ?? productAuctions.find(item => item.status === 'SCHEDULED')
          ?? productAuctions[0];
        if (!selected) {
          setAuction(null);
          return;
        }
        return getBuyerAuction(selected.auction_id, controller.signal).then(setAuction);
      })
      .catch(cause => {
        if (!controller.signal.aborted) {
          const message = cause instanceof Error ? cause.message : 'Không tải được thông tin phiên đấu giá.';
          setError(message);
          toast.error(message);
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [isBuyer, productId]);

  useEffect(() => {
    if (!auction || (auction.status !== 'ACTIVE' && auction.status !== 'SCHEDULED')) return;
    const target = new Date(auction.status === 'SCHEDULED' ? auction.start_at : auction.end_at).getTime();
    const update = () => setRemaining(Math.max(0, target - Date.now()));
    update();
    const interval = window.setInterval(update, 1000);
    return () => window.clearInterval(interval);
  }, [auction?.end_at, auction?.start_at, auction?.status]);

  useEffect(() => {
    if (!auction || (auction.status !== 'ACTIVE' && auction.status !== 'SCHEDULED')) return;
    const controller = new AbortController();
    void subscribeBuyerAuction(auction.auction_id, controller.signal, setAuction).catch(cause => {
      if (!controller.signal.aborted) {
        toast.error(cause instanceof Error ? cause.message : 'Mất kết nối cập nhật phiên đấu giá.');
      }
    });
    return () => controller.abort();
  }, [auction?.auction_id, auction?.status]);

  const minimumBid = useMemo(() => {
    if (!auction) return '0';
    const current = BigInt(auction.current_price);
    return (auction.bid_count > 0 ? current + BigInt(auction.bid_increment) : current).toString();
  }, [auction]);
  const validBidAmount = /^\d+$/.test(amount) && BigInt(amount) >= BigInt(minimumBid);

  const submitBid = async () => {
    if (!auction) return;
    setBidding(true);
    try {
      const result = await placeBuyerBid(auction.auction_id, amount.trim());
      setAuction(current => current ? {
        ...current,
        current_price: result.current_price,
        bid_count: result.bid_count,
        your_highest_bid: result.bid_amount,
        is_outbid: false,
        end_at: result.end_at,
        status: result.status,
      } : current);
      setAmount('');
      toast.success(result.idempotent_replay ? 'Yêu cầu đặt giá đã được ghi nhận.' : 'Đặt giá thành công.');
    } catch (cause) {
      toast.error(cause instanceof Error ? cause.message : 'Không thể đặt giá.');
    } finally {
      setBidding(false);
    }
  };

  if (!isBuyer) {
    return (
      <section className="rounded-2xl border border-amber-200 bg-amber-50 p-5">
        <h2 className="text-lg font-bold text-slate-900">Sản phẩm đấu giá</h2>
        <p className="mt-2 text-sm text-slate-600">Đăng nhập Buyer để xem phiên và tham gia đặt giá.</p>
        <a href={`/login?returnTo=${encodeURIComponent(window.location.hash ? window.location.hash.slice(1) : `${window.location.pathname}${window.location.search}`)}`} className="mt-3 inline-flex rounded-lg bg-emerald-700 px-4 py-2 text-sm font-semibold text-white">Đăng nhập Buyer</a>
      </section>
    );
  }

  return (
    <section data-ui="product-auction-panel" className="rounded-2xl border border-emerald-200 bg-gradient-to-br from-emerald-50 to-white p-5 shadow-sm sm:p-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <span className="inline-flex rounded-full bg-emerald-100 px-3 py-1 text-xs font-bold uppercase tracking-wide text-emerald-800">Đấu giá NEXUS</span>
          <h2 className="mt-3 text-xl font-bold text-slate-900">Tham gia phiên đấu giá</h2>
        </div>
        {auction && <span className="rounded-full bg-white px-3 py-1 text-xs font-semibold text-slate-700">{auction.status === 'ACTIVE' ? 'Đang diễn ra' : auction.status === 'SCHEDULED' ? 'Sắp mở' : 'Đã kết thúc'}</span>}
      </div>
      {loading && <p role="status" className="mt-4 text-sm text-slate-600">Đang tải phiên đấu giá…</p>}
      {!loading && !error && !auction && <p className="mt-4 text-sm text-slate-600">Hiện chưa có phiên đấu giá khả dụng cho sản phẩm này.</p>}
      {auction && (
        <div className="mt-5 grid gap-5 md:grid-cols-[1fr_280px]">
          <dl className="grid gap-3 sm:grid-cols-2">
            <div className="rounded-xl bg-white p-4"><dt className="text-xs font-medium text-slate-500">Giá hiện tại</dt><dd className="mt-1 text-2xl font-extrabold text-emerald-800">{formatVnd(auction.current_price)}</dd></div>
            <div className="rounded-xl bg-white p-4"><dt className="text-xs font-medium text-slate-500">{auction.status === 'SCHEDULED' ? 'Bắt đầu sau' : 'Thời gian còn lại'}</dt><dd className="mt-1 font-mono text-xl font-bold text-slate-900">{auction.status === 'ACTIVE' || auction.status === 'SCHEDULED' ? countdownLabel(remaining) : 'Đã kết thúc'}</dd></div>
            <div className="rounded-xl bg-white p-4"><dt className="text-xs font-medium text-slate-500">Số lượt đặt giá</dt><dd className="mt-1 text-lg font-bold text-slate-900">{auction.bid_count}</dd></div>
            <div className="rounded-xl bg-white p-4"><dt className="text-xs font-medium text-slate-500">Mã phiên</dt><dd className="mt-1 truncate text-sm font-semibold text-slate-900">{auction.auction_code}</dd></div>
          </dl>
          <div className="rounded-xl border border-emerald-100 bg-white p-4">
            <label htmlFor="product-bid-amount" className="text-sm font-semibold text-slate-800">Giá bạn muốn đặt</label>
            <p className="mt-1 text-xs text-slate-500">Tối thiểu {formatVnd(minimumBid)}</p>
            <input id="product-bid-amount" type="number" min={minimumBid} step={auction.bid_increment} value={amount} onChange={event => setAmount(event.target.value)} disabled={auction.status !== 'ACTIVE' || bidding} className="mt-3 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm outline-none focus:border-emerald-600 focus:ring-2 focus:ring-emerald-100" />
            <button type="button" disabled={auction.status !== 'ACTIVE' || remaining <= 0 || bidding || !validBidAmount} onClick={() => void submitBid()} className="mt-3 w-full rounded-lg bg-emerald-700 px-4 py-3 text-sm font-bold text-white transition hover:bg-emerald-800 disabled:cursor-not-allowed disabled:opacity-50">{bidding ? 'Đang đặt giá…' : 'Đặt giá ngay'}</button>
          </div>
        </div>
      )}
      {auction && <a href={`#/buyer/auctions/${encodeURIComponent(auction.auction_id)}`} className="mt-4 inline-flex text-sm font-semibold text-emerald-800 underline">Xem chi tiết phiên đấu giá</a>}
    </section>
  );
}
