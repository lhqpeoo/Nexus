import { AppError } from '../../shared/errors.js';
import type { InitialStockRepository } from './initial-stock-repository.js';

/** Called inside the product creation transaction; this is not a general stock-edit API. */
export class InitialStockService {
  constructor(private repository: Pick<InitialStockRepository, keyof InitialStockRepository>) {}
  async initialize(skuId: string, productId: string, sellerId: string, warehouseId: string, quantity: number, key: string): Promise<void> {
    if (!Number.isSafeInteger(quantity) || quantity < 0 || quantity > 2147483647) throw new AppError(400, 'INVALID_QUANTITY', 'Số lượng không hợp lệ.');
    const internalWarehouseId = await this.repository.resolveWarehouseId(warehouseId);
    if (!internalWarehouseId) throw new AppError(409, 'WAREHOUSE_UNAVAILABLE', 'Kho đã ngừng hoạt động hoặc không tồn tại. Vui lòng chọn lại.');
    await this.repository.insert(skuId, productId, sellerId, internalWarehouseId, quantity, key);
  }
}
