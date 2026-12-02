export type InventoryAction = 'INBOUND' | 'OUTBOUND' | 'MARK_UNAVAILABLE' | 'RESTORE';
export const inventoryActions: Record<InventoryAction, string> = { INBOUND: 'Nhập thêm hàng', OUTBOUND: 'Xuất / giảm hàng thực tế', MARK_UNAVAILABLE: 'Đánh dấu hàng không khả dụng', RESTORE: 'Khôi phục hàng khả dụng' };
export const inventoryActionDescriptions: Record<InventoryAction, string> = {
  INBOUND: 'Tăng tổng tồn và số hàng có thể bán khi bạn nhận thêm hàng vào kho.',
  OUTBOUND: 'Giảm tồn thủ công từ hàng có thể bán, ví dụ khi kiểm kê phát hiện thiếu hàng. Đơn vận chuyển được tự trừ tồn khi xác nhận Đã lấy hàng; không điều chỉnh trừ lại.',
  MARK_UNAVAILABLE: 'Tạm ngưng bán một số hàng, ví dụ hàng hỏng hoặc cần kiểm tra. Tổng tồn không thay đổi.',
  RESTORE: 'Cho phép bán lại hàng đã được đánh dấu không khả dụng. Tổng tồn không thay đổi.',
};
export interface InventoryItem {
  inventoryId: string; skuId: string; skuCode: string; variantName: string | null; skuStatus: string;
  productId: string; productName: string; productStatus: string; imageUrl: string | null;
  warehouseId: string; warehouseCode: string; warehouseName: string; warehouseStatus: string;
  totalQuantity: number; reservedQuantity: number; unavailableQuantity: number; availableQuantity: number; updatedAt: string; version: string;
}
export interface InventoryQuery { page: number; q: string; warehouseId?: string; status: 'ALL' | 'AVAILABLE' | 'OUT_OF_STOCK' | 'RESERVED' | 'UNAVAILABLE' }
export interface InventoryPage {
  items: InventoryItem[]; page: number; pageSize: number; totalPages: number; totalItems: number;
  summary: { totalQuantity: string; availableQuantity: string; reservedQuantity: string; unavailableQuantity: string };
}
export interface InventoryOverview {
  skuCount: number; availableSkuCount: number; emptySkuCount: number;
  totalQuantity: string; availableQuantity: string; reservedQuantity: string; unavailableQuantity: string;
}
export function inventoryAvailablePercent(value?: InventoryOverview) {
  if (!value || !/^\d+$/.test(value.totalQuantity) || !/^\d+$/.test(value.availableQuantity)) return 0;
  const total = BigInt(value.totalQuantity);
  if (total === 0n) return 0;
  return Math.min(100, Number(BigInt(value.availableQuantity) * 100n / total));
}
export interface InventoryOptions {
  warehouses: { warehouseId: string; warehouseName: string; warehouseCode: string }[];
  defaultWarehouseCode: string | null; multiWarehouseEnabled: boolean; reservationMinutes: number; canAdjust: boolean;
}
export interface InventoryMovement { movementId: string; movementType: string; quantityDelta: number; note: string | null; referenceType: string | null; createdAt: string }
export interface MovementPage { items: InventoryMovement[]; page: number; pageSize: number; totalItems: number; totalPages: number }
export interface AdjustInventoryInput { action: InventoryAction; quantity: number; reason: string; expectedVersion: string }
export function inventoryQuantity(value: string | number | undefined) {
  if (value === undefined) return '—';
  return /^\d+$/.test(String(value)) ? BigInt(value).toLocaleString('vi-VN') : '—';
}
export function inventoryDate(value: string) {
  const date = new Date(value); return Number.isNaN(date.getTime()) ? 'Không xác định' : date.toLocaleString('vi-VN');
}
export function validateInventoryAdjustment(action: InventoryAction, quantity: string, reason: string, item: InventoryItem) {
  if (!/^\d+$/.test(quantity) || !Number.isSafeInteger(Number(quantity)) || Number(quantity) < 1 || Number(quantity) > 2147483647) return 'Số lượng phải là số nguyên dương, tối đa 2.147.483.647.';
  if (reason.trim().length < 5 || reason.trim().length > 350) return 'Vui lòng nhập lý do từ 5 đến 350 ký tự.';
  const count = Number(quantity);
  if (action === 'INBOUND' && item.totalQuantity + count > 2147483647) return 'Tổng tồn vượt giới hạn cho phép.';
  if ((action === 'OUTBOUND' || action === 'MARK_UNAVAILABLE') && count > item.availableQuantity) return 'Số lượng vượt quá hàng có thể bán. Hàng đang giữ chỗ được bảo vệ.';
  if (action === 'RESTORE' && count > item.unavailableQuantity) return 'Số lượng vượt quá hàng không khả dụng.';
  return '';
}
