import type { Pool, PoolClient } from 'pg';
import { randomUUID } from 'node:crypto';
import type { RequestMeta } from '../user/types/auth.js';
import type { AdjustInventoryInput, InventoryItem, InventoryMovement, InventoryOverview, InventoryPage, InventoryQuery, InventoryTx, LockedInventory, SellerInventoryStore } from './seller-inventory-types.js';
const joins = `FROM inventory i JOIN product_skus s ON s.sku_id=i.sku_id JOIN products p ON p.product_id=s.product_id JOIN warehouses w ON w.warehouse_id=i.warehouse_id`;
const owned = `p.seller_id=$1::bigint AND p.deleted_at IS NULL`;
const columns = `i.uuid::text AS "inventoryId",s.uuid::text AS "skuId",s.sku_code AS "skuCode",s.variant_name AS "variantName",s.status AS "skuStatus",
  p.uuid::text AS "productId",p.product_name AS "productName",p.status AS "productStatus",
  (SELECT image_url FROM product_images pi WHERE pi.product_id=p.product_id ORDER BY is_primary DESC,sort_order,image_id LIMIT 1) AS "imageUrl",
  w.uuid::text AS "warehouseId",w.warehouse_code AS "warehouseCode",w.warehouse_name AS "warehouseName",w.status AS "warehouseStatus",
  i.total_quantity AS "totalQuantity",i.reserved_quantity AS "reservedQuantity",i.unavailable_quantity AS "unavailableQuantity",i.available_quantity AS "availableQuantity",
  to_char(i.updated_at,'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') AS "updatedAt",
  md5(concat_ws(':',i.total_quantity,i.reserved_quantity,i.unavailable_quantity,i.updated_at::text)) AS version`;
export class PgInventoryTx implements InventoryTx {
  constructor(private db: PoolClient) {}
  async lock(key: string) { await this.db.query('SELECT pg_advisory_xact_lock(hashtextextended($1,0))', [key]); }
  async prior(sellerId: string, key: string) {
    const { rows } = await this.db.query<{ hash: string; body: string }>(`SELECT request_hash AS hash,response_body AS body FROM idempotency_records
      WHERE operation=$1 AND idempotency_key=$2 AND status='COMPLETED' ORDER BY idempotency_record_id DESC LIMIT 1`, [`INVENTORY.ADJUST:${sellerId}`, key]);
    return rows[0] ? { hash: rows[0].hash, response: JSON.parse(rows[0].body) as InventoryItem } : null;
  }
  async find(sellerId: string, id: string, lock = false) {
    // Match Catalog/Checkout lock order: business records first, inventory last.
    if (lock) {
      await this.db.query(`SELECT p.product_id ${joins} WHERE ${owned} AND i.uuid=$2::uuid FOR SHARE OF p`, [sellerId, id]);
      await this.db.query(`SELECT s.sku_id ${joins} WHERE ${owned} AND i.uuid=$2::uuid FOR SHARE OF s`, [sellerId, id]);
      await this.db.query(`SELECT w.warehouse_id ${joins} WHERE ${owned} AND i.uuid=$2::uuid FOR SHARE OF w`, [sellerId, id]);
    }
    const { rows } = await this.db.query<LockedInventory>(`SELECT ${columns},i.inventory_id::text AS "internalInventoryId",s.sku_id::text AS "internalSkuId",w.warehouse_id::text AS "internalWarehouseId"
      ${joins} WHERE ${owned} AND i.uuid=$2::uuid ${lock ? 'FOR UPDATE OF i' : ''}`, [sellerId, id]);
    return rows[0] ?? null;
  }
  async update(row: LockedInventory, total: number, unavailable: number) {
    await this.db.query(`UPDATE inventory SET total_quantity=$2,unavailable_quantity=$3,updated_at=CURRENT_TIMESTAMP AT TIME ZONE 'UTC'
      WHERE inventory_id=$1::bigint`, [row.internalInventoryId, total, unavailable]);
  }
  async record(sellerId: string, row: LockedInventory, input: AdjustInventoryInput, total: number, unavailable: number, key: string, meta: RequestMeta) {
    const type = input.action === 'INBOUND' || input.action === 'OUTBOUND' ? input.action : 'ADJUSTMENT';
    const label = { INBOUND: 'Nhập kho', OUTBOUND: 'Xuất kho', MARK_UNAVAILABLE: 'Chuyển sang không khả dụng', RESTORE: 'Khôi phục hàng khả dụng' }[input.action];
    const note = `${label}: ${input.quantity}. ${input.reason}`;
    await this.db.query(`INSERT INTO inventory_movements(sku_id,warehouse_id,movement_type,quantity_delta,reference_type,reference_id,idempotency_key,note,created_by)
      VALUES($1::bigint,$2::bigint,$3,$4,'INVENTORY',$5::bigint,$6,$7,$8::bigint)`, [row.internalSkuId, row.internalWarehouseId, type, total - row.totalQuantity,
      row.internalInventoryId, `seller-inventory:${sellerId}:${key}`, note, sellerId]);
    const eventId = randomUUID();
    const payload = JSON.stringify({ inventoryId: row.inventoryId, skuId: row.skuId, warehouseId: row.warehouseId, action: input.action, quantity: input.quantity, reason: input.reason,
      previous: { total: row.totalQuantity, unavailable: row.unavailableQuantity }, current: { total, unavailable } });
    await this.db.query(`INSERT INTO audit_logs(actor_user_id,action,entity_type,entity_id,ip_address,user_agent)
      VALUES($1::bigint,'INVENTORY.ADJUST','INVENTORY',$2,$3,$4)`, [sellerId, row.inventoryId, meta.ip, meta.userAgent]);
    await this.db.query(`INSERT INTO event_logs(event_id,event_type,aggregate_type,aggregate_id,operator_user_id,message,payload,trace_id,occurred_at)
      VALUES($1,'InventoryAdjusted','SKU',$2,$3::bigint,$4,$5,$6,CURRENT_TIMESTAMP AT TIME ZONE 'UTC')`, [eventId, row.skuId, sellerId, note, payload, meta.traceId]);
    await this.db.query(`INSERT INTO integration_outbox(event_id,event_type,aggregate_type,aggregate_id,payload,correlation_id)
      VALUES($1::uuid,'InventoryAdjusted','SKU',$2,$3,$4)`, [eventId, row.skuId, payload, meta.traceId]);
  }
  async save(sellerId: string, key: string, hash: string, result: InventoryItem) {
    await this.db.query(`INSERT INTO idempotency_records(idempotency_key,operation,request_hash,resource_type,resource_id,response_code,response_body,status,completed_at)
      VALUES($1,$2,$3,'INVENTORY',$4,200,$5,'COMPLETED',CURRENT_TIMESTAMP AT TIME ZONE 'UTC')`, [key, `INVENTORY.ADJUST:${sellerId}`, hash, result.inventoryId, JSON.stringify(result)]);
  }
}
export class PgSellerInventoryStore implements SellerInventoryStore {
  constructor(private pool: Pool) {}
  async overview(sellerId: string): Promise<InventoryOverview> {
    const { rows } = await this.pool.query<InventoryOverview>(`WITH owned_stock AS (
      SELECT s.sku_id,sum(i.total_quantity) AS total,sum(i.available_quantity) AS available,
        sum(i.reserved_quantity) AS reserved,sum(i.unavailable_quantity) AS unavailable
      ${joins} WHERE ${owned} GROUP BY s.sku_id)
      SELECT count(*)::int AS "skuCount",count(*) FILTER(WHERE available>0)::int AS "availableSkuCount",
        count(*) FILTER(WHERE available=0)::int AS "emptySkuCount",COALESCE(sum(total),0)::text AS "totalQuantity",
        COALESCE(sum(available),0)::text AS "availableQuantity",COALESCE(sum(reserved),0)::text AS "reservedQuantity",
        COALESCE(sum(unavailable),0)::text AS "unavailableQuantity" FROM owned_stock`, [sellerId]);
    return rows[0]!;
  }
  async transaction<T>(work: (tx: InventoryTx) => Promise<T>): Promise<T> {
    const db = await this.pool.connect();
    try {
      await db.query('BEGIN'); await db.query("SET LOCAL TIME ZONE 'UTC'");
      await db.query("SET LOCAL lock_timeout='5s'"); await db.query("SET LOCAL statement_timeout='15000ms'");
      const result = await work(new PgInventoryTx(db)); await db.query('COMMIT'); return result;
    } catch (e) { await db.query('ROLLBACK').catch(() => undefined); throw e; } finally { db.release(); }
  }
  async list(sellerId: string, query: InventoryQuery): Promise<InventoryPage> {
    const values = [sellerId, `%${query.q.replace(/[\\%_]/g, '\\$&')}%`, query.warehouseId ?? null, query.status];
    const where = `${owned} AND (p.product_name ILIKE $2 OR s.sku_code ILIKE $2 OR s.variant_name ILIKE $2)
      AND ($3::uuid IS NULL OR w.uuid=$3::uuid) AND ($4='ALL' OR ($4='AVAILABLE' AND i.available_quantity>0)
      OR ($4='OUT_OF_STOCK' AND i.available_quantity=0) OR ($4='RESERVED' AND i.reserved_quantity>0) OR ($4='UNAVAILABLE' AND i.unavailable_quantity>0))`;
    const aggregate = await this.pool.query<{ totalItems: number; totalQuantity: string; availableQuantity: string; reservedQuantity: string; unavailableQuantity: string }>(`SELECT count(*)::int AS "totalItems",
      COALESCE(sum(i.total_quantity),0)::text AS "totalQuantity",COALESCE(sum(i.available_quantity),0)::text AS "availableQuantity",
      COALESCE(sum(i.reserved_quantity),0)::text AS "reservedQuantity",COALESCE(sum(i.unavailable_quantity),0)::text AS "unavailableQuantity" ${joins} WHERE ${where}`, values);
    const { totalItems, ...summary } = aggregate.rows[0]!;
    const totalPages = Math.max(1, Math.ceil(totalItems / query.pageSize)), page = Math.min(query.page, totalPages);
    const { rows } = await this.pool.query<InventoryItem>(`SELECT ${columns} ${joins} WHERE ${where} ORDER BY p.product_name,s.sku_code,w.warehouse_code,i.inventory_id
      LIMIT $5 OFFSET $6`, [...values, query.pageSize, (page - 1) * query.pageSize]);
    return { items: rows, totalItems, summary, page, pageSize: query.pageSize, totalPages };
  }
  async detail(sellerId: string, id: string) {
    const { rows } = await this.pool.query<InventoryItem>(`SELECT ${columns} ${joins} WHERE ${owned} AND i.uuid=$2::uuid`, [sellerId, id]);
    return rows[0] ?? null;
  }
  async movements(sellerId: string, id: string, page: number, pageSize: number) {
    const row = await this.detail(sellerId, id); if (!row) return null;
    const where = `m.sku_id=(SELECT sku_id FROM product_skus WHERE uuid=$1::uuid) AND m.warehouse_id=(SELECT warehouse_id FROM warehouses WHERE uuid=$2::uuid)`;
    const values = [row.skuId, row.warehouseId];
    const count = await this.pool.query<{ count: number }>(`SELECT count(*)::int AS count FROM inventory_movements m WHERE ${where}`, values);
    const totalItems = count.rows[0]!.count, totalPages = Math.max(1, Math.ceil(totalItems / pageSize)); page = Math.min(page, totalPages);
    const { rows } = await this.pool.query<InventoryMovement>(`SELECT md5('inventory-movement:'||m.movement_id::text)::uuid::text AS "movementId",
      m.movement_type AS "movementType",m.quantity_delta AS "quantityDelta",m.note,m.reference_type AS "referenceType",
      to_char(m.created_at,'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') AS "createdAt" FROM inventory_movements m WHERE ${where}
      ORDER BY m.created_at DESC,m.movement_id DESC LIMIT $3 OFFSET $4`, [...values, pageSize, (page - 1) * pageSize]);
    return { items: rows, totalItems, totalPages, page, pageSize };
  }
  async options(sellerId: string) {
    const { rows: warehouses } = await this.pool.query<{ warehouseId: string; warehouseName: string; warehouseCode: string }>(`SELECT DISTINCT w.uuid::text AS "warehouseId",w.warehouse_name AS "warehouseName",w.warehouse_code AS "warehouseCode"
      ${joins} WHERE ${owned} ORDER BY "warehouseName"`, [sellerId]);
    const { rows } = await this.pool.query<{ key: string; value: string }>(`SELECT config_key AS key,config_value AS value FROM system_configs
      WHERE config_key IN ('DEFAULT_WAREHOUSE_ID','FEATURE_MULTI_WAREHOUSE_ENABLED','INVENTORY_RESERVATION_TIMEOUT_MINUTES')`);
    const policy = new Map(rows.map(r => [r.key, r.value]));
    const minutes = Number(policy.get('INVENTORY_RESERVATION_TIMEOUT_MINUTES') ?? 30);
    let defaultWarehouseCode: string | null = null;
    try { const code: unknown = JSON.parse(policy.get('DEFAULT_WAREHOUSE_ID') ?? 'null'); if (typeof code === 'string') defaultWarehouseCode = code; } catch { /* Optional legacy configuration. */ }
    if (defaultWarehouseCode) {
      const active = await this.pool.query(`SELECT warehouse_id FROM warehouses WHERE warehouse_code=$1 AND status='ACTIVE'`, [defaultWarehouseCode]);
      if (!active.rowCount) defaultWarehouseCode = null;
    }
    return { warehouses, defaultWarehouseCode, multiWarehouseEnabled: policy.get('FEATURE_MULTI_WAREHOUSE_ENABLED') === 'true', reservationMinutes: Number.isInteger(minutes) && minutes > 0 ? minutes : 30 };
  }
}
