import { lazy, useEffect } from 'react';
import { navigateToPath } from '../../components/ui/RouterShim';
import { buyerComplaintsPath } from '../../features/reputation/services/complaint-notification-path';

const AuctionWinnerCheckout = lazy(() => import('../../features/checkout/components/AuctionWinnerCheckout').then(module => ({ default: module.AuctionWinnerCheckout })));
const BuyerCartPage = lazy(() => import('../../features/checkout/components/BuyerCartPage').then(module => ({ default: module.BuyerCartPage })));
const CheckoutPage = lazy(() => import('../../features/checkout/components/CheckoutPage').then(module => ({ default: module.CheckoutPage })));
const CheckoutResultPage = lazy(() => import('../../features/checkout/components/CheckoutResultPage').then(module => ({ default: module.CheckoutResultPage })));
const VietQrPaymentPage = lazy(() => import('../../features/checkout/components/VietQrPaymentPage').then(module => ({ default: module.VietQrPaymentPage })));
const BuyerOrdersPage = lazy(() => import('../../features/checkout/components/BuyerOrdersPage').then(module => ({ default: module.BuyerOrdersPage })));
const BuyerProfilePage = lazy(() => import('../../features/iam/components/BuyerProfilePage').then(module => ({ default: module.BuyerProfilePage })));
const BuyerCatalogPage = lazy(() => import('./BuyerCatalogPage').then(module => ({ default: module.BuyerCatalogPage })));
const BuyerNotificationsPage = lazy(() => import('./BuyerNotificationsPage').then(module => ({ default: module.BuyerNotificationsPage })));
const BuyerReputationPage = lazy(() => import('./BuyerReputationPage').then(module => ({ default: module.BuyerReputationPage })));

export interface BuyerRoutePageProps {
  route: string;
  initialProductId?: string;
  initialCategorySlug?: string;
  initialSearch?: string;
  checkoutOrderIds?: string[];
  checkoutOrderId?: string;
  checkoutSkuIds?: string[];
  buyerOrdersCartClearFailed?: boolean;
  buyerOrdersShowComplaints?: boolean;
  buyerComplaintId?: string;
}

export function BuyerRoutePage({
  route,
  initialProductId,
  initialCategorySlug = 'ALL',
  initialSearch = '',
  checkoutOrderIds = [],
  checkoutOrderId,
  checkoutSkuIds,
  buyerOrdersCartClearFailed = false,
  buyerOrdersShowComplaints = false,
  buyerComplaintId,
}: BuyerRoutePageProps) {
  const normalizedRoute = route.toLowerCase();
  const legacyComplaintsRoute = normalizedRoute === '/buyer/complaints';
  const legacyCategoriesRoute = normalizedRoute === '/buyer/categories';

  useEffect(() => {
    if (legacyComplaintsRoute) navigateToPath(buyerComplaintsPath(buyerComplaintId), { replace: true });
  }, [legacyComplaintsRoute, buyerComplaintId]);

  useEffect(() => {
    if (!legacyCategoriesRoute) return;
    const params = new URLSearchParams();
    if (initialCategorySlug !== 'ALL') params.set('category', initialCategorySlug);
    if (initialSearch) params.set('q', initialSearch);
    const query = params.toString();
    navigateToPath(query ? `/buyer/products?${query}` : '/buyer/products', { replace: true });
  }, [legacyCategoriesRoute, initialCategorySlug, initialSearch]);

  const auctionCheckout = route.match(/^\/buyer\/auction-checkout\/([a-f\d-]{36})$/i);
  if (auctionCheckout) return <AuctionWinnerCheckout auctionId={auctionCheckout[1]} />;
  if (normalizedRoute === '/buyer/cart') return <BuyerCartPage />;
  if (normalizedRoute === '/buyer/checkout') return <CheckoutPage />;
  if (normalizedRoute === '/buyer/checkout/payment') {
    return checkoutOrderId
      ? <VietQrPaymentPage orderIds={[checkoutOrderId]} />
      : <VietQrPaymentPage orderIds={checkoutOrderIds} skuIds={checkoutSkuIds} />;
  }
  if (normalizedRoute === '/buyer/checkout/result') return <CheckoutResultPage />;
  if (normalizedRoute === '/buyer/orders' || legacyComplaintsRoute) return <BuyerOrdersPage
    cartClearFailed={buyerOrdersCartClearFailed}
    showComplaints={buyerOrdersShowComplaints || legacyComplaintsRoute || Boolean(buyerComplaintId)}
    linkedComplaintId={buyerComplaintId} />;

  const productRouteMatch = route.match(/^\/(?:buyer\/)?products?\/([^/?#]+)$/i);
  if (productRouteMatch?.[1]) {
    return (
      <BuyerCatalogPage mode="products" initialProductId={decodeURIComponent(productRouteMatch[1])} />
    );
  }

  if (normalizedRoute === '/buyer/profile') return <BuyerProfilePage />;
  if (normalizedRoute === '/buyer/reputation') return <BuyerReputationPage />;
  if (normalizedRoute === '/buyer/notifications') return <BuyerNotificationsPage />;

  const mode = normalizedRoute === '/buyer/products' || legacyCategoriesRoute ? 'products' : 'home';

  return (
    <BuyerCatalogPage
      mode={mode}
      initialProductId={initialProductId}
      initialCategorySlug={initialCategorySlug}
      initialSearch={initialSearch}
    />
  );
}
