import { eq, sql } from 'drizzle-orm';
import type { PoolClient } from 'pg';
import { createOrm, type OrmDatabase } from '../../db/orm.js';
import { orders, orderStatusHistory } from '../../db/schema.js';
import type { ShipmentOrderState } from './shipment-order-repository.js';
import { ShipmentOrderRepository } from './shipment-order-repository.js';

export class DrizzleShipmentOrderRepository {
  private readonly orm: OrmDatabase;

  constructor(private readonly db: PoolClient) {
    this.orm = createOrm(db);
  }

  readyForPickup(orderId: string) {
    return new ShipmentOrderRepository(this.db).readyForPickup(orderId);
  }

  async lock(orderId: string, sellerId: string): Promise<ShipmentOrderState | undefined> {
    const res = await this.orm.execute<ShipmentOrderState & Record<string, unknown>>(sql`
      SELECT o.status,
        (EXISTS(SELECT 1 FROM order_items WHERE order_id = o.order_id)
         AND NOT EXISTS (
           SELECT 1 FROM
             (SELECT sku_id, sum(quantity) AS quantity FROM order_items WHERE order_id = o.order_id GROUP BY sku_id) expected
           FULL JOIN
             (SELECT sku_id, sum(quantity) AS quantity FROM inventory_reservations WHERE reference_type = 'ORDER'
              AND reference_id = ${orderId}::bigint AND status = 'COMMITTED' GROUP BY sku_id) committed USING(sku_id)
           WHERE expected.quantity IS DISTINCT FROM committed.quantity)
         AND NOT EXISTS(SELECT 1 FROM inventory_reservations WHERE reference_type = 'ORDER' AND reference_id = o.order_id
           AND status IN ('RESERVED', 'CONFIRMED'))) AS dispatched
      FROM orders o
      WHERE o.order_id = ${orderId}::bigint AND o.seller_id = ${sellerId}::bigint
      FOR UPDATE OF o
    `);
    return res.rows[0];
  }

  async record(orderId: string, sellerId: string, oldStatus: string, newStatus: string, note: string) {
    if (newStatus !== oldStatus) {
      await this.orm
        .update(orders)
        .set({
          status: newStatus,
          completedAt:
            newStatus === 'COMPLETED' ? sql`CURRENT_TIMESTAMP` : orders.completedAt,
          updatedAt: sql`CURRENT_TIMESTAMP`,
        })
        .where(eq(orders.orderId, orderId));
    }
    await this.orm.insert(orderStatusHistory).values({
      orderId,
      changedBy: sellerId,
      oldStatus,
      newStatus,
      note: note.slice(0, 500),
    });
  }
}
