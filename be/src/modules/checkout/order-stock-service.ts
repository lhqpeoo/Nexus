import { AppError } from '../../shared/errors.js';
import { createHash } from 'node:crypto';
import { StockReservationService } from '../fulfillment/stock-reservation-service.js';
import { StockReservationRepository } from '../fulfillment/stock-reservation-repository.js';
import { OrderStockRepository } from './order-stock-repository.js';
export class OrderStockService {
  constructor(private repo: Pick<OrderStockRepository, keyof OrderStockRepository>) {}
  queue(sellerId: string, page: number) { return this.repo.queue(sellerId, page); }
  dispatch(sellerId: string, id: string, input: { version: string; note: string }, key: string) {
    return this.repo.transaction(async db => {
      const operation = `STOCK.DISPATCH:${sellerId}`;
      const hash = createHash('sha256').update(JSON.stringify({ id, ...input })).digest('hex');
      const previous = await this.repo.prior(db, operation, key);
      if (previous) {
        if (previous.hash !== hash) throw new AppError(409, 'IDEMPOTENCY_CONFLICT', 'Mã yêu cầu đã dùng cho nội dung khác.');
        return JSON.parse(previous.body) as { orderId: string; status: string };
      }
      const order = await this.repo.order(db, id, sellerId, 'SELLER');
      if (!order) throw new AppError(404, 'ORDER_NOT_FOUND', 'Không tìm thấy đơn hàng của bạn.');
      if (order.version !== input.version) throw new AppError(409, 'ORDER_CHANGED', 'Đơn hàng đã thay đổi. Vui lòng tải lại danh sách.');
      if (!(order.status === 'PAID' || (order.status === 'PROCESSING' && order.method === 'COD') || order.legacyReady)) throw new AppError(409, 'ORDER_NOT_READY', 'Đơn hàng chưa đủ điều kiện xuất kho.');
      if (!await this.repo.completeHold(db, order.id)) throw new AppError(409, 'STOCK_INCOMPLETE', 'Giữ hàng không khớp đầy đủ sản phẩm trong đơn. Cần kiểm tra lại trước khi xuất.');
      await new StockReservationService(new StockReservationRepository(db)).commit({ type: 'ORDER', id: order.id }, sellerId, input.note);
      await this.repo.transition(db, order, 'SHIPPING', input.note, sellerId);
      const result = { orderId: order.orderId, status: 'SHIPPING' };
      await this.repo.save(db, operation, key, hash, result);
      return result;
    });
  }
  cancel(buyerId: string, id: string, reason: string) {
    return this.repo.transaction(async db => {
      const order = await this.repo.order(db, id, buyerId, 'BUYER');
      if (!order) throw new AppError(404, 'ORDER_NOT_FOUND', 'Không tìm thấy đơn hàng của bạn.');
      if (order.status === 'CANCELLED') return { orderId: order.orderId, status: 'CANCELLED' };
      if (!(order.status === 'PENDING_PAYMENT' || order.status === 'PAYMENT_FAILED' || (order.status === 'PROCESSING' && order.method === 'COD')))
        throw new AppError(409, 'ORDER_CANNOT_CANCEL', 'Chỉ có thể hủy trực tiếp đơn chưa thanh toán và chưa xuất hàng.');
      await new StockReservationService(new StockReservationRepository(db)).release({ type: 'ORDER', id: order.id }, false, buyerId);
      await this.repo.closePendingPayments(db, order.id, 'CANCELLED');
      await this.repo.transition(db, order, 'CANCELLED', reason, buyerId);
      return { orderId: order.orderId, status: 'CANCELLED' };
    });
  }
  async expire(limit = 30) {
    return this.repo.transaction(async db => {
      const orders = await this.repo.expireCandidates(db, limit);
      for (const order of orders) {
        await new StockReservationService(new StockReservationRepository(db)).release({ type: 'ORDER', id: order.id }, true);
        await this.repo.closePendingPayments(db, order.id, 'EXPIRED');
        await this.repo.transition(db, order, 'CANCELLED', 'Hết thời hạn thanh toán/giữ hàng');
      }
      return orders.length;
    });
  }
}
