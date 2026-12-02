export const notificationGroups = ['ORDER', 'AUCTION', 'PRODUCT', 'SHIPPING', 'INVENTORY', 'REPUTATION', 'ACCOUNT'] as const;
export type NotificationGroup = typeof notificationGroups[number];
export const groupLabels: Record<NotificationGroup, string> = {
  ORDER: 'Đơn hàng và thanh toán', AUCTION: 'Đấu giá', PRODUCT: 'Sản phẩm', SHIPPING: 'Vận chuyển',
  INVENTORY: 'Tồn kho', REPUTATION: 'Uy tín và đánh giá', ACCOUNT: 'Tài khoản',
};
export interface SellerNotification {
  notificationId: string; notificationType: string; group: NotificationGroup; channel: 'PUSH' | 'EMAIL';
  title: string; content: string; status: string; mandatory: boolean; createdAt: string;
  sentAt: string | null; readAt: string | null; retryCount: number; relatedUrl: string | null;
  inventoryAdjustment?: { action: 'INBOUND' | 'OUTBOUND' | 'MARK_UNAVAILABLE' | 'RESTORE'; quantity: number; reason: string | null } | null;
}
export interface NotificationSummary { unreadCount: number; totalItems: number; version: string }
export interface NotificationPage extends NotificationSummary {
  items: SellerNotification[]; page: number; pageSize: number; totalPages: number; filteredItems: number;
}
export interface NotificationQuery { page: number; q: string; group: NotificationGroup | 'ALL'; read: 'ALL' | 'READ' | 'UNREAD' }
export interface NotificationPreference { group: NotificationGroup; channel: 'PUSH' | 'EMAIL'; enabled: boolean }
export interface NotificationSettings {
  preferences: NotificationPreference[]; emailAvailable: boolean; pushAvailable: boolean; retryLimit: number; canManage: boolean;
}
export function notificationDate(value: string | null) {
  if (!value) return 'Chưa gửi';
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? 'Không xác định' : date.toLocaleString('vi-VN');
}
export function notificationStatus(status: string, channel: 'PUSH' | 'EMAIL') {
  if (status === 'SENT') return channel === 'PUSH' ? 'Đã lưu trong ứng dụng' : 'Đã gửi';
  return ({ PENDING: 'Chờ gửi', RETRY: 'Đang chờ gửi lại', FAILED: 'Gửi thất bại', CANCELLED: 'Đã hủy gửi' } as Record<string, string>)[status] ?? 'Đang xử lý';
}
export function safeNotificationLink(url: string | null) {
  return url && /^(?:#\/seller\/(?:products|auctions)\/|\/seller\/complaints\?id=)[a-f\d]{8}(?:-[a-f\d]{4}){3}-[a-f\d]{12}$/i.test(url) ? url : null;
}
