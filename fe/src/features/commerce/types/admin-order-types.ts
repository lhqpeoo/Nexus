export interface AdminOrderQuery {
  search: string;
  status: string;
  from: string;
  to: string;
  page: number;
  pageSize: number;
}

export interface AdminOrderSummary {
  orderId: string;
  orderCode: string;
  buyerName: string;
  buyerEmail: string;
  sellerName: string;
  sourceType: string;
  totalAmount: string;
  shippingFee: string;
  status: string;
  displayStatus?: string;
  shipmentStatus?: string | null;
  paymentMethod: string | null;
  paymentStatus: string;
  createdAt: string;
}

export interface AdminOrderPage {
  items: AdminOrderSummary[];
  summary: {
    totalOrders: number;
    pendingCount: number;
    shippingCount: number;
    completedCount: number;
    cancelledCount: number;
    refundedCount: number;
    returnedCount: number;
    deliveryFailedCount: number;
    refundPendingCount: number;
    gmvTotal: string;
  };
  totalItems: number;
  page: number;
  pageSize: number;
}

export interface AdminOrderDetail extends AdminOrderSummary {
  subtotal: string;
  discountAmount: string;
  taxAmount: string;
  version: string;
  recipientName: string;
  recipientPhone: string;
  address: Record<string, unknown> | null;
  cancelReason: string | null;
  items: { orderItemId: string; productName: string; skuCode: string; quantity: number; unitPrice: string; lineSubtotal: string; imageUrl?: string | null }[];
  history: { oldStatus: string | null; newStatus: string; note: string | null; createdAt: string }[];
  shipments: { shipmentId: string; trackingNumber: string | null; carrierCode: string; status: string; updatedAt: string }[];
  shipment: AdminOrderDetail['shipments'][number] | null;
  actions: { canCancel: boolean };
}

export const adminOrderStatuses = [
  ['ALL', 'Tất cả', 'totalOrders'],
  ['PACKING', 'Cần xử lý', 'pendingCount'],
  ['SHIPPING', 'Đang vận chuyển', 'shippingCount'],
  ['DELIVERY_FAILED', 'Giao thất bại', 'deliveryFailedCount'],
  ['RETURNED', 'Đã hoàn hàng', 'returnedCount'],
  ['COMPLETED', 'Hoàn thành', 'completedCount'],
  ['CANCELLED', 'Đã hủy', 'cancelledCount'],
] as const;

export const adminOrderLabels: Record<string, string> = {
  REFUND_PENDING: 'Đang xử lý hoàn tiền',
  PENDING_PAYMENT: 'Chờ thanh toán', PAID: 'Đã thanh toán', PROCESSING: 'Đang xử lý',
  CONFIRMED: 'Đã xác nhận', SHIPPING: 'Đang vận chuyển', DELIVERING: 'Đang vận chuyển',
  DELIVERED: 'Đã giao', COMPLETED: 'Hoàn thành', CANCELLED: 'Đã hủy', REFUNDED: 'Đã hoàn tiền',
  PAYMENT_FAILED: 'Thanh toán thất bại', PAYMENT_REVIEW: 'Cần đối soát thanh toán',
  DELIVERY_FAILED: 'Giao hàng không thành công', RETURNED: 'Đã hoàn hàng',
  PENDING: 'Chờ thanh toán', SUCCEEDED: 'Đã thanh toán', FAILED: 'Thất bại', EXPIRED: 'Hết hạn',
  UNKNOWN: 'Chưa xác định', READY_FOR_PICKUP: 'Chờ lấy hàng', PICKED_UP: 'Đã lấy hàng', IN_TRANSIT: 'Đang giao',
};

export function normalizeAdminStatus(status: string): string {
  return ({ SUCCESS: 'SUCCEEDED', REFUND_REQUESTED: 'REFUND_PENDING' } as Record<string, string>)[status] ?? status;
}

export function adminOrderStatus(order: Pick<AdminOrderSummary, 'status'> & Partial<Pick<AdminOrderDetail, 'shipment' | 'shipmentStatus' | 'displayStatus'>>): string {
  const status = normalizeAdminStatus(order.displayStatus ?? order.status);
  if (['SHIPPING', 'DELIVERING'].includes(status)) {
    const shipmentStatus = order.shipment?.status ?? order.shipmentStatus;
    if (shipmentStatus === 'RETURNED') return 'RETURNED';
    if (shipmentStatus === 'FAILED') return 'DELIVERY_FAILED';
    return 'SHIPPING';
  }
  return status === 'DELIVERED' ? 'COMPLETED' : status;
}

export function adminPaymentLabel(order: Pick<AdminOrderSummary, 'paymentStatus' | 'paymentMethod' | 'status'>): string {
  const status = normalizeAdminStatus(order.paymentStatus);
  if (order.paymentMethod === 'COD' && status === 'PENDING') {
    return ['DELIVERED', 'COMPLETED'].includes(order.status) ? 'Chưa xác nhận thu tiền COD' : 'Chờ thu tiền khi giao';
  }
  return adminOrderLabels[status] ?? 'Chưa xác định';
}

export function adminPaymentMethodLabel(method: string | null): string {
  return ({ COD: 'COD', VIETQR: 'VietQR', VNPAY: 'VNPay', STRIPE_CARD: 'Thẻ ngân hàng', MOMO: 'MoMo' } as Record<string, string>)[method ?? ''] ?? method ?? 'Chưa xác định';
}

const historyNotes: Record<string, string> = {
  'Buyer created checkout order': 'Người mua đã tạo đơn hàng.',
  'COD order confirmed; payment collected on delivery': 'Đã xác nhận đơn COD. Tiền được thu khi giao hàng.',
  'Payment succeeded': 'Thanh toán thành công.',
  'Payment failed': 'Thanh toán thất bại.',
  'Order delivered': 'Đơn hàng đã được giao.',
  'Order created from a valid auction settlement': 'Đơn hàng được tạo từ kết quả đấu giá hợp lệ.',
  'Payment received after inventory hold expired; manual reconciliation required': 'Đã nhận thanh toán sau khi hết thời hạn giữ hàng; cần đối soát thủ công.',
  'Payment provider callback': 'Đã nhận kết quả từ cổng thanh toán.',
};

export function adminOrderHistoryNote(note: string): string {
  if (note.startsWith('Payment provider callback: ')) return `Kết quả từ cổng thanh toán: ${note.slice('Payment provider callback: '.length)}`;
  return historyNotes[note] ?? note;
}
