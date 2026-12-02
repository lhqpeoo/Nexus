import type { ReactNode } from 'react';
import { WorkspacePortalShell, type WorkspaceNavGroup } from './WorkspacePortalShell';
import { HeaderChatButton } from '../../features/chat/components/HeaderChatButton';

const sellerNavConfig: WorkspaceNavGroup[] = [
  {
    group: 'TỔNG QUAN',
    items: [
      { label: 'Bảng điều khiển', icon: 'grid', href: '/seller', aliases: ['/seller/dashboard'] },
    ],
  },
  {
    group: 'VẬN HÀNH BÁN HÀNG',
    items: [
      { label: 'Sản phẩm', icon: 'box', href: '/seller/products' },
      { label: 'Quản lý kho', icon: 'warehouse', href: '/seller/inventory', aliases: ['/seller/sku'] },
      { label: 'Đơn hàng', icon: 'bag', href: '/seller/orders' },
      { label: 'Khiếu nại', icon: 'alert', href: '/seller/complaints' },
      { label: 'Đấu giá', icon: 'gavel', href: '/seller/auctions' },
      { label: 'Vận chuyển', icon: 'truck', href: '/seller/shipping', aliases: ['/seller/fulfillment'] },
    ],
  },
  {
    group: 'TÀI KHOẢN & UY TÍN',
    items: [
      { label: 'Hồ sơ uy tín', icon: 'star', href: '/seller/reputation' },
      { label: 'Thông báo', icon: 'bell', href: '/seller/notifications' },
    ],
  },
];

export function SellerPortalShell({ children, notificationUnreadCount }: { children: ReactNode; notificationUnreadCount?: number }) {
  const nav = sellerNavConfig.map(group => ({
    ...group,
    items: group.items.map(item => item.href === '/seller/notifications' && notificationUnreadCount ? { ...item, badge: notificationUnreadCount } : item),
  }));
  return <WorkspacePortalShell role="seller" nav={nav} roleTitle="Người bán"
    accountFallback="Người bán Nexus" emailFallback="seller@nexus.vn"
    searchPlaceholder="Tìm mã đơn, SKU, sản phẩm..." headerActions={<HeaderChatButton variant="seller" />}>
    {children}
  </WorkspacePortalShell>;
}
