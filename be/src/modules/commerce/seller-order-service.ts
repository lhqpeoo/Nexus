import { AppError } from '../../shared/errors.js';
import { StockReservationService } from '../fulfillment/stock-reservation-service.js';
import { StockReservationRepository } from '../fulfillment/stock-reservation-repository.js';
import type { SellerOrderQuery, SellerOrderState, SellerOrderStore } from './seller-order-types.js';

export function canCancelSellerOrder(order: SellerOrderState) {
  return !order.hasPaid && !order.hasShipment && !order.hasCommitted &&
    (['PENDING_PAYMENT','PAYMENT_FAILED'].includes(order.status) || (order.status==='PROCESSING' && order.method==='COD'));
}
export class SellerOrderService {
  constructor(private store: SellerOrderStore) {}
  list(sellerId: string, query: SellerOrderQuery) { return this.store.list(sellerId,query); }
  async detail(sellerId: string, id: string, permissions: string[]) {
    const detail = await this.store.detail(sellerId,id);
    if (!detail) throw new AppError(404,'ORDER_NOT_FOUND','Không tìm thấy đơn hàng thuộc quyền quản lý của bạn.');
    const state = await this.store.state(sellerId,id);
    if (!state) throw new AppError(404,'ORDER_NOT_FOUND','Không tìm thấy đơn hàng thuộc quyền quản lý của bạn.');
    return { ...detail,actions: {
      canCancel: permissions.includes('ORDER.CANCEL') && canCancelSellerOrder(state),
      canDispatch: false,
      canViewShipping: permissions.includes('SHIPPING.VIEW_SHIPMENT'),
    } };
  }
  cancel(sellerId: string, id: string, input: { version: string; reason: string }, traceId: string) {
    return this.cancelForOperator(sellerId, id, input, traceId, sellerId);
  }
  cancelForOperator(sellerId: string, id: string, input: { version: string; reason: string }, traceId: string, actorId: string, actorLabel: 'Admin' | 'Support' = 'Admin') {
    return this.store.transaction(async db => {
      const order = await this.store.state(sellerId,id,db);
      if (!order) throw new AppError(404,'ORDER_NOT_FOUND','Không tìm thấy đơn hàng thuộc quyền quản lý của bạn.');
      if (order.status==='CANCELLED') return { orderId: order.orderId,status: 'CANCELLED' };
      if (order.version!==input.version) throw new AppError(409,'ORDER_CHANGED','Đơn hàng đã thay đổi. Vui lòng tải lại trước khi thao tác.');
      if (!canCancelSellerOrder(order)) throw new AppError(409,'ORDER_CANNOT_CANCEL','Chỉ hủy đơn chưa thanh toán, chưa tạo vận đơn và chưa xuất kho.');
      await new StockReservationService(new StockReservationRepository(db)).release({ type: 'ORDER',id: order.id },false,actorId);
      const reason = actorId === sellerId ? input.reason : `${actorLabel}: ${input.reason}`;
      await this.store.cancel(db,order,actorId,reason,traceId);
      return { orderId: order.orderId,status: 'CANCELLED' };
    });
  }
}
