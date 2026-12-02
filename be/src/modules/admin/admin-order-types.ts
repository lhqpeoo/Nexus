import type { SellerOrderDetail } from '../commerce/seller-order-types.js';
import type { AdminOrderOverviewItemDto } from './admin-types.js';

export interface AdminOrderQuery {
  search?: string;
  status?: string;
  from?: string;
  to?: string;
  page: number;
  pageSize: number;
}

export interface AdminOrderDetail extends Omit<SellerOrderDetail, 'actions' | 'items'> {
  items: (SellerOrderDetail['items'][number] & { imageUrl: string | null })[];
  buyerName: string;
  buyerEmail: string;
  sellerName: string;
  actions: { canCancel: boolean };
}

export interface AdminOrderList {
  items: AdminOrderOverviewItemDto[];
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
