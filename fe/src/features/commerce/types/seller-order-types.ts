export interface SellerOrderShipment { shipmentId: string; trackingNumber: string | null; carrierCode: string; status: string; updatedAt: string }
export interface SellerOrderSummary {
  orderId: string; orderCode: string; sourceType: string; status: string; paymentStatus: string; paymentMethod: string | null;
  createdAt: string; subtotal: string; discountAmount: string; taxAmount: string; shippingFee: string; totalAmount: string;
  recipientName: string; version: string; shipment: SellerOrderShipment | null;
}
export interface SellerOrderDetail extends SellerOrderSummary {
  recipientPhone: string; address: Record<string, unknown> | null; cancelledAt: string | null; cancelReason: string | null;
  items: { orderItemId: string; productName: string; skuCode: string; quantity: number; unitPrice: string; lineSubtotal: string }[];
  history: { oldStatus: string | null; newStatus: string; note: string | null; createdAt: string }[];
  shipments: SellerOrderShipment[]; actions: { canCancel: boolean; canDispatch: boolean; canViewShipping: boolean };
}
export interface SellerOrderPage { items: SellerOrderSummary[]; totalItems: number; page: number; pageSize: number; totalPages: number }
export interface SellerOrderFilters { q: string; status: string; paymentStatus: string; from: string; to: string }
export const orderLabels: Record<string,string> = {
  DELIVERED:'Đã giao hàng',
  REFUND_PENDING:'Đang xử lý hoàn tiền',
  PENDING_PAYMENT:'Chờ thanh toán',PAID:'Đã thanh toán',PROCESSING:'Đang xử lý',SHIPPING:'Đã xuất kho',DELIVERING:'Đang giao hàng',
  COMPLETED:'Hoàn thành',CANCELLED:'Đã hủy',PAYMENT_FAILED:'Thanh toán thất bại',PAYMENT_REVIEW:'Cần đối soát thanh toán',REFUNDED:'Đã hoàn tiền',
};
export const paymentLabels: Record<string,string> = {PENDING:'Chờ thanh toán',SUCCEEDED:'Thành công',FAILED:'Thất bại',CANCELLED:'Đã hủy',EXPIRED:'Hết hạn',REFUNDED:'Đã hoàn tiền',UNKNOWN:'Chưa có thông tin'};
export const shipmentLabels: Record<string,string> = {READY_FOR_PICKUP:'Chờ lấy',PICKING:'Đang vận chuyển',PICKED_UP:'Đang vận chuyển',IN_TRANSIT:'Đang vận chuyển',DELIVERED:'Giao thành công',FAILED:'Chờ xác nhận giao lại',RETURNED:'Hoàn hàng',CANCELLED:'Khác (Đã hủy)'};
export const orderDate = (value: string) => Number.isFinite(Date.parse(value)) ? new Date(value).toLocaleString('vi-VN') : '—';
