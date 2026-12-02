import type pg from 'pg';

export class InitialStockRepository {
  constructor(private db: pg.PoolClient) {}
  async resolveWarehouseId(warehouseId: string): Promise<string | null> {
    const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(warehouseId);
    const sql = isUuid
      ? `SELECT warehouse_id::text AS id FROM public.warehouses WHERE uuid=$1::uuid AND status='ACTIVE' FOR SHARE`
      : `SELECT warehouse_id::text AS id FROM public.warehouses WHERE warehouse_id=$1::bigint AND status='ACTIVE' FOR SHARE`;
    const row = await this.db.query<{ id: string }>(sql, [warehouseId]);
    return row.rows[0]?.id ?? null;
  }
  async activeWarehouse(warehouseId: string): Promise<boolean> {
    return (await this.resolveWarehouseId(warehouseId)) !== null;
  }
  async insert(skuId: string, productId: string, sellerId: string, warehouseId: string, quantity: number, key: string): Promise<void> {
    await this.db.query(`INSERT INTO public.inventory(sku_id,warehouse_id,total_quantity,reserved_quantity,unavailable_quantity)
      VALUES($1::bigint,$2::bigint,$3,0,0)`, [skuId, warehouseId, quantity]);
    if (quantity === 0) return;
    await this.db.query(`INSERT INTO public.inventory_movements(sku_id,warehouse_id,movement_type,quantity_delta,reference_type,reference_id,idempotency_key,note,created_by)
      VALUES($1::bigint,$2::bigint,'INBOUND',$3,'PRODUCT',$4::bigint,$5,'Initial product stock',$6::bigint)`,
    [skuId, warehouseId, quantity, productId, `product-stock:${sellerId}:${key}`, sellerId]);
  }
}
