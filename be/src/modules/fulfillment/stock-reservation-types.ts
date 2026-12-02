export interface StockReference { type: 'ORDER' | 'AUCTION'; id: string }
export interface StockLine { skuId: string; quantity: number; orderItemId?: string }
export interface StockReservation {
  reservationId: string; skuId: string; warehouseId: string; quantity: number;
  status: string; expiresAt: Date; skuUuid: string;
}
export interface ReservableStock { inventoryId: string; skuId: string; skuUuid: string; warehouseId: string; warehouseCode: string; available: number; total: number; reserved: number }
export interface StockPolicy { minutes: number; maxWarehouses: number; multiWarehouse: boolean; defaultWarehouse: string; now: Date }
