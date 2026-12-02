import { and, asc, desc, eq, gt, inArray, isNull, sql } from 'drizzle-orm';
import { randomUUID } from 'node:crypto';
import type { Pool, PoolClient } from 'pg';
import { createOrm, type OrmDatabase } from '../../db/orm.js';
import {
  auditLogs,
  eventLogs,
  idempotencyRecords,
  integrationOutbox,
  inventory,
  inventoryMovements,
  products,
  productSkus,
  systemConfigs,
  warehouses,
} from '../../db/schema.js';
import type { RequestMeta } from '../user/types/auth.js';
import type {
  AdjustInventoryInput,
  InventoryItem,
  InventoryMovement,
  InventoryOverview,
  InventoryPage,
  InventoryQuery,
  InventoryTx,
  LockedInventory,
  SellerInventoryStore,
} from './seller-inventory-types.js';

function selectInventoryColumns() {
  return {
    inventoryId: sql<string>`${inventory.uuid}::text`,
    skuId: sql<string>`${productSkus.uuid}::text`,
    skuCode: productSkus.skuCode,
    variantName: productSkus.variantName,
    skuStatus: productSkus.status,
    productId: sql<string>`${products.uuid}::text`,
    productName: products.productName,
    productStatus: products.status,
    imageUrl: sql<string | null>`(
      SELECT image_url FROM product_images pi
      WHERE pi.product_id = ${products.productId}
      ORDER BY is_primary DESC, sort_order, image_id
      LIMIT 1
    )`,
    warehouseId: sql<string>`${warehouses.uuid}::text`,
    warehouseCode: warehouses.warehouseCode,
    warehouseName: warehouses.warehouseName,
    warehouseStatus: warehouses.status,
    totalQuantity: inventory.totalQuantity,
    reservedQuantity: inventory.reservedQuantity,
    unavailableQuantity: inventory.unavailableQuantity,
    availableQuantity: inventory.availableQuantity,
    updatedAt: sql<string>`to_char(${inventory.updatedAt}, 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')`,
    version: sql<string>`md5(concat_ws(':', ${inventory.totalQuantity}, ${inventory.reservedQuantity}, ${inventory.unavailableQuantity}, ${inventory.updatedAt}::text))`,
  };
}

export class DrizzleInventoryTx implements InventoryTx {
  private readonly orm: OrmDatabase;

  constructor(private readonly db: PoolClient) {
    this.orm = createOrm(db);
  }

  async lock(key: string) {
    await this.orm.execute(sql`SELECT pg_advisory_xact_lock(hashtextextended(${key}, 0))`);
  }

  async prior(sellerId: string, key: string) {
    const rows = await this.orm
      .select({
        hash: idempotencyRecords.requestHash,
        body: idempotencyRecords.responseBody,
      })
      .from(idempotencyRecords)
      .where(
        and(
          eq(idempotencyRecords.operation, `INVENTORY.ADJUST:${sellerId}`),
          eq(idempotencyRecords.idempotencyKey, key),
          eq(idempotencyRecords.status, 'COMPLETED'),
        ),
      )
      .orderBy(desc(idempotencyRecords.idempotencyRecordId))
      .limit(1);
    return rows[0] && rows[0].body
      ? { hash: rows[0].hash, response: JSON.parse(rows[0].body) as InventoryItem }
      : null;
  }

  async find(sellerId: string, id: string, lock = false): Promise<LockedInventory | null> {
    const ownedWhere = and(
      eq(products.sellerId, sellerId),
      isNull(products.deletedAt),
      eq(inventory.uuid, id),
    );
    if (lock) {
      await this.orm
        .select({ productId: products.productId })
        .from(inventory)
        .innerJoin(productSkus, eq(productSkus.skuId, inventory.skuId))
        .innerJoin(products, eq(products.productId, productSkus.productId))
        .innerJoin(warehouses, eq(warehouses.warehouseId, inventory.warehouseId))
        .where(ownedWhere)
        .for('share', { of: products });
      await this.orm
        .select({ skuId: productSkus.skuId })
        .from(inventory)
        .innerJoin(productSkus, eq(productSkus.skuId, inventory.skuId))
        .innerJoin(products, eq(products.productId, productSkus.productId))
        .innerJoin(warehouses, eq(warehouses.warehouseId, inventory.warehouseId))
        .where(ownedWhere)
        .for('share', { of: productSkus });
      await this.orm
        .select({ warehouseId: warehouses.warehouseId })
        .from(inventory)
        .innerJoin(productSkus, eq(productSkus.skuId, inventory.skuId))
        .innerJoin(products, eq(products.productId, productSkus.productId))
        .innerJoin(warehouses, eq(warehouses.warehouseId, inventory.warehouseId))
        .where(ownedWhere)
        .for('share', { of: warehouses });
    }

    const baseQuery = this.orm
      .select({
        ...selectInventoryColumns(),
        internalInventoryId: sql<string>`${inventory.inventoryId}::text`,
        internalSkuId: sql<string>`${productSkus.skuId}::text`,
        internalWarehouseId: sql<string>`${warehouses.warehouseId}::text`,
      })
      .from(inventory)
      .innerJoin(productSkus, eq(productSkus.skuId, inventory.skuId))
      .innerJoin(products, eq(products.productId, productSkus.productId))
      .innerJoin(warehouses, eq(warehouses.warehouseId, inventory.warehouseId))
      .where(ownedWhere);

    const rows = lock ? await baseQuery.for('update', { of: inventory }) : await baseQuery;
    return (rows[0] as LockedInventory | undefined) ?? null;
  }

  async update(row: LockedInventory, total: number, unavailable: number) {
    await this.orm
      .update(inventory)
      .set({
        totalQuantity: total,
        unavailableQuantity: unavailable,
        updatedAt: sql`CURRENT_TIMESTAMP AT TIME ZONE 'UTC'`,
      })
      .where(eq(inventory.inventoryId, row.internalInventoryId));
  }

  async record(
    sellerId: string,
    row: LockedInventory,
    input: AdjustInventoryInput,
    total: number,
    unavailable: number,
    key: string,
    meta: RequestMeta,
  ) {
    const type =
      input.action === 'INBOUND' || input.action === 'OUTBOUND' ? input.action : 'ADJUSTMENT';
    const label = {
      INBOUND: 'Nhập kho',
      OUTBOUND: 'Xuất kho',
      MARK_UNAVAILABLE: 'Chuyển sang không khả dụng',
      RESTORE: 'Khôi phục hàng khả dụng',
    }[input.action];
    const note = `${label}: ${input.quantity}. ${input.reason}`;
    await this.orm.insert(inventoryMovements).values({
      skuId: row.internalSkuId,
      warehouseId: row.internalWarehouseId,
      movementType: type,
      quantityDelta: total - row.totalQuantity,
      referenceType: 'INVENTORY',
      referenceId: row.internalInventoryId,
      idempotencyKey: `seller-inventory:${sellerId}:${key}`,
      note,
      createdBy: sellerId,
    });
    const eventId = randomUUID();
    const payload = JSON.stringify({
      inventoryId: row.inventoryId,
      skuId: row.skuId,
      warehouseId: row.warehouseId,
      action: input.action,
      quantity: input.quantity,
      reason: input.reason,
      previous: { total: row.totalQuantity, unavailable: row.unavailableQuantity },
      current: { total, unavailable },
    });
    await this.orm.insert(auditLogs).values({
      actorUserId: sellerId,
      action: 'INVENTORY.ADJUST',
      entityType: 'INVENTORY',
      entityId: row.inventoryId,
      ipAddress: meta.ip,
      userAgent: meta.userAgent,
    });
    await this.orm.insert(eventLogs).values({
      eventId,
      eventType: 'InventoryAdjusted',
      aggregateType: 'SKU',
      aggregateId: row.skuId,
      operatorUserId: sellerId,
      message: note,
      payload,
      traceId: meta.traceId,
      occurredAt: sql`CURRENT_TIMESTAMP AT TIME ZONE 'UTC'`,
    });
    await this.orm.insert(integrationOutbox).values({
      eventId,
      eventType: 'InventoryAdjusted',
      aggregateType: 'SKU',
      aggregateId: row.skuId,
      payload,
      correlationId: meta.traceId,
    });
  }

  async save(sellerId: string, key: string, hash: string, result: InventoryItem) {
    await this.orm.insert(idempotencyRecords).values({
      idempotencyKey: key,
      operation: `INVENTORY.ADJUST:${sellerId}`,
      requestHash: hash,
      resourceType: 'INVENTORY',
      resourceId: result.inventoryId,
      responseCode: 200,
      responseBody: JSON.stringify(result),
      status: 'COMPLETED',
      completedAt: sql`CURRENT_TIMESTAMP AT TIME ZONE 'UTC'`,
    });
  }
}

export class DrizzleSellerInventoryStore implements SellerInventoryStore {
  private readonly orm: OrmDatabase;

  constructor(private readonly pool: Pool) {
    this.orm = createOrm(pool);
  }

  async overview(sellerId: string): Promise<InventoryOverview> {
    const res = await this.orm.execute<InventoryOverview & Record<string, unknown>>(sql`
      WITH owned_stock AS (
        SELECT s.sku_id,
          sum(i.total_quantity) AS total,
          sum(i.available_quantity) AS available,
          sum(i.reserved_quantity) AS reserved,
          sum(i.unavailable_quantity) AS unavailable
        FROM inventory i
        JOIN product_skus s ON s.sku_id = i.sku_id
        JOIN products p ON p.product_id = s.product_id
        JOIN warehouses w ON w.warehouse_id = i.warehouse_id
        WHERE p.seller_id = ${sellerId}::bigint AND p.deleted_at IS NULL
        GROUP BY s.sku_id
      )
      SELECT count(*)::int AS "skuCount",
        count(*) FILTER (WHERE available > 0)::int AS "availableSkuCount",
        count(*) FILTER (WHERE available = 0)::int AS "emptySkuCount",
        COALESCE(sum(total), 0)::text AS "totalQuantity",
        COALESCE(sum(available), 0)::text AS "availableQuantity",
        COALESCE(sum(reserved), 0)::text AS "reservedQuantity",
        COALESCE(sum(unavailable), 0)::text AS "unavailableQuantity"
      FROM owned_stock
    `);
    return res.rows[0]!;
  }

  async transaction<T>(work: (tx: InventoryTx) => Promise<T>): Promise<T> {
    const db = await this.pool.connect();
    try {
      await db.query('BEGIN');
      await db.query("SET LOCAL TIME ZONE 'UTC'");
      await db.query("SET LOCAL lock_timeout='5s'");
      await db.query("SET LOCAL statement_timeout='15000ms'");
      const result = await work(new DrizzleInventoryTx(db));
      await db.query('COMMIT');
      return result;
    } catch (e) {
      await db.query('ROLLBACK').catch(() => undefined);
      throw e;
    } finally {
      db.release();
    }
  }

  async list(sellerId: string, query: InventoryQuery): Promise<InventoryPage> {
    const searchPattern = `%${query.q.replace(/[\\%_]/g, '\\$&')}%`;
    const conditions = [
      eq(products.sellerId, sellerId),
      isNull(products.deletedAt),
      sql`(${products.productName} ILIKE ${searchPattern} OR ${productSkus.skuCode} ILIKE ${searchPattern} OR ${productSkus.variantName} ILIKE ${searchPattern})`,
    ];
    if (query.warehouseId) {
      conditions.push(eq(warehouses.uuid, query.warehouseId));
    }
    if (query.status === 'AVAILABLE') {
      conditions.push(gt(inventory.availableQuantity, 0));
    } else if (query.status === 'OUT_OF_STOCK') {
      conditions.push(eq(inventory.availableQuantity, 0));
    } else if (query.status === 'RESERVED') {
      conditions.push(gt(inventory.reservedQuantity, 0));
    } else if (query.status === 'UNAVAILABLE') {
      conditions.push(gt(inventory.unavailableQuantity, 0));
    }
    const whereExpr = and(...conditions);

    const aggregateRows = await this.orm
      .select({
        totalItems: sql<number>`count(*)::int`,
        totalQuantity: sql<string>`COALESCE(sum(${inventory.totalQuantity}), 0)::text`,
        availableQuantity: sql<string>`COALESCE(sum(${inventory.availableQuantity}), 0)::text`,
        reservedQuantity: sql<string>`COALESCE(sum(${inventory.reservedQuantity}), 0)::text`,
        unavailableQuantity: sql<string>`COALESCE(sum(${inventory.unavailableQuantity}), 0)::text`,
      })
      .from(inventory)
      .innerJoin(productSkus, eq(productSkus.skuId, inventory.skuId))
      .innerJoin(products, eq(products.productId, productSkus.productId))
      .innerJoin(warehouses, eq(warehouses.warehouseId, inventory.warehouseId))
      .where(whereExpr);

    const { totalItems, ...summary } = aggregateRows[0]!;
    const totalPages = Math.max(1, Math.ceil(totalItems / query.pageSize));
    const page = Math.min(query.page, totalPages);

    const rows = await this.orm
      .select(selectInventoryColumns())
      .from(inventory)
      .innerJoin(productSkus, eq(productSkus.skuId, inventory.skuId))
      .innerJoin(products, eq(products.productId, productSkus.productId))
      .innerJoin(warehouses, eq(warehouses.warehouseId, inventory.warehouseId))
      .where(whereExpr)
      .orderBy(
        asc(products.productName),
        asc(productSkus.skuCode),
        asc(warehouses.warehouseCode),
        asc(inventory.inventoryId),
      )
      .limit(query.pageSize)
      .offset((page - 1) * query.pageSize);

    return {
      items: rows as InventoryItem[],
      totalItems,
      summary,
      page,
      pageSize: query.pageSize,
      totalPages,
    };
  }

  async detail(sellerId: string, id: string) {
    const rows = await this.orm
      .select(selectInventoryColumns())
      .from(inventory)
      .innerJoin(productSkus, eq(productSkus.skuId, inventory.skuId))
      .innerJoin(products, eq(products.productId, productSkus.productId))
      .innerJoin(warehouses, eq(warehouses.warehouseId, inventory.warehouseId))
      .where(
        and(eq(products.sellerId, sellerId), isNull(products.deletedAt), eq(inventory.uuid, id)),
      );
    return (rows[0] as InventoryItem | undefined) ?? null;
  }

  async movements(sellerId: string, id: string, page: number, pageSize: number) {
    const row = await this.detail(sellerId, id);
    if (!row) return null;

    const whereExpr = and(
      sql`${inventoryMovements.skuId} = (SELECT sku_id FROM product_skus WHERE uuid = ${row.skuId}::uuid)`,
      sql`${inventoryMovements.warehouseId} = (SELECT warehouse_id FROM warehouses WHERE uuid = ${row.warehouseId}::uuid)`,
    );

    const countRows = await this.orm
      .select({ count: sql<number>`count(*)::int` })
      .from(inventoryMovements)
      .where(whereExpr);

    const totalItems = countRows[0]!.count;
    const totalPages = Math.max(1, Math.ceil(totalItems / pageSize));
    page = Math.min(page, totalPages);

    const rows = await this.orm
      .select({
        movementId: sql<string>`md5('inventory-movement:' || ${inventoryMovements.movementId}::text)::uuid::text`,
        movementType: inventoryMovements.movementType,
        quantityDelta: inventoryMovements.quantityDelta,
        note: inventoryMovements.note,
        referenceType: inventoryMovements.referenceType,
        createdAt: sql<string>`to_char(${inventoryMovements.createdAt}, 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')`,
      })
      .from(inventoryMovements)
      .where(whereExpr)
      .orderBy(desc(inventoryMovements.createdAt), desc(inventoryMovements.movementId))
      .limit(pageSize)
      .offset((page - 1) * pageSize);

    return { items: rows as InventoryMovement[], totalItems, totalPages, page, pageSize };
  }

  async options(sellerId: string) {
    const warehouseRows = await this.orm
      .selectDistinct({
        warehouseId: sql<string>`${warehouses.uuid}::text`,
        warehouseName: warehouses.warehouseName,
        warehouseCode: warehouses.warehouseCode,
      })
      .from(inventory)
      .innerJoin(productSkus, eq(productSkus.skuId, inventory.skuId))
      .innerJoin(products, eq(products.productId, productSkus.productId))
      .innerJoin(warehouses, eq(warehouses.warehouseId, inventory.warehouseId))
      .where(and(eq(products.sellerId, sellerId), isNull(products.deletedAt)))
      .orderBy(asc(warehouses.warehouseName));

    const configRows = await this.orm
      .select({ key: systemConfigs.configKey, value: systemConfigs.configValue })
      .from(systemConfigs)
      .where(
        inArray(systemConfigs.configKey, [
          'DEFAULT_WAREHOUSE_ID',
          'FEATURE_MULTI_WAREHOUSE_ENABLED',
          'INVENTORY_RESERVATION_TIMEOUT_MINUTES',
        ]),
      );
    const policy = new Map(configRows.map((r) => [r.key, r.value]));
    const minutes = Number(policy.get('INVENTORY_RESERVATION_TIMEOUT_MINUTES') ?? 30);
    let defaultWarehouseCode: string | null = null;
    try {
      const code: unknown = JSON.parse(policy.get('DEFAULT_WAREHOUSE_ID') ?? 'null');
      if (typeof code === 'string') defaultWarehouseCode = code;
    } catch {
      /* Optional legacy configuration. */
    }
    if (defaultWarehouseCode) {
      const active = await this.orm
        .select({ warehouseId: warehouses.warehouseId })
        .from(warehouses)
        .where(
          and(
            eq(warehouses.warehouseCode, defaultWarehouseCode),
            eq(warehouses.status, 'ACTIVE'),
          ),
        );
      if (active.length === 0) defaultWarehouseCode = null;
    }
    return {
      warehouses: warehouseRows,
      defaultWarehouseCode,
      multiWarehouseEnabled: policy.get('FEATURE_MULTI_WAREHOUSE_ENABLED') === 'true',
      reservationMinutes: Number.isInteger(minutes) && minutes > 0 ? minutes : 30,
    };
  }
}
