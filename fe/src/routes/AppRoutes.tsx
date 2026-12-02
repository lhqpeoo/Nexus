import { useSellerNotificationSummary } from '../features/fulfillment-notify/hooks/use-seller-notification-summary';
import { lazy, Suspense, useEffect, useState } from 'react';
import { toast } from 'sonner';
import { useAuth } from '../context/AuthContext';
import { LoginPage } from '../pages/auth/LoginPage';
import { Button } from '../components/common/primitives';
import { PortalChrome } from '../components/shared/PortalChrome';
import { isPortalRole, roleLabels, type PortalRole } from '../types/auth';
import { Link, navigateToPath, useRoutePath } from '../components/ui/RouterShim';
import { BuyerRoutePage } from '../pages/user/BuyerRoutePage';

const AdminCategoryProfilePage = lazy(() => import('../features/catalog/components/AdminCategoryProfilePage').then(module => ({ default: module.AdminCategoryProfilePage })));
const AdminProductProfilePage = lazy(() => import('../features/catalog/components/AdminProductProfilePage').then(module => ({ default: module.AdminProductProfilePage })));
const AdminProductCreatePage = lazy(() => import('../features/catalog/components/AdminProductCreatePage').then(module => ({ default: module.AdminProductCreatePage })));
const AdminUserProfilePage = lazy(() => import('../features/iam/components/AdminUserProfilePage').then(module => ({ default: module.AdminUserProfilePage })));
const SellerInventoryPage = lazy(() => import('../features/fulfillment-notify/components/SellerInventoryPage').then(module => ({ default: module.SellerInventoryPage })));
const OrderReceiptPage = lazy(() => import('../features/commerce/components/OrderReceiptPage').then(module => ({ default: module.OrderReceiptPage })));
const SellerNotificationsPage = lazy(() => import('../features/fulfillment-notify/components/SellerNotificationsPage').then(module => ({ default: module.SellerNotificationsPage })));
const AdminHomePage = lazy(() => import('../pages/admin/AdminHomePage').then(module => ({ default: module.AdminHomePage })));
const AdminUsersPage = lazy(() => import('../pages/admin/AdminUsersPage').then(module => ({ default: module.AdminUsersPage })));
const AdminRolesPage = lazy(() => import('../pages/admin/AdminRolesPage').then(module => ({ default: module.AdminRolesPage })));
const AdminProductsPage = lazy(() => import('../pages/admin/AdminProductsPage').then(module => ({ default: module.AdminProductsPage })));
const AdminCategoriesPage = lazy(() => import('../pages/admin/AdminCategoriesPage').then(module => ({ default: module.AdminCategoriesPage })));
const AdminNotificationsPage = lazy(() => import('../pages/admin/AdminNotificationsPage').then(module => ({ default: module.AdminNotificationsPage })));
const AdminNotificationCreatePage = lazy(() => import('../pages/admin/AdminNotificationCreatePage').then(module => ({ default: module.AdminNotificationCreatePage })));
const AdminOrdersPage = lazy(() => import('../pages/admin/AdminOrdersPage').then(module => ({ default: module.AdminOrdersPage })));
const AdminAuctionsPage = lazy(() => import('../pages/admin/AdminAuctionsPage').then(module => ({ default: module.AdminAuctionsPage })));
const AdminShippingPage = lazy(() => import('../pages/admin/AdminShippingPage').then(module => ({ default: module.AdminShippingPage })));
const AdminShipmentCreatePage = lazy(() => import('../pages/admin/AdminShipmentCreatePage').then(module => ({ default: module.AdminShipmentCreatePage })));
const AdminReputationPage = lazy(() => import('../pages/admin/AdminReputationPage').then(module => ({ default: module.AdminReputationPage })));
const AdminSellerViolationsPage = lazy(() => import('../pages/admin/AdminSellerViolationsPage').then(module => ({ default: module.AdminSellerViolationsPage })));
const AdminAuditLogsPage = lazy(() => import('../pages/admin/AdminAuditLogsPage').then(module => ({ default: module.AdminAuditLogsPage })));
const AdminEventLogsPage = lazy(() => import('../pages/admin/AdminEventLogsPage').then(module => ({ default: module.AdminEventLogsPage })));
const BuyerAuctionsPage = lazy(() => import('../pages/user/BuyerAuctionsPage').then(module => ({ default: module.BuyerAuctionsPage })));
const BuyerAuctionDetailPage = lazy(() => import('../pages/user/BuyerAuctionDetailPage').then(module => ({ default: module.BuyerAuctionDetailPage })));
const SellerHomePage = lazy(() => import('../pages/seller/SellerHomePage').then(module => ({ default: module.SellerHomePage })));
const SellerComplaintsPage = lazy(() => import('../pages/seller/SellerComplaintsPage').then(module => ({ default: module.SellerComplaintsPage })));
const SellerUI = lazy(() => import('../pages/seller/SellerUI').then(module => ({ default: module.SellerUI })));
const SellerProductsPage = lazy(() => import('../features/catalog/components/SellerProductsPage').then(module => ({ default: module.SellerProductsPage })));
const SellerAuctionList = lazy(() => import('../features/auction/components/SellerAuctionList').then(module => ({ default: module.SellerAuctionList })));
const SellerAuctionDetail = lazy(() => import('../features/auction/components/SellerAuctionDetail').then(module => ({ default: module.SellerAuctionDetail })));
const SellerAuctionForm = lazy(() => import('../features/auction/components/SellerAuctionForm').then(module => ({ default: module.SellerAuctionForm })));
const SupportHomePage = lazy(() => import('../pages/support/SupportHomePage').then(module => ({ default: module.SupportHomePage })));
const SupportComplaintsPage = lazy(() => import('../pages/support/SupportComplaintsPage').then(module => ({ default: module.SupportComplaintsPage })));
const SupportUsersPage = lazy(() => import('../pages/support/SupportUsersPage').then(module => ({ default: module.SupportUsersPage })));
const SupportOrdersPage = lazy(() => import('../pages/support/SupportOrdersPage').then(module => ({ default: module.SupportOrdersPage })));
const SupportAuctionsPage = lazy(() => import('../pages/support/SupportAuctionsPage').then(module => ({ default: module.SupportAuctionsPage })));
const SupportShippingPage = lazy(() => import('../pages/support/SupportShippingPage').then(module => ({ default: module.SupportShippingPage })));
const SupportReputationPage = lazy(() => import('../pages/support/SupportReputationPage').then(module => ({ default: module.SupportReputationPage })));
const SupportEventLogsPage = lazy(() => import('../pages/support/SupportEventLogsPage').then(module => ({ default: module.SupportEventLogsPage })));
const SupportSystemStatusPage = lazy(() => import('../pages/support/SupportSystemStatusPage').then(module => ({ default: module.SupportSystemStatusPage })));
const SupportNotificationsPage = lazy(() => import('../pages/support/SupportNotificationsPage').then(module => ({ default: module.SupportNotificationsPage })));
const SupportProfilePage = lazy(() => import('../pages/support/SupportProfilePage').then(module => ({ default: module.SupportProfilePage })));
const RegisterPage = lazy(() => import('../pages/auth/RegisterPage').then(module => ({ default: module.RegisterPage })));
const VerifyEmailPage = lazy(() => import('../pages/auth/VerifyEmailPage').then(module => ({ default: module.VerifyEmailPage })));
const ResendVerificationPage = lazy(() => import('../pages/auth/ResendVerificationPage').then(module => ({ default: module.ResendVerificationPage })));
const ForgotPasswordPage = lazy(() => import('../pages/auth/ForgotPasswordPage').then(module => ({ default: module.ForgotPasswordPage })));
const ResetPasswordPage = lazy(() => import('../pages/auth/ResetPasswordPage').then(module => ({ default: module.ResetPasswordPage })));
const BuyerCartRoute = lazy(() => import('../features/commerce/components/CartPage').then(module => ({ default: module.BuyerCartRoute })));
const CartCheckoutReview = lazy(() => import('../features/commerce/components/CartCheckoutReview').then(module => ({ default: module.CartCheckoutReview })));
const CartPortalShell = lazy(() => import('../components/layout/BuyerPortalShell').then(module => ({ default: module.BuyerPortalShell })));

function Status({ title, children }: { title: string; children?: React.ReactNode }) {
  return (
    <main data-ui="auth-status-page" className="min-h-[100vh] p-[24px] grid [place-items:center] [background:radial-gradient(circle_at_50%_20%,#edf8f3,#f4f8f6_55%)] [&>div]:w-[min(480px,100%)] [&>div]:p-[34px] [&>div]:flex [&>div]:flex-col [&>div]:items-center [&>div]:gap-[11px] [&>div]:[background:white] [&>div]:[border:1px_solid_#dfe8e3] [&>div]:rounded-[14px] [&>div]:[box-shadow:0_18px_45px_rgba(18,58,44,.12)] [&>div]:text-center [&_h1]:m-[3px_0_0] [&_h1]:[color:#17243a] [&_h1]:text-[22px] [&_p]:max-w-[390px] [&_p]:m-[0] [&_p]:[color:#718096] [&_p]:text-[9px] [&_p]:leading-[1.65]">
      <div><h1>{title}</h1>{children}</div>
    </main>
  );
}

function Portal({ role, currentRoute, currentParams }: { role: PortalRole; currentRoute?: string; currentParams?: URLSearchParams }) {
  const { session } = useAuth();
  const notifications = useSellerNotificationSummary(role === 'SELLER' ? session?.user.id : undefined);

  const renderContent = () => {
    const sub = (currentRoute || '').toLowerCase();
    if (role === 'ADMIN') {
      const id = currentParams?.get('id');
      const viewOnly = currentParams?.get('view') === '1';
      if (sub === '/admin/users') return id ? <AdminUserProfilePage key={id} userId={id} viewOnly={viewOnly} /> : <AdminUsersPage />;
      if (sub === '/admin/roles') return <AdminRolesPage />;
      if (sub === '/admin/products/create') return <AdminProductCreatePage />;
      if (sub === '/admin/products') return id ? <AdminProductProfilePage key={id} productId={id} viewOnly={viewOnly} /> : <AdminProductsPage />;
      if (sub === '/admin/categories/create') return <AdminCategoryProfilePage />;
      if (sub === '/admin/categories') return id ? <AdminCategoryProfilePage key={id} categoryId={id} viewOnly={viewOnly} /> : <AdminCategoriesPage />;
      if (sub === '/admin/orders') return <AdminOrdersPage />;
      if (sub === '/admin/auctions') return <AdminAuctionsPage />;
      if (sub === '/admin/shipping/create') return <AdminShipmentCreatePage />;
      if (sub === '/admin/shipping') return <AdminShippingPage initialShipmentId={currentParams?.get('shipment') ?? undefined} />;
      if (sub === '/admin/reputation' || sub === '/admin/reputation/adjust') {
        return <AdminReputationPage adjustmentUserId={sub.endsWith('/adjust') ? currentParams?.get('id') ?? '' : undefined} />;
      }
      if (sub === '/admin/notifications/create') return <AdminNotificationCreatePage />;
      if (sub === '/admin/seller-violations') return <AdminSellerViolationsPage />;
      if (sub === '/admin/notifications' || sub === '/admin/notifications/detail') {
        return <AdminNotificationsPage detailId={sub.endsWith('/detail') ? id ?? '' : undefined} />;
      }
      if (sub === '/admin/audit-logs' || sub === '/admin/audit-logs/detail') {
        return <AdminAuditLogsPage detailId={sub.endsWith('/detail') ? currentParams?.get('id') ?? '' : undefined} />;
      }
      if (sub === '/admin/event-logs' || sub === '/admin/event-logs/detail') {
        return <AdminEventLogsPage detailId={sub.endsWith('/detail') ? id ?? '' : undefined} />;
      }
      return <AdminHomePage />;
    }

    if (role === 'SELLER') {
      const orderId = currentParams?.get('id') || undefined;
      const trackingId = currentParams?.get('tracking') || undefined;
      const handleSellerNavigate = (page: string, targetId?: string) => {
        const routeMap: Record<string, string> = {
          'Bảng điều khiển': '/seller',
          'Sản phẩm': '/seller/products',
          'Kho & SKU': '/seller/inventory',
          'Quản lý kho': '/seller/inventory',
          'Đơn hàng': targetId ? `/seller/orders?id=${encodeURIComponent(targetId)}` : '/seller/orders',
          'Đấu giá': '/seller/auctions',
          'Fulfillment & Shipping': targetId ? `/seller/shipping?tracking=${encodeURIComponent(targetId)}` : '/seller/shipping',
          'Uy tín': '/seller/reputation',
          'Thông báo': '/seller/notifications',
        };
        navigateToPath(routeMap[page] || '/seller');
      };
      if (sub.startsWith('/seller/products')) return <SellerProductsPage subRoute={sub} />;
      if (sub === '/seller/inventory' || sub === '/seller/sku') return <SellerInventoryPage />;
      if (sub.startsWith('/seller/inventory/')) return <SellerInventoryPage inventoryId={sub.slice('/seller/inventory/'.length)} />;
      if (sub === '/seller/orders') return <SellerUI page="Đơn hàng" targetId={orderId} onNavigate={handleSellerNavigate} />;
      if (sub === '/seller/complaints') {
        const complaintId = currentParams?.get('id') || undefined;
        return <SellerComplaintsPage key={complaintId} complaintId={complaintId} />;
      }
      if (sub === '/seller/auctions') return <SellerAuctionList />;
      if (sub === '/seller/auctions/create') return <SellerAuctionForm mode="create" />;
      if (sub.startsWith('/seller/auctions/') && sub.endsWith('/edit')) return <SellerAuctionForm mode="edit" />;
      if (sub.startsWith('/seller/auctions/')) return <SellerAuctionDetail />;
      if (sub === '/seller/shipping' || sub === '/seller/fulfillment') return <SellerUI page="Fulfillment & Shipping" targetId={trackingId} onNavigate={handleSellerNavigate} />;
      if (sub === '/seller/reputation') return <SellerUI page="Uy tín" onNavigate={handleSellerNavigate} />;
      if (sub === '/seller/notifications') return <SellerNotificationsPage version={notifications.summary?.version} connected={notifications.connected} connectionError={notifications.error} onChanged={notifications.refresh} />;
      return <SellerHomePage />;
    }

    if (role === 'SUPPORT') {
      if (sub === '/support/complaints') {
        const complaintId = currentParams?.get('id') || undefined;
        return <SupportComplaintsPage key={complaintId} complaintId={complaintId} />;
      }
      if (sub === '/support/users') return <SupportUsersPage />;
      if (sub === '/support/orders') return <SupportOrdersPage />;
      if (sub === '/support/auctions') return <SupportAuctionsPage />;
      if (sub === '/support/shipping') return <SupportShippingPage />;
      if (sub === '/support/reputation') return <SupportReputationPage />;
      if (sub === '/support/event-logs') return <SupportEventLogsPage />;
      if (sub === '/support/system-status') return <SupportSystemStatusPage />;
      if (sub === '/support/notifications') return <SupportNotificationsPage />;
      if (sub === '/support/profile') return <SupportProfilePage />;
      return <SupportHomePage />;
    }

    if (sub === '/cart' || sub === '/buyer/cart') return <BuyerCartRoute />;
    if (sub === '/checkout' || sub === '/buyer/checkout') return <CartCheckoutReview />;
    if (sub === '/buyer/auctions' || sub === '/auctions') return <BuyerAuctionsPage />;
    if (sub === '/buyer/my-auctions' || sub === '/my-auctions') return <BuyerAuctionsPage legacyMine />;
    const auctionRouteMatch = sub.match(/^\/(?:buyer\/)?auctions\/([^/?#]+)$/i);
    if (auctionRouteMatch?.[1]) {
      return <BuyerAuctionDetailPage auctionId={decodeURIComponent(auctionRouteMatch[1])} />;
    }

    const normalizedBuyerSub =
      sub === '/' || sub === '/buyer' || sub === '/buyer/'
        ? '/buyer'
        : sub.startsWith('/buyer/') || sub.startsWith('/product')
          ? sub
          : `/buyer${sub}`;

    return <BuyerRoutePage
      route={normalizedBuyerSub}
      initialProductId={currentParams?.get('id') || undefined}
      initialCategorySlug={currentParams?.get('category') || 'ALL'}
      initialSearch={currentParams?.get('q') || ''}
      checkoutOrderIds={(currentParams?.get('orders') ?? '').split(',').filter(Boolean)}
      checkoutOrderId={currentParams?.get('orderId') ?? undefined}
      checkoutSkuIds={currentParams?.has('skus') ? (currentParams.get('skus') ?? '').split(',').filter(Boolean) : undefined}
      buyerOrdersCartClearFailed={currentParams?.get('cartClearFailed') === '1'}
      buyerOrdersShowComplaints={currentParams?.get('tab') === 'complaints'}
      buyerComplaintId={currentParams?.get(normalizedBuyerSub === '/buyer/complaints' ? 'id' : 'complaint') || undefined}
    />;
  };

  return (
    <PortalChrome role={role} sellerNotificationUnreadCount={notifications.summary?.unreadCount}>
      <Suspense fallback={<p role="status" className="p-8 text-center text-sm text-slate-600">Đang tải trang…</p>}>
        {renderContent()}
      </Suspense>
    </PortalChrome>
  );
}

export function AppRoutes() {
  const auth = useAuth();
  const path = useRoutePath();
  const [logoutError, setLogoutError] = useState('');
  const [switchingRole, setSwitchingRole] = useState(false);
  const [route, query = ''] = path.split('?');
  const params = new URLSearchParams(query);
  const roles = auth.session ? (auth.session.user.availableRoles ?? []).filter(isPortalRole) : [];

  const chooseWorkspace = async (role: PortalRole) => {
    if (switchingRole) return;
    setSwitchingRole(true);
    try {
      await auth.switchRole(role);
      toast.success(`Đã chuyển sang ${roleLabels[role]}.`);
      navigateToPath(`/${role.toLowerCase()}`, { replace: true });
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Không thể chuyển vai trò.');
    } finally {
      setSwitchingRole(false);
    }
  };

  useEffect(() => {
    if (!auth.loading && auth.session && (route === '/' || route === '/login') && roles.length === 1) {
      const targetPortal = `/${roles[0]!.toLowerCase()}`;
      navigateToPath(targetPortal, { replace: true });
    }
  }, [auth.loading, auth.session, route, roles]);

  if (route === '/forgot-password') return <ForgotPasswordPage />;
  if (route === '/reset-password') return <ResetPasswordPage />;
  if (route === '/verify-email') return <VerifyEmailPage key={params.get('token') ?? 'empty'} token={params.get('token') ?? ''} />;
  if (route === '/resend-verification') return <ResendVerificationPage initialUsername={params.get('username') ?? ''} />;
  if ((route === '/cart' || route === '/buyer/cart') && (!auth.session || !roles.includes('BUYER'))) {
    return <CartPortalShell><BuyerCartRoute /></CartPortalShell>;
  }
  if ((route === '/checkout' || route === '/buyer/checkout') && (!auth.session || !roles.includes('BUYER'))) {
    return <CartPortalShell><CartCheckoutReview /></CartPortalShell>;
  }
  if (auth.loading) return <Status title="Đang kiểm tra phiên đăng nhập…" />;
  if (auth.error) return <Status title="Chưa kết nối được máy chủ"><p role="alert">{auth.error}</p><Button onClick={() => void auth.retry()}>Thử lại</Button></Status>;
  if (!auth.session) return route === '/register' ? <RegisterPage /> : <LoginPage />;
  const receiptMatch = route.match(/^\/receipts\/([a-f\d-]{36})$/i);
  if (receiptMatch) {
    const ordersPath = roles.includes('ADMIN') ? '/admin/orders' : roles.includes('SELLER') ? '/seller/orders'
      : roles.includes('SUPPORT') ? '/support/orders' : '/buyer/orders';
    return <OrderReceiptPage key={receiptMatch[1]} receiptId={receiptMatch[1]!} ordersPath={ordersPath} />;
  }

  const segments = (route.slice(1) || '').split('/');
  const rawBase = (segments[0] || '').toUpperCase();
  const BUYER_SHORT_BASES = new Set([
    'PRODUCT',
    'PRODUCTS',
    'CATEGORIES',
    'AUCTIONS',
    'MY-AUCTIONS',
    'ORDERS',
    'REPUTATION',
    'PROFILE',
    'NOTIFICATIONS',
    'CART',
    'CHECKOUT',
  ]);
  const baseRole = BUYER_SHORT_BASES.has(rawBase) ? 'BUYER' : rawBase;

  if (route === '/' || route === '/login') {
    if (roles.length === 1) {
      const defaultRoute = `/${roles[0]!.toLowerCase()}`;
      return <Portal key={roles[0]} role={roles[0]!} currentRoute={defaultRoute} currentParams={params} />;
    }
    return (
      <Status title={roles.length ? 'Chọn không gian làm việc' : 'Tài khoản chưa được cấp vai trò truy cập'}>
        <p>{auth.session.user.name}</p>
        <div data-ui="live-role-options" className="flex flex-wrap gap-[12px] m-[24px_0] [&_a]:[border:1px_solid_var(--color-line)] [&_a]:rounded-[8px] [&_a]:p-[14px] [&_a]:[color:var(--color-brand)]">
          {roles.map(role => (
            <button
              key={role}
              type="button"
              disabled={switchingRole}
              onClick={() => void chooseWorkspace(role)}
              className="rounded-lg border border-emerald-200 bg-white p-3.5 text-sm font-semibold text-emerald-800 hover:bg-emerald-50 disabled:opacity-60"
            >
              {roleLabels[role]}
            </button>
          ))}
        </div>
        {logoutError && <p role="alert">{logoutError}</p>}
        <Button onClick={() => void auth.logout().catch(e => setLogoutError(e instanceof Error ? e.message : 'Không thể đăng xuất.'))}>Đăng xuất</Button>
      </Status>
    );
  }
  if (!isPortalRole(baseRole)) return <Status title="Không tìm thấy trang"><Link to="/">Về trang chủ</Link></Status>;
  if (!roles.includes(baseRole)) return <Status title="Bạn không có quyền truy cập trang này"><Link to="/">Về trang của tôi</Link></Status>;
  if (auth.session.user.activeRole !== baseRole) {
    return (
      <Status title="Vai trò đang hoạt động khác">
        <p>Để tiếp tục, hãy chuyển sang {roleLabels[baseRole]}.</p>
        <Button disabled={switchingRole} onClick={() => void chooseWorkspace(baseRole)}>
          {switchingRole ? 'Đang chuyển...' : `Chuyển sang ${roleLabels[baseRole]}`}
        </Button>
      </Status>
    );
  }
  return <Portal key={baseRole} role={baseRole} currentRoute={route} currentParams={params} />;
}
