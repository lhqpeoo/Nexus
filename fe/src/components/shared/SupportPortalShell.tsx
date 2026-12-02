import type { ReactNode } from 'react';
import { WorkspacePortalShell, type WorkspaceNavGroup } from './WorkspacePortalShell';
import { useAuth } from '../../context/AuthContext';
import { navigateToPath } from '../ui/RouterShim';
import { useNotifications } from '../../features/notifications/context/NotificationContext';
import { clearSession } from '../../api/client';

const SUPPORT_NAV_CONFIG: WorkspaceNavGroup[] = [
  {
    group: 'TỔNG QUAN',
    items: [{ label: 'Tổng quan', icon: 'grid', href: '/support' }],
  },
  {
    group: 'XỬ LÝ YÊU CẦU',
    items: [{ label: 'Khiếu nại', icon: 'alert', href: '/support/complaints' }],
  },
  {
    group: 'TRA CỨU',
    items: [
      { label: 'Người dùng', icon: 'users', href: '/support/users' },
      { label: 'Đơn hàng', icon: 'bag', href: '/support/orders' },
      { label: 'Đấu giá', icon: 'gavel', href: '/support/auctions' },
      { label: 'Vận chuyển', icon: 'truck', href: '/support/shipping' },
      { label: 'Uy tín', icon: 'star', href: '/support/reputation' },
    ],
  },
  {
    group: 'GIÁM SÁT',
    items: [
      { label: 'Event Logs', icon: 'list', href: '/support/event-logs' },
      { label: 'Trạng thái hệ thống', icon: 'activity', href: '/support/system-status' },
    ],
  },
  {
    group: 'TÀI KHOẢN',
    items: [
      { label: 'Thông báo', icon: 'bell', href: '/support/notifications' },
      { label: 'Hồ sơ & Bảo mật', icon: 'user', href: '/support/profile' },
    ],
  },
];

export function SupportPortalShell({ children }: { children: ReactNode }) {
  const { session, logout } = useAuth();
  const { unreadCount } = useNotifications();
  const nav = SUPPORT_NAV_CONFIG.map(group => ({
    ...group,
    items: group.items.map(item => item.href === '/support/notifications' && unreadCount ? { ...item, badge: unreadCount } : item),
  }));
  const title = session?.user?.roles?.includes('ADMIN') ? 'Administrator' : 'Nhân viên hỗ trợ';

  const handleLogout = async () => {
    try {
      await logout();
    } catch (err) {
      console.warn('Logout error:', err);
    } finally {
      clearSession();
      try {
        sessionStorage.clear();
        localStorage.clear();
      } catch {
        // ignore
      }
      sessionStorage.setItem('nexus:logged_out', '1');
      navigateToPath('/login', { replace: true });
    }
  };

  return <WorkspacePortalShell role="support" nav={nav} roleTitle={title}
    accountFallback="Nhân viên hỗ trợ" emailFallback="support@nexus.vn"
    searchPlaceholder="Tìm sản phẩm, đơn hàng, đấu giá..." profileHref="/support/profile" onLogout={handleLogout}>
    {children}
  </WorkspacePortalShell>;
}
