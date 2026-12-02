import type { ReactNode } from 'react';
import { WorkspacePortalShell, type WorkspaceNavGroup } from './WorkspacePortalShell';

const navConfig: WorkspaceNavGroup[] = [
  {
    group: 'TỔNG QUAN',
    items: [
      { label: 'Tổng quan', icon: 'grid', href: '/admin' },
    ],
  },
  {
    group: 'NGƯỜI DÙNG',
    items: [
      { label: 'Quản lý người dùng', icon: 'users', href: '/admin/users' },
      { label: 'Vai trò & Quyền', icon: 'shield', href: '/admin/roles' },
    ],
  },
  {
    group: 'DANH MỤC & SẢN PHẨM',
    items: [
      { label: 'Sản phẩm', icon: 'box', href: '/admin/products' },
      { label: 'Danh mục', icon: 'tag', href: '/admin/categories' },
    ],
  },
  {
    group: 'THƯƠNG MẠI & ĐẤU GIÁ',
    items: [
      { label: 'Đơn hàng', icon: 'bag', href: '/admin/orders' },
      { label: 'Đấu giá', icon: 'gavel', href: '/admin/auctions' },
      { label: 'Vận chuyển', icon: 'truck', href: '/admin/shipping' },
    ],
  },
  {
    group: 'TÍN NHIỆM & THÔNG BÁO',
    items: [
      { label: 'Quản lý uy tín', icon: 'star', href: '/admin/reputation' },
      { label: 'Vi phạm người bán', icon: 'shield', href: '/admin/seller-violations' },
      { label: 'Thông báo', icon: 'bell', href: '/admin/notifications' },
    ],
  },
  {
    group: 'GIÁM SÁT',
    items: [
      { label: 'Audit Logs', icon: 'shield', href: '/admin/audit-logs' },
      { label: 'Event Logs', icon: 'list', href: '/admin/event-logs' },
    ],
  },
];

export function AdminPortalShell({ children }: { children: ReactNode }) {
  return <WorkspacePortalShell role="admin" nav={navConfig} roleTitle="Administrator"
    accountFallback="Quản trị viên Nexus" emailFallback="admin@nexus.vn"
    searchPlaceholder="Tìm kiếm nhanh người dùng, đơn hàng, phiên đấu giá...">{children}</WorkspacePortalShell>;
}
