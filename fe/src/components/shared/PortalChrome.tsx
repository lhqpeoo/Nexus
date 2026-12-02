import { lazy } from 'react';
import type { ReactNode } from 'react';
import type { PortalRole } from '../../types/auth';

const AdminPortalShell = lazy(() => import('./AdminPortalShell').then(module => ({ default: module.AdminPortalShell })));
const BuyerPortalShell = lazy(() => import('./BuyerPortalShell').then(module => ({ default: module.BuyerPortalShell })));
const SellerPortalShell = lazy(() => import('./SellerPortalShell').then(module => ({ default: module.SellerPortalShell })));
const SupportPortalShell = lazy(() => import('./SupportPortalShell').then(module => ({ default: module.SupportPortalShell })));

export function PortalChrome({ role, children, sellerNotificationUnreadCount }: { role: PortalRole; children: ReactNode; sellerNotificationUnreadCount?: number }) {
  if (role === 'ADMIN') return <AdminPortalShell>{children}</AdminPortalShell>;
  if (role === 'SELLER') return <SellerPortalShell notificationUnreadCount={sellerNotificationUnreadCount}>{children}</SellerPortalShell>;
  if (role === 'SUPPORT') return <SupportPortalShell>{children}</SupportPortalShell>;
  return <BuyerPortalShell role={role}>{children}</BuyerPortalShell>;
}
