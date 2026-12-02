import { useEffect, useRef, useState } from 'react';
import { toast } from 'sonner';
import { getBuyerAuctions, getMyAuctions } from '../services/buyer-auction-service';
import type { BuyerAuctionItem, BuyerAuctionResult, BuyerAuctionTab, BuyerMyAuctionItem } from '../types/buyer-auction-types';
import { formatAuctionPaymentCountdown } from '../utils/auction-formatters';
import { useDebounce } from '../../../hooks/use-debounce';

const vnd = (value: string) => `${Number(value).toLocaleString('vi-VN')} ₫`;
const date = (value: string) => new Date(value).toLocaleString('vi-VN');
const labels = {
  SCHEDULED: 'Sắp diễn ra',
  ACTIVE: 'Đang diễn ra',
  ENDED: 'Đã kết thúc',
  SETTLED: 'Đã có kết quả',
  CANCELLED: 'Đã hủy',
} as const;
const participationLabels = {
  LEADING: 'Đang dẫn đầu',
  OUTBID: 'Đã bị vượt giá',
  WON: 'Đã thắng',
  LOST: 'Đã thua',
} as const;

const emptyMessages = {
  all: 'Hiện chưa có phiên đấu giá đang diễn ra.',
  following: 'Hiện bạn chưa theo phiên đấu giá nào đang diễn ra.',
  ended: 'Bạn chưa tham gia phiên đấu giá nào đã kết thúc.',
} as const;

function pendingPaymentDeadline(item: BuyerAuctionItem | BuyerMyAuctionItem): number {
  return 'participation' in item && item.participation === 'WON' && item.status === 'SETTLED'
    && item.payment_status === 'PENDING' && item.payment_deadline_at
    ? Date.parse(item.payment_deadline_at)
    : NaN;
}

function initialListState(initialQuery: string) {
  const params = new URLSearchParams(initialQuery);
  const page = Number(params.get('page'));
  const requestedResult = params.get('result');
  const result: BuyerAuctionResult = requestedResult === 'WON' || requestedResult === 'LOST' || requestedResult === 'PENDING_PAYMENT'
    ? requestedResult
    : 'ALL';
  return {
    page: Number.isSafeInteger(page) && page > 0 ? page : 1,
    query: params.get('q') ?? '',
    result,
  };
}

export interface BuyerAuctionListProps {
  tab: BuyerAuctionTab;
  initialQuery: string;
}

export function BuyerAuctionList({ tab, initialQuery }: BuyerAuctionListProps) {
  const [initial] = useState(() => initialListState(initialQuery));
  const [items, setItems] = useState<(BuyerAuctionItem | BuyerMyAuctionItem)[]>([]);
  const [page, setPage] = useState(initial.page);
  const [totalPages, setTotalPages] = useState(0);
  const [query, setQuery] = useState(initial.query);
  const debouncedQuery = useDebounce(query, 350);
  const [resultFilter, setResultFilter] = useState(initial.result);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [attempt, setAttempt] = useState(0);
  const [now, setNow] = useState(Date.now);
  const restoredScroll = useRef(false);
  const scrollStorageKey = `buyer-auctions-${tab}-scroll`;

  useEffect(() => {
    if (query !== debouncedQuery) return;
    const controller = new AbortController();
    setLoading(true);
    setError('');
    const request = { page, pageSize: 12, q: debouncedQuery.trim() || undefined };
    const fetchPage = tab === 'all'
      ? getBuyerAuctions({ ...request, status: 'ACTIVE' }, controller.signal)
      : getMyAuctions(tab === 'ended' ? { ...request, result: resultFilter } : { ...request, status: 'ACTIVE' }, controller.signal);
    void fetchPage
      .then(result => {
        if (!controller.signal.aborted) {
          const lastPage = Math.max(1, result.totalPages);
          if (page > lastPage) {
            setPage(lastPage);
            return;
          }
          setItems(result.items);
          setTotalPages(result.totalPages);
          setLoading(false);
        }
      })
      .catch((cause: unknown) => {
        if (!controller.signal.aborted) {
          const message = cause instanceof Error ? cause.message : 'Không thể tải phiên đấu giá.';
          setError(message);
          toast.error(message, {
            action: { label: 'Thử lại', onClick: () => setAttempt(value => value + 1) },
          });
          setLoading(false);
        }
      });
    return () => controller.abort();
  }, [attempt, debouncedQuery, tab, page, query, resultFilter]);

  useEffect(() => {
    if (tab !== 'following' || loading || error || !items.length) return;
    const nextEnd = Math.min(...items.map(item => Date.parse(item.end_at)));
    if (!Number.isFinite(nextEnd)) return;
    const delay = Math.min(2_147_483_647, Math.max(1000, nextEnd - Date.now()));
    const timer = window.setTimeout(() => setAttempt(value => value + 1), delay);
    return () => window.clearTimeout(timer);
  }, [error, items, loading, tab]);

  useEffect(() => {
    if (tab !== 'ended' || loading || error) return;
    const currentTime = Date.now();
    const deadlines = items.map(pendingPaymentDeadline).filter(deadline => deadline > currentTime);
    setNow(currentTime);
    if (!deadlines.length) return;

    const firstDeadline = Math.min(...deadlines);
    const lastDeadline = Math.max(...deadlines);
    const timer = window.setInterval(() => {
      const currentTime = Date.now();
      setNow(currentTime);
      if (resultFilter === 'PENDING_PAYMENT' && currentTime >= firstDeadline) {
        window.clearInterval(timer);
        setAttempt(value => value + 1);
      } else if (currentTime >= lastDeadline) {
        window.clearInterval(timer);
      }
    }, 1000);
    return () => window.clearInterval(timer);
  }, [error, items, loading, resultFilter, tab]);

  useEffect(() => {
    if (loading || restoredScroll.current) return;
    const saved = sessionStorage.getItem(scrollStorageKey);
    if (saved === null) return;
    const scrollY = Number(saved);
    if (!Number.isFinite(scrollY) || scrollY < 0) {
      sessionStorage.removeItem(scrollStorageKey);
      return;
    }
    restoredScroll.current = true;
    requestAnimationFrame(() => {
      window.scrollTo(0, scrollY);
      sessionStorage.removeItem(scrollStorageKey);
    });
  }, [loading, scrollStorageKey]);

  const returnTo = (() => {
    const params = new URLSearchParams();
    if (tab !== 'all') params.set('tab', tab);
    if (query.trim()) params.set('q', query.trim());
    if (tab === 'ended' && resultFilter !== 'ALL') params.set('result', resultFilter);
    if (page > 1) params.set('page', String(page));
    const suffix = params.toString();
    return `/buyer/auctions${suffix ? `?${suffix}` : ''}`;
  })();
  return (
    <div className="space-y-5">
      <div className="flex flex-wrap gap-3">
        <input aria-label="Tìm phiên đấu giá" value={query} onChange={event => { setPage(1); setQuery(event.target.value); }} placeholder="Tìm tên sản phẩm hoặc mã phiên" className="w-full min-w-0 flex-1 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm sm:min-w-60" />
        {tab === 'ended' && <select aria-label="Lọc kết quả đấu giá" value={resultFilter} onChange={event => { setPage(1); setResultFilter(event.target.value as BuyerAuctionResult); }} className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm">
          <option value="ALL">Tất cả kết quả</option>
          <option value="WON">Đã thắng</option>
          <option value="PENDING_PAYMENT">Chờ thanh toán</option>
          <option value="LOST">Đã thua</option>
        </select>}
      </div>
      {loading && <p role="status" className="rounded-lg bg-white p-6 text-sm text-slate-600">Đang tải phiên đấu giá…</p>}
      {!loading && !error && items.length === 0 && <p className="rounded-lg border border-slate-200 bg-white p-8 text-center text-sm text-slate-600">{query.trim() || resultFilter !== 'ALL' ? 'Không tìm thấy phiên đấu giá phù hợp.' : emptyMessages[tab]}</p>}
      {!loading && !error && items.length > 0 && (
        <section className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {items.map(item => {
            const remaining = pendingPaymentDeadline(item) - now;
            return (
              <article key={item.auction_id} className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
                {item.image_url ? <img src={item.image_url} alt="" className="h-44 w-full object-cover" /> : <div className="grid h-44 place-items-center bg-slate-100 text-sm text-slate-500">Không có ảnh</div>}
                <div className="space-y-3 p-4">
                  <div className="flex justify-between gap-3"><span className="font-mono text-xs text-slate-500">{item.auction_code}</span><span className="text-xs font-semibold text-emerald-700">{labels[item.status]}</span></div>
                  <h2 className="font-semibold text-slate-900">{item.product_name}</h2>
                  <dl className="grid grid-cols-2 gap-2 text-xs">
                    <div><dt className="text-slate-500">Giá hiện tại</dt><dd className="font-bold text-slate-900">{vnd(item.current_price)}</dd></div>
                    <div><dt className="text-slate-500">Bước giá</dt><dd className="font-semibold">{vnd(item.bid_increment)}</dd></div>
                    <div><dt className="text-slate-500">Lượt giá</dt><dd className="font-semibold">{item.bid_count}</dd></div>
                    <div><dt className="text-slate-500">{item.status === 'SCHEDULED' ? 'Bắt đầu' : 'Kết thúc'}</dt><dd className="font-semibold">{date(item.status === 'SCHEDULED' ? item.start_at : item.end_at)}</dd></div>
                  </dl>
                  {'participation' in item && <p className="rounded bg-slate-50 p-2 text-xs"><strong>{participationLabels[item.participation]}</strong> · Giá cao nhất của bạn {vnd(item.your_highest_bid)}</p>}
                  {remaining > 0 && <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                    <span className="inline-flex items-center gap-2 rounded-full bg-amber-100 px-2.5 py-1 text-xs font-semibold text-amber-900">
                      Chờ thanh toán <span role="timer" aria-label="Thời gian thanh toán còn lại" className="tabular-nums">{formatAuctionPaymentCountdown(remaining)}</span>
                    </span>
                  </div>}
                  <a
                    className="inline-flex rounded-lg bg-emerald-700 px-3 py-2 text-sm font-semibold text-white hover:bg-emerald-800"
                    href={`#/buyer/auctions/${encodeURIComponent(item.auction_id)}?returnTo=${encodeURIComponent(returnTo)}`}
                    onClick={() => {
                      sessionStorage.setItem(scrollStorageKey, String(window.scrollY));
                    }}
                  >
                    Xem chi tiết
                  </a>
                </div>
              </article>
            );
          })}
        </section>
      )}
      {!loading && !error && totalPages > 1 && <nav aria-label="Phân trang" className="flex justify-center gap-3"><button disabled={page <= 1} onClick={() => setPage(value => value - 1)} className="rounded border px-3 py-2 text-sm disabled:opacity-40">Trước</button><span className="py-2 text-sm">{page} / {totalPages}</span><button disabled={page >= totalPages} onClick={() => setPage(value => value + 1)} className="rounded border px-3 py-2 text-sm disabled:opacity-40">Sau</button></nav>}
    </div>
  );
}
