import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { Badge, Icon } from '../common/primitives';
import { useAuth } from '../../context/AuthContext';
import type { PortalRole } from '../../types/auth';
import { tailwindClasses } from '../../styles/tailwind-variants';
import { catalogService } from '../../features/catalog/services/catalog-service';
import type { CatalogCategoryNode } from '../../features/catalog/types/catalog-types';
import { CartBadge } from '../../features/commerce/components/CartBadge';
import { NotificationBell } from '../common/NotificationBell';
import { RoleSwitcher } from './RoleSwitcher';
import { HeaderChatButton } from '../../features/chat/components/HeaderChatButton';
import { navigateToPath, useRoutePath } from '../ui/RouterShim';

const buyerNavItems: { label: string; route: string; showProductCount?: boolean }[] = [
  { label: 'Trang chủ', route: '/buyer' },
  { label: 'Sản phẩm', route: '/buyer/products', showProductCount: true },
  { label: 'Đấu giá', route: '/buyer/auctions' },
  { label: 'Đơn hàng của tôi', route: '/buyer/orders' },
  { label: 'Uy tín', route: '/buyer/reputation' },
  { label: 'Hồ sơ', route: '/buyer/profile' },
];

export function BuyerPortalShell({ children }: { role?: PortalRole; children: ReactNode }) {
  const { session, logout } = useAuth();
  const [searchInput, setSearchInput] = useState('');
  const [searchType, setSearchType] = useState<'Sản phẩm' | 'Đấu giá'>('Sản phẩm');
  const [catOpen, setCatOpen] = useState(false);
  const [accountOpen, setAccountOpen] = useState(false);
  const accountRef = useRef<HTMLDivElement>(null);
  const accountTrigger = useRef<HTMLButtonElement>(null);
  const [logoutError, setLogoutError] = useState('');
  const [loggingOut, setLoggingOut] = useState(false);
  const [categories, setCategories] = useState<CatalogCategoryNode[]>([]);
  const currentPath = useRoutePath();

  useEffect(() => {
    const controller = new AbortController();
    void catalogService.getCategories(controller.signal).then(res => {
      if (!controller.signal.aborted) setCategories(res.data);
    }).catch(() => undefined);
    return () => controller.abort();
  }, []);

  useEffect(() => {
    if (!accountOpen) return;
    const closeOnOutsidePress = (event: PointerEvent) => {
      if (event.target instanceof Node && !accountRef.current?.contains(event.target)) setAccountOpen(false);
    };
    document.addEventListener('pointerdown', closeOnOutsidePress);
    return () => {
      document.removeEventListener('pointerdown', closeOnOutsidePress);
    };
  }, [accountOpen]);

  if (!session) return null;
  const userName = session.user.name || 'Khách hàng';
  const initials = userName.split(' ').filter(Boolean).map(p => p[0]).slice(-2).join('').toUpperCase() || 'KH';
  const rawRoute = (currentPath.split('?')[0] || '/buyer').toLowerCase();
  const cleanRoute = rawRoute === '/cart' ? '/buyer/cart' : rawRoute;
  const cartActive = cleanRoute === '/buyer/cart' || cleanRoute === '/buyer/checkout' || cleanRoute === '/checkout';
  const totalProductCount = categories.reduce((sum, cat) => sum + (Number(cat.productCount) || 0), 0);

  async function handleLogout() {
    setLoggingOut(true);
    setLogoutError('');
    try {
      await logout();
    } catch (error) {
      setLogoutError(error instanceof Error ? error.message : 'Không thể đăng xuất.');
    } finally {
      setLoggingOut(false);
    }
  }

  const navigateTo = (targetRoute: string) => {
    setCatOpen(false);
    navigateToPath(targetRoute);
  };

  const handleSearchSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (searchType === 'Đấu giá') {
      navigateTo('/buyer/auctions');
      return;
    }
    const q = searchInput.trim();
    navigateTo(q ? `/buyer/products?q=${encodeURIComponent(q)}` : '/buyer/products');
  };

  return (
    <div data-ui="buyer-shell" className="min-h-[100vh] [background:#f7f9fc] [color:#111b2e] min-w-0">
      <header data-ui="buyer-header" className="[background:white] [border-top:4px_solid_#0d5f45] [border-bottom:1px_solid_#dfe5ee] sticky top-[0] z-[30]">
        <div data-ui="buyer-header-main" className="min-h-[64px] max-w-[1440px] m-[auto] flex flex-wrap lg:flex-nowrap items-center gap-x-[17px] gap-y-3 px-5 py-3 lg:py-0">
          <button type="button" data-ui="buyer-logo" className="max-sm:[&_span]:hidden cursor-pointer [border:0] [background:transparent] flex items-center gap-[5px] [color:#111d35] p-[0] whitespace-nowrap [&_strong]:text-[19px] [&_strong]:tracking-[-.6px] [&_i]:w-[5px] [&_i]:h-[5px] [&_i]:rounded-[50%] [&_i]:[background:#16835d] [&_i]:[box-shadow:8px_0_#e63a43] [&_i]:m-[0_8px_0_1px] [&_span]:[color:#16835d] [&_span]:text-[7px] [&_span]:font-[800] [&_span]:tracking-[.4px]" onClick={() => navigateTo('/buyer')}>
            <strong>NEXUS</strong><i /><span>MARKETPLACE & AUCTION</span>
          </button>

          <div className="relative hidden md:block">
            <button type="button" data-ui="category-trigger" onClick={() => setCatOpen(v => !v)} aria-expanded={catOpen} aria-controls="buyer-category-menu" className="cursor-pointer h-[34px] p-[0_11px] [border:1px_solid_#dfe5ed] [background:white] rounded-[5px] [color:#536078] flex items-center gap-[7px] text-[10px] whitespace-nowrap [&_span]:ml-[5px] [&_span]:[color:#8a96a9]">
              <Icon name="grid" size={15} /> Danh mục <span>⌄</span>
            </button>
            {catOpen && (
              <div id="buyer-category-menu" className="absolute left-0 top-[40px] w-[240px] bg-white border border-[#dfe5ed] rounded-[8px] shadow-lg py-1.5 z-50">
                <button type="button" onClick={() => navigateTo('/buyer/products')} className="w-full px-3.5 py-2 text-left text-[10px] font-bold text-[#16835d] hover:bg-[#edf8f3] border-0 bg-transparent cursor-pointer flex justify-between items-center">
                  <span>Tất cả danh mục</span>{totalProductCount > 0 && <small className="text-[#8a96a9]">{totalProductCount}</small>}
                </button>
                {categories.map(cat => (
                  <button key={cat.categoryId} type="button" onClick={() => navigateTo(`/buyer/products?category=${encodeURIComponent(cat.categorySlug)}`)} className="w-full px-3.5 py-2 text-left text-[10px] text-[#354258] hover:bg-[#f2f9f6] hover:text-[#16835d] border-0 bg-transparent cursor-pointer flex justify-between items-center">
                    <span>{cat.categoryName}</span><small className="text-[#8a96a9]">{cat.productCount}</small>
                  </button>
                ))}
              </div>
            )}
          </div>

          <form onSubmit={handleSearchSubmit} data-ui="buyer-search" className="order-last lg:order-none h-[36px] basis-full lg:flex-1 lg:basis-auto lg:max-w-[650px] [border:1px_solid_#dfe5ed] [background:#f9fafc] rounded-[6px] flex overflow-hidden [&_input]:min-w-[0] [&_input]:[flex:1] [&_input]:[border:0] [&_input]:[outline:0] [&_input]:[background:transparent] [&_input]:p-[0_13px] [&_input]:text-[10px] [&_input]:[color:#25334a] [&_select]:[border:0] [&_select]:[border-left:1px_solid_#e5e9f0] [&_select]:[color:#68758b] [&_select]:[background:white] [&_select]:p-[0_7px] [&_select]:text-[9px] [&_button]:[border:0] [&_button]:[background:#16835d] [&_button]:[color:white] [&_button]:w-[58px] [&_button]:flex [&_button]:items-center [&_button]:justify-center [&_button]:gap-[4px] [&_button]:text-[9px] [[data-ui~=buyer-header]_&:focus-within]:[border-color:#74bea0] [[data-ui~=buyer-header]_&:focus-within]:[box-shadow:0_0_0_3px_#e8f7f0] [[data-ui~=buyer-header]_&_button:hover]:[background:#0d5f45]">
            <input aria-label="Tìm kiếm sản phẩm" value={searchInput} onChange={e => setSearchInput(e.target.value)} placeholder="Tìm kiếm máy ảnh Leica, đồng hồ Patek Philippe, Laptop Gaming..." />
            <select aria-label="Loại tìm kiếm" value={searchType} onChange={e => setSearchType(e.target.value as 'Sản phẩm' | 'Đấu giá')}>
              <option>Sản phẩm</option><option>Đấu giá</option>
            </select>
            <button type="submit" className="cursor-pointer"><Icon name="search" size={15} /><span>Tìm</span></button>
          </form>

          <div data-ui="buyer-header-actions" className="ml-auto lg:ml-0 flex shrink-0 items-center gap-[2px]">
            <button type="button" data-cart-flight-target data-ui={`buyer-header-icon ${cartActive ? 'active' : ''}`} className={'relative cursor-pointer ' + tailwindClasses(`buyer-header-icon ${cartActive ? 'active' : ''}`)} onClick={() => navigateTo('/buyer/cart')} aria-label="Mở giỏ hàng" aria-current={cartActive ? 'page' : undefined}><Icon name="cart" size={19} /><CartBadge /></button>
            <HeaderChatButton />
            <NotificationBell active={cleanRoute === '/buyer/notifications'} />
            <RoleSwitcher />
          </div>

          <div ref={accountRef} data-ui="buyer-account" className="relative min-w-0 shrink-0"
            onKeyDown={event => {
              if (event.key === 'Escape' && accountOpen) {
                setAccountOpen(false);
                accountTrigger.current?.focus();
              }
            }}>
            <button
              ref={accountTrigger}
              type="button"
              onClick={() => setAccountOpen(open => !open)}
              aria-label={`Tài khoản ${userName}`}
              aria-expanded={accountOpen}
              aria-controls="buyer-account-dropdown"
              className="flex cursor-pointer items-center gap-2.5 rounded-lg p-1 text-left transition-colors hover:bg-gray-50 aria-expanded:bg-gray-50"
            >
              <span aria-hidden="true" className="grid size-7 shrink-0 place-items-center rounded-full border border-[#b8e5d2] bg-[#e8f7f0] text-xs font-bold text-[#16835d]">{initials}</span>
              <span className="hidden max-w-40 truncate text-xs font-semibold text-gray-800 md:block">{userName}</span>
              <svg aria-hidden="true" className="size-3.5 shrink-0 text-gray-400" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7" />
              </svg>
            </button>
            <div id="buyer-account-dropdown" hidden={!accountOpen} className="absolute right-0 z-50 mt-2 w-52 rounded-xl border border-gray-200 bg-white py-1 text-xs shadow-lg">
              <div className="border-b border-gray-100 px-3.5 py-2">
                <p className="break-words font-semibold text-gray-800">{userName}</p>
                {session.user.email && <p className="break-all text-[11px] text-gray-500">{session.user.email}</p>}
              </div>
              <button type="button" disabled={loggingOut} onClick={() => void handleLogout()}
                className="flex w-full cursor-pointer items-center gap-2 px-3.5 py-2 text-left font-medium text-rose-600 hover:bg-rose-50 disabled:opacity-50">
                <Icon name="logout" size={14} /> {loggingOut ? 'Đang đăng xuất…' : 'Đăng xuất'}
              </button>
            </div>
          </div>
        </div>

        <nav aria-label="Điều hướng người mua" data-ui="buyer-nav" className="max-w-[1440px] h-[44px] m-[auto] p-[0_20px] flex items-stretch gap-[24px] overflow-x-auto whitespace-nowrap shrink-0 [&_button]:shrink-0 [@media(width<=1250px)]:gap-[25px] [&_button]:[border:0] [&_button]:[border-bottom:2px_solid_transparent] [&_button]:[background:transparent] [&_button]:p-[0_1px] [&_button]:[color:#4e5c72] [&_button]:text-[10px] [&_button]:relative [&_sup]:[color:#16835d] [&_sup]:ml-[4px] [&_sup]:text-[6px]">
          {buyerNavItems.map(item => {
            const isActive = item.route === '/buyer'
              ? cleanRoute === '/buyer' || cleanRoute === '/'
              : (item.route === '/buyer/cart' && cartActive) || cleanRoute.startsWith(item.route);
            return (
              <button key={item.label} type="button" onClick={() => navigateTo(item.route)} aria-current={isActive ? 'page' : undefined} data-ui={isActive ? 'active' : ''} className={'cursor-pointer ' + tailwindClasses(isActive ? 'active' : '')}>
                {item.label}{item.showProductCount && totalProductCount > 0 && <sup>{totalProductCount}</sup>}
              </button>
            );
          })}
        </nav>
      </header>

      {logoutError && <p role="alert" className="px-5 py-3 text-center text-sm text-red-700">{logoutError}</p>}
      <main data-ui="buyer-main" className="min-h-[600px]">{children}</main>

      <footer data-ui="buyer-footer" className="[background:white] [border-top:1px_solid_#e1e6ee]">
        <div data-ui="buyer-trust" className="w-[100%] m-[0] [color:white] grid grid-cols-1 md:grid-cols-3 gap-y-5 px-5 py-6 lg:px-[max(20px,calc((100%_-_1400px)/2))] [background:linear-gradient(90deg,#0d5f45,#16835d)] [box-shadow:0_8px_20px_rgba(13,95,69,.16)] [&>div]:flex [&>div]:items-center [&>div]:gap-[12px] [&>div]:p-[0_20px] [&>div]:[border-right:1px_solid_rgba(255,255,255,.2)] [&>div:last-child]:[border:0] [&_span]:flex [&_span]:flex-col [&_span]:gap-[4px] [&_strong]:text-[11px] [&_small]:[color:#c4e2d6] [&_small]:text-[8px] [&_small]:leading-[1.5]">
          <div><Icon name="shield" /><span><strong>Giao dịch an toàn</strong><small>Thanh toán được bảo vệ an toàn cho đến khi bạn nhận và kiểm tra hàng thành công.</small></span></div>
          <div><Icon name="activity" /><span><strong>Thông tin minh bạch</strong><small>Mỗi sản phẩm đều có mô tả chi tiết, nguồn gốc rõ ràng và hình ảnh thực tế xác thực.</small></span></div>
          <div><Icon name="truck" /><span><strong>Theo dõi đơn hàng rõ ràng</strong><small>Cập nhật tiến độ giao vận và trạng thái đơn hàng mọi lúc thông qua GHN và GHTK.</small></span></div>
        </div>
        <div data-ui="footer-main" className="[[data-ui~=buyer-footer]_&>div>button:hover]:[color:#16835d] max-w-[1400px] m-[0_auto] grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-[2fr_1fr_1.2fr_1fr] gap-8 lg:gap-[60px] p-[30px_20px_38px] [&>div:not([data-ui~=footer-brand])]:flex [&>div:not([data-ui~=footer-brand])]:flex-col [&>div:not([data-ui~=footer-brand])]:gap-[10px] [&>div>strong]:text-[10px] [&>div>strong]:mb-[5px] [&>div>button]:w-[fit-content] [&>div>button]:[border:0] [&>div>button]:[background:transparent] [&>div>button]:[color:#69768c] [&>div>button]:p-[0] [&>div>button]:text-[9px]">
          <div data-ui="footer-brand" className="[&_p]:[color:#728097] [&_p]:text-[9px] [&_p]:leading-[1.7] [&_p]:max-w-[360px] [&>div:last-child]:flex [&>div:last-child]:gap-[6px] [&>div:last-child]:mt-[13px]">
            <div data-ui="buyer-logo" className="[border:0] [background:transparent] flex items-center gap-[5px] [color:#111d35] p-[0] whitespace-nowrap [&_strong]:text-[19px] [&_strong]:tracking-[-.6px] [&_i]:w-[5px] [&_i]:h-[5px] [&_i]:rounded-[50%] [&_i]:[background:#16835d] [&_i]:[box-shadow:8px_0_#e63a43] [&_i]:m-[0_8px_0_1px] [&_span]:[color:#16835d] [&_span]:text-[7px] [&_span]:font-[800] [&_span]:tracking-[.4px]"><strong>NEXUS</strong><i /><span>MARKETPLACE & AUCTION</span></div>
            <p>Nền tảng thương mại điện tử và đấu giá minh bạch, an toàn cho cộng đồng người mua và người bán.</p>
            <div><Badge tone="success">Thanh toán bảo mật</Badge><Badge tone="info">GHN · GHTK</Badge></div>
          </div>
          <div><strong>Khám phá</strong><button type="button" className="cursor-pointer" onClick={() => navigateTo('/buyer/products')}>Sản phẩm</button><button type="button" className="cursor-pointer" onClick={() => navigateTo('/buyer/auctions')}>Đấu giá trực tiếp</button></div>
          <div><strong>Hỗ trợ người mua</strong><button type="button" className="cursor-pointer" onClick={() => navigateTo('/buyer/orders')}>Đơn hàng của tôi</button><button type="button" className="cursor-pointer" onClick={() => navigateTo('/buyer/notifications')}>Trung tâm thông báo</button><button type="button" className="cursor-pointer" onClick={() => navigateTo('/buyer/reputation')}>Uy tín & đánh giá</button></div>
          <div><strong>Tài khoản</strong><button type="button" className="cursor-pointer" onClick={() => navigateTo('/buyer/profile')}>Hồ sơ cá nhân</button><button type="button" className="cursor-pointer" onClick={() => navigateTo('/buyer/profile')}>Đổi mật khẩu</button><button type="button" className="cursor-pointer" onClick={() => navigateTo('/buyer/notifications')}>Tùy chọn thông báo</button></div>
        </div>
        <div data-ui="footer-bottom" className="flex min-h-[45px] flex-col items-center justify-center gap-1 border-t border-[#e7ebf1] px-5 py-2 text-center text-[9px] text-slate-500 sm:flex-row sm:gap-3">
          <span>© 2026 Nexus Marketplace & Auction.</span>
          <span aria-hidden="true" className="hidden h-3 w-px bg-slate-200 sm:block" />
          <span>Hỗ trợ trực tuyến · Giao dịch minh bạch</span>
        </div>
      </footer>
    </div>
  );
}
