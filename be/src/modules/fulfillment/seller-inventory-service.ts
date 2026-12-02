import { createHash } from 'node:crypto';
import { AppError } from '../../shared/errors.js';
import type { RequestMeta } from '../user/types/auth.js';
import type { AdjustInventoryInput, InventoryItem, InventoryQuery, SellerInventoryStore } from './seller-inventory-types.js';

export function inventoryAdjustment(row: Pick<InventoryItem, 'totalQuantity' | 'reservedQuantity' | 'unavailableQuantity' | 'availableQuantity'>, input: AdjustInventoryInput) {
  let total = row.totalQuantity, unavailable = row.unavailableQuantity;
  if (!Number.isInteger(input.quantity) || input.quantity < 1 || input.quantity > 2147483647)
    throw new AppError(400, 'INVALID_QUANTITY', 'Số lượng phải là số nguyên dương hợp lệ.');
  switch (input.action) {
    case 'INBOUND': total += input.quantity; break;
    case 'OUTBOUND':
      if (input.quantity > row.availableQuantity) throw new AppError(409, 'INSUFFICIENT_AVAILABLE', 'Không thể xuất quá số lượng có thể bán hoặc lấy hàng đang giữ chỗ.');
      total -= input.quantity; break;
    case 'MARK_UNAVAILABLE':
      if (input.quantity > row.availableQuantity) throw new AppError(409, 'INSUFFICIENT_AVAILABLE', 'Chỉ có thể chuyển hàng đang khả dụng sang không khả dụng.');
      unavailable += input.quantity; break;
    case 'RESTORE':
      if (input.quantity > unavailable) throw new AppError(409, 'INSUFFICIENT_UNAVAILABLE', 'Số lượng khôi phục vượt số hàng không khả dụng.');
      unavailable -= input.quantity; break;
    default: throw new AppError(400, 'INVALID_ACTION', 'Thao tác kho không hợp lệ.');
  }
  if (total > 2147483647 || total < row.reservedQuantity + unavailable)
    throw new AppError(409, 'INVALID_STOCK', 'Số lượng sau điều chỉnh không hợp lệ hoặc vượt giới hạn.');
  return { total, unavailable };
}
export class SellerInventoryService {
  constructor(private store: SellerInventoryStore) {}
  overview(sellerId: string) { return this.store.overview(sellerId); }
  list(sellerId: string, query: InventoryQuery) { return this.store.list(sellerId, query); }
  async detail(sellerId: string, id: string) {
    const value = await this.store.detail(sellerId, id);
    if (!value) throw new AppError(404, 'INVENTORY_NOT_FOUND', 'Không tìm thấy bản ghi tồn kho của bạn.');
    return value;
  }
  async movements(sellerId: string, id: string, page: number, pageSize: number) {
    const value = await this.store.movements(sellerId, id, page, pageSize);
    if (!value) throw new AppError(404, 'INVENTORY_NOT_FOUND', 'Không tìm thấy bản ghi tồn kho của bạn.');
    return value;
  }
  async options(sellerId: string, canAdjust: boolean) { return { ...await this.store.options(sellerId), canAdjust }; }
  adjust(sellerId: string, id: string, input: AdjustInventoryInput, key: string, meta: RequestMeta) {
    const hash = createHash('sha256').update(JSON.stringify({ id, ...input })).digest('hex');
    return this.store.transaction(async tx => {
      await tx.lock(`inventory-adjust:${sellerId}:${key}`);
      const previous = await tx.prior(sellerId, key);
      if (previous) {
        if (previous.hash !== hash) throw new AppError(409, 'IDEMPOTENCY_CONFLICT', 'Mã yêu cầu đã dùng cho nội dung khác. Vui lòng tải lại chi tiết kho.');
        return previous.response;
      }
      const row = await tx.find(sellerId, id, true);
      if (!row) throw new AppError(404, 'INVENTORY_NOT_FOUND', 'Không tìm thấy bản ghi tồn kho của bạn.');
      if (row.warehouseStatus !== 'ACTIVE' || row.skuStatus !== 'ACTIVE') throw new AppError(409, 'INVENTORY_INACTIVE', 'Kho hoặc SKU đã ngừng hoạt động.');
      if (row.version !== input.expectedVersion) throw new AppError(409, 'INVENTORY_CHANGED', 'Tồn kho đã thay đổi. Hãy tải lại chi tiết trước khi điều chỉnh.');
      const { total, unavailable } = inventoryAdjustment(row, input);
      await tx.update(row, total, unavailable);
      await tx.record(sellerId, row, input, total, unavailable, key, meta);
      const result = await this.storeResult(tx, sellerId, id);
      await tx.save(sellerId, key, hash, result);
      return result;
    });
  }
  private async storeResult(tx: import('./seller-inventory-types.js').InventoryTx, sellerId: string, id: string) {
    const row = await tx.find(sellerId, id);
    if (!row) throw new Error('Inventory disappeared');
    const { internalInventoryId: _i, internalSkuId: _s, internalWarehouseId: _w, ...result } = row;
    return result;
  }
}
