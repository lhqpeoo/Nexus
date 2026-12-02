import type { PoolClient } from 'pg';
export interface SellerOrderQuery { page: number; pageSize: number; q: string; status?: string; paymentStatus?: string; from?: string; to?: string }
export interface SellerOrderItem { orderItemId: string; productName: string; skuCode: string; quantity: number; unitPrice: string; lineSubtotal: string }
export interface SellerOrderShipment { shipmentId: string; trackingNumber: string | null; carrierCode: string; status: string; updatedAt: string }
export interface SellerOrderSummary {
  orderId: string; orderCode: string; sourceType: string; createdAt: string; status: string; paymentStatus: string;
  paymentMethod: string | null; subtotal: string; discountAmount: string; taxAmount: string; shippingFee: string; totalAmount: string;
  version: string; recipientName: string; shipment: SellerOrderShipment | null;
}
export interface SellerOrderDetail extends SellerOrderSummary {
  recipientPhone: string; address: Record<string, unknown> | null; items: SellerOrderItem[]; shipments: SellerOrderShipment[];
  history: { oldStatus: string | null; newStatus: string; note: string | null; createdAt: string }[];
  cancelledAt: string | null; cancelReason: string | null;
}
export interface SellerOrderState {
  id: string; orderId: string; status: string; method: string | null; version: string;
  hasPaid: boolean; hasShipment: boolean; hasCommitted: boolean; completeHold: boolean;
}
export interface SellerOrderPage { items: SellerOrderSummary[]; totalItems: number; totalPages: number; page: number; pageSize: number }
export interface SellerOrderStore {
  list(sellerId: string, query: SellerOrderQuery): Promise<SellerOrderPage>;
  detail(sellerId: string, id: string): Promise<SellerOrderDetail | null>;
  state(sellerId: string, id: string, db?: PoolClient): Promise<SellerOrderState | null>;
  transaction<T>(work: (db: PoolClient) => Promise<T>): Promise<T>;
  cancel(db: PoolClient, order: SellerOrderState, sellerId: string, reason: string, traceId: string): Promise<void>;
}
