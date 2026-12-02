import type { PoolClient } from 'pg';
export interface ShipmentOrderState { status: string; dispatched: boolean }
export class ShipmentOrderRepository {
  constructor(private db: PoolClient) {}
  async readyForPickup(orderId: string) {
    const { rows } = await this.db.query<{ ready: boolean }>(`WITH expected AS (
      SELECT sku_id,sum(quantity) AS quantity FROM order_items WHERE order_id=$1::bigint GROUP BY sku_id
    ), held AS (
      SELECT sku_id,sum(quantity) AS quantity FROM inventory_reservations
      WHERE reference_type='ORDER' AND reference_id=$1::bigint AND status='CONFIRMED' GROUP BY sku_id
    ) SELECT EXISTS(SELECT 1 FROM expected)
      AND NOT EXISTS(SELECT 1 FROM expected e FULL JOIN held h USING(sku_id) WHERE e.quantity IS DISTINCT FROM h.quantity)
      AND EXISTS(SELECT 1 FROM payments p WHERE p.order_id=$1::bigint
        AND (p.status='SUCCEEDED' OR (p.payment_method='COD' AND p.status='PENDING'))) AS ready`,[orderId]);
    return rows[0]!.ready;
  }
  async lock(orderId: string, sellerId: string): Promise<ShipmentOrderState | undefined> {
    const { rows } = await this.db.query<ShipmentOrderState>(`SELECT o.status,
      (EXISTS(SELECT 1 FROM order_items WHERE order_id=o.order_id)
       AND NOT EXISTS (
         SELECT 1 FROM
           (SELECT sku_id,sum(quantity) AS quantity FROM order_items WHERE order_id=o.order_id GROUP BY sku_id) expected
         FULL JOIN
           (SELECT sku_id,sum(quantity) AS quantity FROM inventory_reservations WHERE reference_type='ORDER'
            AND reference_id=$1::bigint AND status='COMMITTED' GROUP BY sku_id) committed USING(sku_id)
         WHERE expected.quantity IS DISTINCT FROM committed.quantity)
       AND NOT EXISTS(SELECT 1 FROM inventory_reservations WHERE reference_type='ORDER' AND reference_id=o.order_id
         AND status IN ('RESERVED','CONFIRMED'))) AS dispatched
      FROM orders o WHERE o.order_id=$1::bigint AND o.seller_id=$2::bigint FOR UPDATE OF o`, [orderId,sellerId]);
    return rows[0];
  }
  async record(orderId: string, sellerId: string, oldStatus: string, newStatus: string, note: string) {
    if (newStatus !== oldStatus) await this.db.query(`UPDATE orders SET status=$2,
      completed_at=CASE WHEN $2='COMPLETED' THEN CURRENT_TIMESTAMP ELSE completed_at END,
      updated_at=CURRENT_TIMESTAMP WHERE order_id=$1::bigint`, [orderId,newStatus]);
    await this.db.query(`INSERT INTO order_status_history(order_id,changed_by,old_status,new_status,note)
      VALUES($1::bigint,$2::bigint,$3,$4,$5)`, [orderId,sellerId,oldStatus,newStatus,note.slice(0,500)]);
  }
}
