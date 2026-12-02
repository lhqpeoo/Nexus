import { AppError } from '../../shared/errors.js';
import type { SellerOrderService } from '../commerce/seller-order-service.js';
import type { AdminOrderRepository } from './admin-order-repository.js';
import type { AdminOrderDetail, AdminOrderQuery } from './admin-order-types.js';

export class AdminOrderService {
  constructor(private readonly repository: AdminOrderRepository, private readonly sellerOrders: SellerOrderService) {}
  list(query: AdminOrderQuery) { return this.repository.list(query); }

  private async owner(orderId: string) {
    const owner = await this.repository.owner(orderId);
    if (!owner) throw new AppError(404, 'ORDER_NOT_FOUND', 'Không tìm thấy đơn hàng.');
    return owner;
  }

  async detail(orderId: string, canCancel: boolean): Promise<AdminOrderDetail> {
    const owner = await this.owner(orderId);
    const order = await this.sellerOrders.detail(owner.sellerId, orderId, canCancel ? ['ORDER.CANCEL'] : []);
    const images = await this.repository.itemImages(orderId);
    return { ...order, items: order.items.map(item => ({ ...item, imageUrl: images.get(item.orderItemId) ?? null })),
      buyerName: owner.buyerName, buyerEmail: owner.buyerEmail,
      sellerName: owner.sellerName, actions: { canCancel: order.actions.canCancel } };
  }

  async cancel(actorId: string, orderId: string, input: { reason: string; version: string }, traceId: string, actorLabel: 'Admin' | 'Support' = 'Admin') {
    const owner = await this.owner(orderId);
    return this.sellerOrders.cancelForOperator(owner.sellerId, orderId, input, traceId, actorId, actorLabel);
  }
}
