import { and, eq, sql } from 'drizzle-orm';
import type pg from 'pg';
import { createOrm, type OrmDatabase } from '../../db/orm.js';
import { inventory, inventoryMovements, warehouses } from '../../db/schema.js';

export class DrizzleInitialStockRepository {
  private readonly orm: OrmDatabase;

  constructor(private readonly db: pg.PoolClient) {
    this.orm = createOrm(db);
  }

  async resolveWarehouseId(warehouseId: string): Promise<string | null> {
    const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(warehouseId);
    const rows = await this.orm
      .select({ id: sql<string>`${warehouses.warehouseId}::text` })
      .from(warehouses)
      .where(
        and(
          isUuid
            ? eq(warehouses.uuid, warehouseId)
            : eq(warehouses.warehouseId, warehouseId),
          eq(warehouses.status, 'ACTIVE'),
        ),
      )
      .for('share');
    return rows[0]?.id ?? null;
  }

  async activeWarehouse(warehouseId: string): Promise<boolean> {
    return (await this.resolveWarehouseId(warehouseId)) !== null;
  }

  async insert(
    skuId: string,
    productId: string,
    sellerId: string,
    warehouseId: string,
    quantity: number,
    key: string,
  ): Promise<void> {
    await this.orm.insert(inventory).values({
      skuId,
      warehouseId,
      totalQuantity: quantity,
      reservedQuantity: 0,
      unavailableQuantity: 0,
    });
    if (quantity === 0) return;
    await this.orm.insert(inventoryMovements).values({
      skuId,
      warehouseId,
      movementType: 'INBOUND',
      quantityDelta: quantity,
      referenceType: 'PRODUCT',
      referenceId: productId,
      idempotencyKey: `product-stock:${sellerId}:${key}`,
      note: 'Initial product stock',
      createdBy: sellerId,
    });
  }
}
