import type { RequestMeta } from '../user/types/auth.js';
export type InventoryAction = 'INBOUND' | 'OUTBOUND' | 'MARK_UNAVAILABLE' | 'RESTORE';
export interface InventoryQuery { page: number; pageSize: number; q: string; warehouseId?: string; status: 'ALL' | 'AVAILABLE' | 'OUT_OF_STOCK' | 'RESERVED' | 'UNAVAILABLE' }
export interface InventoryItem {
  inventoryId: string; skuId: string; skuCode: string; variantName: string | null; skuStatus: string;
  productId: string; productName: string; productStatus: string; imageUrl: string | null;
  warehouseId: string; warehouseCode: string; warehouseName: string; warehouseStatus: string;
  totalQuantity: number; reservedQuantity: number; unavailableQuantity: number; availableQuantity: number;
  updatedAt: string; version: string;
}
export interface InventoryPage {
  items: InventoryItem[]; page: number; pageSize: number; totalPages: number; totalItems: number;
  summary: { totalQuantity: string; availableQuantity: string; reservedQuantity: string; unavailableQuantity: string };
}
export interface InventoryOverview {
  skuCount: number; availableSkuCount: number; emptySkuCount: number;
  totalQuantity: string; availableQuantity: string; reservedQuantity: string; unavailableQuantity: string;
}
export interface InventoryMovement {
  movementId: string; movementType: string; quantityDelta: number; note: string | null; referenceType: string | null; createdAt: string;
}
export interface MovementPage { items: InventoryMovement[]; page: number; pageSize: number; totalItems: number; totalPages: number }
export interface InventoryOptions {
  warehouses: { warehouseId: string; warehouseName: string; warehouseCode: string }[];
  defaultWarehouseCode: string | null; multiWarehouseEnabled: boolean; reservationMinutes: number; canAdjust: boolean;
}
export interface AdjustInventoryInput { action: InventoryAction; quantity: number; reason: string; expectedVersion: string }
export interface LockedInventory extends InventoryItem { internalInventoryId: string; internalSkuId: string; internalWarehouseId: string }
export interface InventoryTx {
  lock(key: string): Promise<void>;
  prior(sellerId: string, key: string): Promise<{ hash: string; response: InventoryItem } | null>;
  find(sellerId: string, inventoryId: string, lock?: boolean): Promise<LockedInventory | null>;
  update(row: LockedInventory, total: number, unavailable: number): Promise<void>;
  record(sellerId: string, row: LockedInventory, input: AdjustInventoryInput, total: number, unavailable: number, key: string, meta: RequestMeta): Promise<void>;
  save(sellerId: string, key: string, hash: string, result: InventoryItem): Promise<void>;
}
export interface SellerInventoryStore {
  overview(sellerId: string): Promise<InventoryOverview>;
  list(sellerId: string, query: InventoryQuery): Promise<InventoryPage>;
  detail(sellerId: string, id: string): Promise<InventoryItem | null>;
  movements(sellerId: string, id: string, page: number, pageSize: number): Promise<MovementPage | null>;
  options(sellerId: string): Promise<Omit<InventoryOptions, 'canAdjust'>>;
  transaction<T>(work: (tx: InventoryTx) => Promise<T>): Promise<T>;
}
