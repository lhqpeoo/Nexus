import { AppError } from '../../shared/errors.js';
import { ShipmentOrderRepository } from './shipment-order-repository.js';
import type { StockReservationService } from '../fulfillment/stock-reservation-service.js';
export class ShipmentOrderService {
  constructor(private repo: Pick<ShipmentOrderRepository, keyof ShipmentOrderRepository>,
    private stock?: Pick<StockReservationService, 'commit'>) {}
  async apply(orderId: string, sellerId: string, shipmentStatus: string, note?: string) {
    let order = await this.repo.lock(orderId, sellerId);
    if (!order) throw new AppError(404, 'ORDER_NOT_FOUND', 'Không tìm thấy đơn hàng của bạn.');
    // Cancelling a label never reverses an inventory dispatch or revives a cancelled order.
    if (shipmentStatus === 'CANCELLED') {
      await this.repo.record(orderId,sellerId,order.status,order.status,'Đã hủy vận đơn trước khi bàn giao; tồn kho không thay đổi.');
      return;
    }
    if (shipmentStatus === 'PICKING') return;
    if (['PICKED_UP', 'IN_TRANSIT', 'DELIVERED'].includes(shipmentStatus) && !order.dispatched) {
      if (!['PAID','PROCESSING','CONFIRMED','PENDING_PAYMENT','DELIVERING'].includes(order.status)
        || !await this.repo.readyForPickup(orderId))
        throw new AppError(409,'STOCK_HANDOFF_NOT_READY','Đơn chưa có thanh toán hoặc giữ hàng hợp lệ để bàn giao. Hãy làm mới dữ liệu và kiểm tra tồn kho.');
      if (!this.stock) throw new Error('Stock service is required for shipment pickup');
      await this.stock.commit({type:'ORDER',id:orderId},sellerId,'Tự động trừ tồn khi xác nhận vận chuyển đã lấy hàng');
      await this.repo.record(orderId,sellerId,order.status,'SHIPPING','Đơn vị vận chuyển đã lấy hàng; hệ thống tự động trừ tồn kho.');
      order = { status: 'SHIPPING', dispatched: true };
    }
    if (!['SHIPPING','DELIVERING'].includes(order.status) || !order.dispatched) {
      if (['IN_TRANSIT', 'PICKED_UP', 'FAILED', 'RETURNED'].includes(shipmentStatus) ||
        (shipmentStatus === 'DELIVERED' && order.status === 'COMPLETED' && order.dispatched)) {
        await this.repo.record(orderId,sellerId,order.status,order.status,`Vận đơn ${shipmentStatus}: ${note ?? ''}`);
        return;
      }
      throw new AppError(409, 'STOCK_NOT_DISPATCHED', 'Vận đơn chưa có xác nhận lấy hàng và trừ kho hợp lệ. Đơn cũ thiếu lịch sử kho cần đối soát.');
    }
    if (shipmentStatus === 'DELIVERED') {
      await this.repo.record(orderId,sellerId,order.status,'COMPLETED','Vận đơn được xác nhận đã giao thành công.');
    } else if (shipmentStatus === 'FAILED' || shipmentStatus === 'RETURNED') {
      await this.repo.record(orderId,sellerId,order.status,order.status,`Vận đơn ${shipmentStatus === 'FAILED' ? 'giao thất bại' : 'hoàn hàng'}: ${note ?? ''}`);
    }
  }
}
