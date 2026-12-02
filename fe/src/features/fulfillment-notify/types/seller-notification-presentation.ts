import type { IconName } from '../../../types/presentation';
import { groupLabels, type NotificationGroup, type SellerNotification } from './seller-notification-types';

const tones = {
  blue: { icon: 'bg-blue-50 text-blue-700 ring-blue-100', badge: 'bg-blue-50 text-blue-700 ring-blue-200/70', accent: 'border-l-blue-500' },
  green: { icon: 'bg-emerald-50 text-emerald-700 ring-emerald-100', badge: 'bg-emerald-50 text-emerald-700 ring-emerald-200/70', accent: 'border-l-emerald-500' },
  violet: { icon: 'bg-violet-50 text-violet-700 ring-violet-100', badge: 'bg-violet-50 text-violet-700 ring-violet-200/70', accent: 'border-l-violet-500' },
  amber: { icon: 'bg-amber-50 text-amber-800 ring-amber-100', badge: 'bg-amber-50 text-amber-800 ring-amber-200/70', accent: 'border-l-amber-500' },
  rose: { icon: 'bg-rose-50 text-rose-700 ring-rose-100', badge: 'bg-rose-50 text-rose-700 ring-rose-200/70', accent: 'border-l-rose-500' },
  slate: { icon: 'bg-slate-100 text-slate-600 ring-slate-200', badge: 'bg-slate-100 text-slate-600 ring-slate-200', accent: 'border-l-slate-400' },
  cyan: { icon: 'bg-cyan-50 text-cyan-700 ring-cyan-100', badge: 'bg-cyan-50 text-cyan-700 ring-cyan-200/70', accent: 'border-l-cyan-500' },
};
interface EventPresentation { label: string; icon: IconName; tone: keyof typeof tones }
const events: Record<string, EventPresentation> = {
  BidPlaced: { label: 'Trả giá mới', icon: 'gavel', tone: 'blue' },
  AuctionStarted: { label: 'Bắt đầu phiên', icon: 'arrow', tone: 'green' },
  AuctionCreated: { label: 'Tạo phiên', icon: 'plus', tone: 'cyan' },
  AuctionScheduled: { label: 'Lên lịch phiên', icon: 'clock', tone: 'violet' },
  AuctionEnded: { label: 'Kết thúc phiên', icon: 'clock', tone: 'slate' },
  AuctionWon: { label: 'Có người thắng', icon: 'star', tone: 'violet' },
  AuctionSettled: { label: 'Đã quyết toán', icon: 'check', tone: 'green' },
  AuctionCancelled: { label: 'Hủy phiên', icon: 'x', tone: 'rose' },
  AuctionFailed: { label: 'Không có người thắng', icon: 'alert', tone: 'amber' },
  AuctionPaymentTimeout: { label: 'Quá hạn thanh toán', icon: 'alert', tone: 'rose' },
  OrderCreated: { label: 'Đơn hàng mới', icon: 'bag', tone: 'blue' },
  OrderComplaintForwarded: { label: 'Khiếu nại', icon: 'alert', tone: 'amber' },
  OrderPaid: { label: 'Thanh toán thành công', icon: 'check', tone: 'green' },
  OrderPaymentFailed: { label: 'Thanh toán thất bại', icon: 'alert', tone: 'rose' },
  OrderCancelled: { label: 'Hủy đơn', icon: 'x', tone: 'rose' },
  OrderCompleted: { label: 'Hoàn tất đơn', icon: 'check', tone: 'green' },
  OrderRefundRequested: { label: 'Yêu cầu hoàn tiền', icon: 'refund', tone: 'amber' },
  OrderRefundCompleted: { label: 'Đã hoàn tiền', icon: 'refund', tone: 'violet' },
  ProductCreated: { label: 'Sản phẩm mới', icon: 'box', tone: 'cyan' },
  ProductUpdated: { label: 'Cập nhật sản phẩm', icon: 'tag', tone: 'blue' },
  ProductDeleted: { label: 'Xóa sản phẩm', icon: 'x', tone: 'rose' },
  ProductStatusChanged: { label: 'Trạng thái sản phẩm', icon: 'tag', tone: 'amber' },
  ShipmentCreated: { label: 'Vận đơn mới', icon: 'truck', tone: 'blue' },
  ShipmentPickedUp: { label: 'Đã lấy hàng', icon: 'box', tone: 'cyan' },
  ShipmentInTransit: { label: 'Đang vận chuyển', icon: 'truck', tone: 'violet' },
  ShipmentDelivered: { label: 'Giao thành công', icon: 'check', tone: 'green' },
  ShipmentFailed: { label: 'Giao thất bại', icon: 'alert', tone: 'rose' },
  ShipmentReturned: { label: 'Hoàn hàng', icon: 'refund', tone: 'amber' },
  InventoryAdjusted: { label: 'Điều chỉnh kho', icon: 'warehouse', tone: 'violet' },
  InventoryReserved: { label: 'Giữ hàng', icon: 'lock', tone: 'amber' },
  InventoryReleased: { label: 'Nhả hàng giữ chỗ', icon: 'refund', tone: 'cyan' },
  InventoryCommitted: { label: 'Xuất hàng', icon: 'box', tone: 'green' },
  InventoryReservationExpired: { label: 'Hết hạn giữ hàng', icon: 'clock', tone: 'amber' },
  UserRated: { label: 'Đánh giá mới', icon: 'star', tone: 'amber' },
  ReputationScoreUpdated: { label: 'Cập nhật uy tín', icon: 'activity', tone: 'blue' },
  ReputationPenaltyApplied: { label: 'Phạt uy tín', icon: 'alert', tone: 'rose' },
  TrustLevelChanged: { label: 'Thay đổi cấp uy tín', icon: 'shield', tone: 'violet' },
  UserPasswordChanged: { label: 'Đổi mật khẩu', icon: 'lock', tone: 'blue' },
  UserPasswordReset: { label: 'Đặt lại mật khẩu', icon: 'lock', tone: 'amber' },
  UserRoleAssigned: { label: 'Thay đổi vai trò', icon: 'users', tone: 'violet' },
};
const groups: Record<NotificationGroup, Pick<EventPresentation, 'icon' | 'tone'>> = {
  AUCTION: { icon: 'gavel', tone: 'violet' }, ORDER: { icon: 'bag', tone: 'blue' }, PRODUCT: { icon: 'box', tone: 'cyan' },
  SHIPPING: { icon: 'truck', tone: 'blue' }, INVENTORY: { icon: 'warehouse', tone: 'violet' },
  REPUTATION: { icon: 'star', tone: 'amber' }, ACCOUNT: { icon: 'shield', tone: 'slate' },
};

export function getNotificationEventLabel(eventType: string): string | undefined {
  return Object.prototype.hasOwnProperty.call(events, eventType) ? events[eventType]?.label : undefined;
}
export function notificationPresentation(item: Pick<SellerNotification, 'notificationType' | 'group'>) {
  const event = Object.prototype.hasOwnProperty.call(events, item.notificationType) ? events[item.notificationType]! : { label: groupLabels[item.group], ...groups[item.group] };
  return { label: event.label, iconName: event.icon, ...tones[event.tone] };
}
