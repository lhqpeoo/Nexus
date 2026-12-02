import { useEffect } from 'react';
import { Link, navigateToPath, useRoutePath } from '../../components/ui/RouterShim';
import { BuyerAuctionList } from '../../features/auction/components/BuyerAuctionList';
import type { BuyerAuctionTab } from '../../features/auction/types/buyer-auction-types';

const tabs = [
  { id: 'all', to: '/buyer/auctions', label: 'Tất cả đấu giá' },
  { id: 'following', to: '/buyer/auctions?tab=following', label: 'Đang theo' },
  { id: 'ended', to: '/buyer/auctions?tab=ended', label: 'Đã kết thúc' },
];

export function BuyerAuctionsPage({ legacyMine = false }: { legacyMine?: boolean }) {
  const path = useRoutePath();
  const query = path.split('?')[1] ?? '';
  const requestedTab = new URLSearchParams(query).get('tab');
  const currentTab: BuyerAuctionTab = legacyMine || requestedTab === 'following'
    ? 'following'
    : requestedTab === 'ended' ? 'ended' : 'all';

  useEffect(() => {
    if (!legacyMine) return;
    const params = new URLSearchParams(query);
    params.set('tab', 'following');
    navigateToPath(`/buyer/auctions?${params}`, { replace: true });
  }, [legacyMine, query]);

  return (
    <div className="mx-auto max-w-6xl space-y-5 p-4 sm:p-6">
      <h1 className="text-2xl font-bold text-slate-900">Đấu giá</h1>
      <nav aria-label="Danh sách đấu giá" className="inline-flex flex-wrap gap-1 rounded-xl border border-slate-200 bg-white p-1">
        {tabs.map(tab => (
          <Link
            key={tab.to}
            to={tab.to}
            aria-current={currentTab === tab.id ? 'page' : undefined}
            className={`rounded-lg px-4 py-2 text-sm font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-emerald-700 ${currentTab === tab.id ? 'bg-emerald-700 text-white' : 'text-slate-600 hover:bg-slate-100'}`}
          >
            {tab.label}
          </Link>
        ))}
      </nav>
      {!legacyMine && <BuyerAuctionList key={path} tab={currentTab} initialQuery={query} />}
    </div>
  );
}
