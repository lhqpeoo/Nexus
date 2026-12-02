import { AdminSummaryCards } from '../../../components/shared/AdminSummaryCards';
import { inventoryQuantity } from '../types/seller-inventory-types';
export interface InventoryQuantityCardsProps {
  quantities?: { totalQuantity: string | number; availableQuantity: string | number; reservedQuantity: string | number; unavailableQuantity: string | number };
}
export function InventoryQuantityCards({ quantities }: InventoryQuantityCardsProps) {
  return <AdminSummaryCards label="Thống kê tồn kho" items={([
    { key: 'totalQuantity', label: 'Tổng tồn' },
    { key: 'availableQuantity', label: 'Có thể bán' },
    { key: 'reservedQuantity', label: 'Đang giữ chỗ' },
    { key: 'unavailableQuantity', label: 'Không khả dụng' },
  ] as const).map(item => ({ ...item, value: inventoryQuantity(quantities?.[item.key]) }))} />;
}
