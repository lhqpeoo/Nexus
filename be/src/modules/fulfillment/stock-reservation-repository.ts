import type { PoolClient } from 'pg';
import { randomUUID } from 'node:crypto';
import type { ReservableStock, StockLine, StockPolicy, StockReference, StockReservation } from './stock-reservation-types.js';
export class StockReservationRepository {
  constructor(private db: PoolClient) {}
  async lock(ref: StockReference) { await this.db.query('SELECT pg_advisory_xact_lock(hashtextextended($1,0))', [`stock-ref:${ref.type}:${ref.id}`]); }
  async policy(): Promise<StockPolicy> {
    const { rows } = await this.db.query<{ key: string; value: string }>(`SELECT config_key AS key,config_value AS value FROM system_configs
      WHERE config_key IN ('INVENTORY_RESERVATION_TIMEOUT_MINUTES','MAX_WAREHOUSES_PER_ORDER','FEATURE_MULTI_WAREHOUSE_ENABLED','DEFAULT_WAREHOUSE_ID')`);
    const config = new Map(rows.map(r => [r.key, r.value]));
    const read = (key: string, fallback: unknown): unknown => { try { return JSON.parse(config.get(key) ?? JSON.stringify(fallback)); } catch { throw new Error('Invalid inventory policy'); } };
    const minutes = Number(read('INVENTORY_RESERVATION_TIMEOUT_MINUTES', 30)), maxWarehouses = Number(read('MAX_WAREHOUSES_PER_ORDER', 2));
    const defaultWarehouse = read('DEFAULT_WAREHOUSE_ID', 'WH_001');
    if (!Number.isInteger(minutes) || minutes < 1 || minutes > 1440 || !Number.isInteger(maxWarehouses) || maxWarehouses < 1 || maxWarehouses > 20 || typeof defaultWarehouse !== 'string') throw new Error('Invalid inventory policy');
    const now = (await this.db.query<{ now: Date }>('SELECT clock_timestamp() AS now')).rows[0]!.now;
    return { minutes, maxWarehouses, defaultWarehouse, multiWarehouse: read('FEATURE_MULTI_WAREHOUSE_ENABLED', false) === true, now };
  }
  async reservations(ref: StockReference): Promise<StockReservation[]> {
    const { rows } = await this.db.query<StockReservation>(`SELECT r.reservation_id::text AS "reservationId",r.sku_id::text AS "skuId",r.warehouse_id::text AS "warehouseId",
      r.quantity,r.status,r.expires_at AT TIME ZONE 'UTC' AS "expiresAt",s.uuid::text AS "skuUuid" FROM inventory_reservations r JOIN product_skus s ON s.sku_id=r.sku_id
      WHERE r.reference_type=$1 AND r.reference_id=$2::bigint AND r.status IN ('RESERVED','CONFIRMED','COMMITTED') ORDER BY r.sku_id,r.warehouse_id,r.reservation_id FOR UPDATE OF r`, [ref.type, ref.id]);
    return rows;
  }
  async stocks(skuIds: string[], activeOnly = true): Promise<ReservableStock[]> {
    const { rows } = await this.db.query<ReservableStock>(`SELECT i.inventory_id::text AS "inventoryId",i.sku_id::text AS "skuId",s.uuid::text AS "skuUuid",
      i.warehouse_id::text AS "warehouseId",w.warehouse_code AS "warehouseCode",i.available_quantity AS available,i.total_quantity AS total,i.reserved_quantity AS reserved
      FROM inventory i JOIN warehouses w ON w.warehouse_id=i.warehouse_id JOIN product_skus s ON s.sku_id=i.sku_id
      WHERE i.sku_id=ANY($1::bigint[]) AND (NOT $2::boolean OR w.status='ACTIVE') ORDER BY i.sku_id,i.warehouse_id FOR UPDATE OF i`, [skuIds, activeOnly]);
    return rows;
  }
  async insert(ref: StockReference, line: StockLine, stock: ReservableStock, quantity: number, expires: Date, confirmed: boolean) {
    const { rows } = await this.db.query<{ id: string }>(`INSERT INTO inventory_reservations(sku_id,warehouse_id,quantity,reference_type,reference_id,status,idempotency_key,expires_at)
      VALUES($1::bigint,$2::bigint,$3,$4,$5::bigint,$6,$7,$8::timestamptz AT TIME ZONE 'UTC') RETURNING reservation_id::text AS id`,
      [line.skuId, stock.warehouseId, quantity, ref.type, ref.id, confirmed ? 'CONFIRMED' : 'RESERVED', `hold:${randomUUID()}`, expires.toISOString()]);
    await this.db.query(`UPDATE inventory SET reserved_quantity=reserved_quantity+$2,updated_at=CURRENT_TIMESTAMP AT TIME ZONE 'UTC' WHERE inventory_id=$1::bigint`, [stock.inventoryId, quantity]);
    if (ref.type === 'ORDER' && line.orderItemId) await this.allocate(ref.id, line.orderItemId, { reservationId: rows[0]!.id, skuId: line.skuId, warehouseId: stock.warehouseId, quantity });
    return rows[0]!.id;
  }
  async allocate(orderId: string, orderItemId: string, row: Pick<StockReservation, 'reservationId' | 'skuId' | 'warehouseId' | 'quantity'>) {
    await this.db.query(`INSERT INTO inventory_allocations(order_id,order_item_id,sku_id,warehouse_id,reservation_id,quantity,status)
      SELECT $1::bigint,$2::bigint,$3::bigint,$4::bigint,$5::bigint,$6,'ALLOCATED'
      WHERE NOT EXISTS(SELECT 1 FROM inventory_allocations WHERE reservation_id=$5::bigint AND order_item_id=$2::bigint)`, [orderId, orderItemId, row.skuId, row.warehouseId, row.reservationId, row.quantity]);
  }
  async confirm(row: StockReservation) { await this.db.query(`UPDATE inventory_reservations SET status='CONFIRMED',updated_at=CURRENT_TIMESTAMP AT TIME ZONE 'UTC' WHERE reservation_id=$1::bigint`, [row.reservationId]); }
  async auctionHours() {
    const value = Number((await this.db.query<{ value: string }>(`SELECT config_value AS value FROM system_configs WHERE config_key='AUCTION_PAYMENT_DEADLINE_HOURS'`)).rows[0]?.value ?? 24);
    if (!Number.isFinite(value) || value < 1 || value > 720) throw new Error('Invalid auction payment deadline');
    return value;
  }
  async extend(ref: StockReference, deadline: Date) {
    await this.db.query(`UPDATE inventory_reservations SET expires_at=$3::timestamptz AT TIME ZONE 'UTC',updated_at=CURRENT_TIMESTAMP AT TIME ZONE 'UTC'
      WHERE reference_type=$1 AND reference_id=$2::bigint AND status='RESERVED'`, [ref.type, ref.id, deadline.toISOString()]);
  }
  async transfer(row: StockReservation, orderId: string, deadline: Date) {
    await this.db.query(`UPDATE inventory_reservations SET reference_type='ORDER',reference_id=$2::bigint,expires_at=$3::timestamptz AT TIME ZONE 'UTC',updated_at=CURRENT_TIMESTAMP AT TIME ZONE 'UTC' WHERE reservation_id=$1::bigint`, [row.reservationId, orderId, deadline.toISOString()]);
  }
  async finish(row: StockReservation, status: 'RELEASED' | 'EXPIRED' | 'COMMITTED') {
    const updated = await this.db.query(`UPDATE inventory SET reserved_quantity=reserved_quantity-$3,total_quantity=total_quantity-$4,updated_at=CURRENT_TIMESTAMP AT TIME ZONE 'UTC'
      WHERE sku_id=$1::bigint AND warehouse_id=$2::bigint AND reserved_quantity>=$3`, [row.skuId, row.warehouseId, row.quantity, status === 'COMMITTED' ? row.quantity : 0]);
    if (updated.rowCount !== 1) throw new Error('Reserved stock mismatch');
    await this.db.query(`UPDATE inventory_reservations SET status=$2,updated_at=CURRENT_TIMESTAMP AT TIME ZONE 'UTC' WHERE reservation_id=$1::bigint`, [row.reservationId, status]);
    await this.db.query(`UPDATE inventory_allocations SET status=$2,updated_at=CURRENT_TIMESTAMP AT TIME ZONE 'UTC' WHERE reservation_id=$1::bigint AND status='ALLOCATED'`, [row.reservationId, status === 'COMMITTED' ? 'SHIPPED' : 'RELEASED']);
  }
  async record(ref: StockReference, row: Pick<StockReservation, 'skuId' | 'warehouseId' | 'quantity' | 'skuUuid'>, event: string, note: string, actor?: string) {
    const movement = event === 'InventoryCommitted' ? 'COMMIT' : event === 'InventoryReserved' ? 'RESERVE' : 'RELEASE';
    await this.db.query(`INSERT INTO inventory_movements(sku_id,warehouse_id,movement_type,quantity_delta,reference_type,reference_id,idempotency_key,note,created_by)
      VALUES($1::bigint,$2::bigint,$3,$4,$5,$6::bigint,$7,$8,$9::bigint)`, [row.skuId, row.warehouseId, movement, event === 'InventoryCommitted' ? -row.quantity : 0,
      ref.type, ref.id, `movement:${randomUUID()}`, `${note} (${row.quantity})`.slice(0, 500), actor ?? null]);
    const eventId = randomUUID(), payload = JSON.stringify({ skuId: row.skuUuid, quantity: row.quantity, referenceType: ref.type });
    await this.db.query(`INSERT INTO event_logs(event_id,event_type,aggregate_type,aggregate_id,message,payload,occurred_at) VALUES($1,$2,'SKU',$3,$4,$5,CURRENT_TIMESTAMP AT TIME ZONE 'UTC')`, [eventId, event, row.skuUuid, note, payload]);
    await this.db.query(`INSERT INTO integration_outbox(event_id,event_type,aggregate_type,aggregate_id,payload) VALUES($1::uuid,$2,'SKU',$3,$4)`, [eventId, event, row.skuUuid, payload]);
  }
}
