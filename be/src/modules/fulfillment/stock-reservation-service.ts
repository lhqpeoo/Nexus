import { AppError } from '../../shared/errors.js';
import { StockReservationRepository } from './stock-reservation-repository.js';
import type { StockLine, StockReference } from './stock-reservation-types.js';
export class StockReservationService {
  constructor(private repo: Pick<StockReservationRepository, keyof StockReservationRepository>) {}
  async holdAuction(auctionId: string, skuId: string, endAt: Date) {
    const ref: StockReference = { type: 'AUCTION', id: auctionId };
    const expires = new Date(endAt.getTime() + await this.repo.auctionHours() * 3600000);
    await this.reserve(ref, [{ skuId, quantity: 1 }], { expires });
    await this.repo.extend(ref, expires);
  }
  async extendAuction(auctionId: string, deadline: Date) {
    const ref: StockReference = { type: 'AUCTION', id: auctionId };
    await this.repo.lock(ref); await this.repo.extend(ref, deadline);
  }
  async reserve(ref: StockReference, lines: StockLine[], options: { expires?: Date; confirmed?: boolean } = {}) {
    await this.repo.lock(ref);
    const existing = await this.repo.reservations(ref);
    if (existing.length) {
      const expected = new Map(lines.map(line => [line.skuId, line.quantity]));
      for (const row of existing) expected.set(row.skuId, (expected.get(row.skuId) ?? 0) - row.quantity);
      if ([...expected.values()].some(q => q !== 0)) throw new AppError(409, 'STOCK_REFERENCE_CONFLICT', 'Nội dung giữ hàng không khớp yêu cầu trước đó.');
      return;
    }
    if (!lines.length || new Set(lines.map(l => l.skuId)).size !== lines.length || lines.some(l => !Number.isInteger(l.quantity) || l.quantity < 1)) throw new Error('Invalid stock lines');
    const policy = await this.repo.policy();
    const expires = options.expires ?? new Date(policy.now.getTime() + policy.minutes * 60000);
    if (expires <= policy.now) throw new AppError(409, 'STOCK_HOLD_EXPIRED', 'Thời hạn giữ hàng đã hết.');
    const stocks = await this.repo.stocks(lines.map(line => line.skuId)), warehouses = new Set<string>();
    for (const line of lines) {
      let remaining = line.quantity;
      for (const stock of stocks.filter(s => s.skuId === line.skuId && s.available > 0 && (policy.multiWarehouse || s.warehouseCode === policy.defaultWarehouse))) {
        if (!warehouses.has(stock.warehouseId) && warehouses.size >= policy.maxWarehouses) continue;
        const quantity = Math.min(remaining, stock.available); if (quantity <= 0) continue;
        warehouses.add(stock.warehouseId);
        await this.repo.insert(ref, line, stock, quantity, expires, !!options.confirmed);
        await this.repo.record(ref, { skuId: line.skuId, skuUuid: stock.skuUuid, warehouseId: stock.warehouseId, quantity }, 'InventoryReserved', 'Giữ hàng cho giao dịch');
        remaining -= quantity;
        if (remaining === 0) break;
      }
      if (remaining > 0) throw new AppError(409, 'INSUFFICIENT_STOCK', 'Hàng có thể bán tại kho hợp lệ không đủ. Vui lòng cập nhật giỏ hàng.');
    }
  }
  async confirm(ref: StockReference) {
    await this.repo.lock(ref);
    const rows = await this.repo.reservations(ref), policy = await this.repo.policy();
    if (!rows.length || rows.some(r => r.status === 'RESERVED' && r.expiresAt <= policy.now)) throw new AppError(409, 'STOCK_HOLD_EXPIRED', 'Giữ hàng đã hết hạn; cần đối soát trước khi xác nhận thanh toán.');
    for (const row of rows) if (row.status === 'RESERVED') await this.repo.confirm(row);
  }
  async release(ref: StockReference, expired = false, actor?: string) {
    await this.repo.lock(ref);
    const rows = (await this.repo.reservations(ref)).filter(r => r.status !== 'COMMITTED');
    const stocks = await this.repo.stocks([...new Set(rows.map(r => r.skuId))], false);
    for (const row of rows) {
      const stock = stocks.find(s => s.skuId === row.skuId && s.warehouseId === row.warehouseId);
      if (!stock || stock.reserved < row.quantity) throw new Error('Reserved stock mismatch');
      await this.repo.finish(row, expired ? 'EXPIRED' : 'RELEASED');
      stock.reserved -= row.quantity;
      await this.repo.record(ref, row, expired ? 'InventoryReservationExpired' : 'InventoryReleased', expired ? 'Hết hạn giữ hàng' : 'Giải phóng hàng đã giữ', actor);
    }
  }
  async commit(ref: StockReference, actor: string, note: string) {
    await this.repo.lock(ref);
    const rows = await this.repo.reservations(ref);
    if (!rows.length || rows.some(r => !['CONFIRMED', 'COMMITTED'].includes(r.status))) throw new AppError(409, 'STOCK_NOT_CONFIRMED', 'Đơn hàng chưa có giữ hàng hợp lệ để xuất.');
    const active = rows.filter(r => r.status === 'CONFIRMED'), stocks = await this.repo.stocks([...new Set(active.map(r => r.skuId))]);
    for (const row of active) {
      const stock = stocks.find(s => s.skuId === row.skuId && s.warehouseId === row.warehouseId);
      if (!stock || stock.reserved < row.quantity || stock.total < row.quantity) throw new Error('Reserved stock mismatch');
      await this.repo.finish(row, 'COMMITTED'); stock.reserved -= row.quantity; stock.total -= row.quantity;
      await this.repo.record(ref, row, 'InventoryCommitted', note, actor);
    }
  }
  async transferAuction(auctionId: string, orderId: string, orderItemId: string, deadline: Date) {
    const ref: StockReference = { type: 'AUCTION', id: auctionId };
    await this.repo.lock(ref); await this.repo.lock({ type: 'ORDER', id: orderId });
    const rows = await this.repo.reservations(ref);
    const policy = await this.repo.policy();
    if (!rows.length || rows.some(row => row.status !== 'RESERVED' || row.expiresAt <= policy.now)) throw new AppError(409, 'AUCTION_STOCK_MISSING', 'Phiên đấu giá chưa có hàng được giữ hợp lệ.');
    for (const row of rows) { await this.repo.transfer(row, orderId, deadline); await this.repo.allocate(orderId, orderItemId, row); }
  }
}
