import type { Order } from './checkout-types';
import { vietnamDate } from '../../../utils/date-time';

export type OrderStatusFilter = 'ALL' | 'PACKING' | 'SHIPPING' | 'COMPLETED' | 'CANCELLED' | 'RATING';

export const orderStatusFilters: { value: OrderStatusFilter; label: string; statuses: string[] }[] = [
  { value: 'ALL', label: 'Tất cả', statuses: [] },
  { value: 'PACKING', label: 'Chờ lấy hàng', statuses: ['PENDING_PAYMENT', 'PAID', 'PROCESSING', 'PAYMENT_FAILED', 'PAYMENT_REVIEW'] },
  { value: 'SHIPPING', label: 'Đang vận chuyển', statuses: ['SHIPPING'] },
  { value: 'COMPLETED', label: 'Đã giao hàng', statuses: ['COMPLETED', 'DELIVERED'] },
  { value: 'RATING', label: 'Đánh giá', statuses: ['COMPLETED', 'DELIVERED'] },
  { value: 'CANCELLED', label: 'Đã hủy', statuses: ['CANCELLED'] },
];

export type OrderDateFilter = 'ALL' | '30_DAYS' | '90_DAYS';
export type OrderSort = 'NEWEST' | 'OLDEST';

export function getBuyerOrderStatus(order: Order): string {
  if (order.status === 'SHIPPING' || order.status === 'DELIVERING') {
    if (order.shipmentStatus === 'RETURNED') return 'RETURNED';
    if (order.shipmentStatus === 'FAILED') return 'DELIVERY_FAILED';
    return 'SHIPPING';
  }
  return order.status;
}

export function getOrderStatusPresentation(status: string): { label: string; className: string } {
  switch (status) {
    case 'REFUND_PENDING':
      return { label: 'Đang xử lý hoàn tiền', className: 'bg-violet-50 text-violet-800' };
    case 'REFUNDED':
      return { label: 'Đã hoàn tiền', className: 'bg-emerald-50 text-emerald-800' };
    case 'PENDING_PAYMENT':
    case 'PAID':
    case 'PROCESSING':
      return { label: 'Chờ lấy hàng', className: 'bg-[#fff4df] text-[#a65b00]' };
    case 'SHIPPING':
      return { label: 'Đang vận chuyển', className: 'bg-[#eaf3ff] text-[#2459a6]' };
    case 'RETURNED':
      return { label: 'Đã hoàn hàng', className: 'bg-amber-50 text-amber-800' };
    case 'DELIVERY_FAILED':
      return { label: 'Giao hàng không thành công', className: 'bg-rose-50 text-rose-700' };
    case 'DELIVERED':
    case 'COMPLETED':
      return { label: 'Đã giao hàng', className: 'bg-[#e8f7f0] text-[#16835d]' };
    case 'PAYMENT_FAILED':
      return { label: 'Thanh toán thất bại', className: 'bg-rose-50 text-rose-700' };
    case 'PAYMENT_REVIEW':
      return { label: 'Cần đối soát thanh toán', className: 'bg-amber-50 text-amber-800' };
    case 'CANCELLED':
      return { label: 'Đã hủy', className: 'bg-[#fff0f0] text-[#b4232d]' };
    default:
      return { label: status, className: 'bg-[#f1f3f5] text-[#536178]' };
  }
}

export function filterBuyerOrders(orders: Order[], filter: OrderStatusFilter): Order[] {
  if (filter === 'ALL') return orders;
  const statuses = orderStatusFilters.find(item => item.value === filter)?.statuses ?? [];
  return orders.filter(order => statuses.includes(getBuyerOrderStatus(order)) &&
    (filter !== 'RATING' || Boolean(order.buyerConfirmedAt || order.buyerRatingScore)));
}

export function formatOrderDate(value: string): string {
  return vietnamDate(value, value);
}

export const progressSteps = [
  { title: 'Đã đặt hàng', detail: 'Đơn hàng đã được ghi nhận' },
  { title: 'Đang xử lý', detail: 'Người bán đang chuẩn bị hàng' },
  { title: 'Đang giao', detail: 'Đơn hàng đang trên đường đến bạn' },
  { title: 'Đã giao hàng', detail: 'Giao hàng thành công' },
];

export function getProgressIndex(status: string): number {
  switch (status) {
    case 'PENDING_PAYMENT':
      return 0;
    case 'PAID':
    case 'PROCESSING':
      return 1;
    case 'SHIPPING':
      return 2;
    case 'DELIVERED':
    case 'COMPLETED':
      return 3;
    default:
      return -1;
  }
}

export function orderStatusLabel(status: string): string {
  switch (status) {
    case 'REFUND_PENDING': return 'Đang xử lý hoàn tiền';
    case 'REFUNDED': return 'Đã hoàn tiền';
    case 'PENDING_PAYMENT': return 'Chờ thanh toán';
    case 'PROCESSING': return 'Đang xử lý';
    case 'PAID': return 'Đã thanh toán';
    case 'PAYMENT_FAILED': return 'Thanh toán thất bại';
    case 'PAYMENT_REVIEW': return 'Cần đối soát thanh toán';
    case 'SHIPPING': return 'Đang giao';
    case 'DELIVERED':
    case 'COMPLETED': return 'Đã giao hàng';
    case 'CANCELLED': return 'Đã hủy';
    default: return status;
  }
}

export function dateLabel(value: string | undefined, fallback: string): string {
  if (!value) return fallback;
  return vietnamDate(value, fallback);
}
