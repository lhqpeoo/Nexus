import { and, asc, eq, gte, inArray, sql } from 'drizzle-orm';
import { randomUUID } from 'node:crypto';
import type { PoolClient } from 'pg';
import { createOrm, type OrmDatabase } from '../../db/orm.js';
import { utcTimestamp } from '../../shared/utc-timestamp.js';
import {
  eventLogs,
  integrationOutbox,
  inventory,
  inventoryAllocations,
  inventoryMovements,
  inventoryReservations,
  productSkus,
  systemConfigs,
  warehouses,
} from '../../db/schema.js';
import type {
  ReservableStock,
  StockLine,
  StockPolicy,
  StockReference,
  StockReservation,
} from './stock-reservation-types.js';

export class DrizzleStockReservationRepository {
  private readonly orm: OrmDatabase;

  constructor(private readonly db: PoolClient) {
    this.orm = createOrm(db);
  }

  async lock(ref: StockReference) {
    await this.orm.execute(
      sql`SELECT pg_advisory_xact_lock(hashtextextended(${`stock-ref:${ref.type}:${ref.id}`}, 0))`,
    );
  }

  async policy(): Promise<StockPolicy> {
    const rows = await this.orm
      .select({ key: systemConfigs.configKey, value: systemConfigs.configValue })
      .from(systemConfigs)
      .where(
        inArray(systemConfigs.configKey, [
          'INVENTORY_RESERVATION_TIMEOUT_MINUTES',
          'MAX_WAREHOUSES_PER_ORDER',
          'FEATURE_MULTI_WAREHOUSE_ENABLED',
          'DEFAULT_WAREHOUSE_ID',
        ]),
      );
    const config = new Map(rows.map((r) => [r.key, r.value]));
    const read = (key: string, fallback: unknown): unknown => {
      try {
        return JSON.parse(config.get(key) ?? JSON.stringify(fallback));
      } catch {
        throw new Error('Invalid inventory policy');
      }
    };
    const minutes = Number(read('INVENTORY_RESERVATION_TIMEOUT_MINUTES', 30));
    const maxWarehouses = Number(read('MAX_WAREHOUSES_PER_ORDER', 2));
    const defaultWarehouse = read('DEFAULT_WAREHOUSE_ID', 'WH_001');
    if (
      !Number.isInteger(minutes) ||
      minutes < 1 ||
      minutes > 1440 ||
      !Number.isInteger(maxWarehouses) ||
      maxWarehouses < 1 ||
      maxWarehouses > 20 ||
      typeof defaultWarehouse !== 'string'
    ) {
      throw new Error('Invalid inventory policy');
    }
    const nowRes = await this.orm.execute<{ now: Date | string }>(sql`SELECT clock_timestamp() AS now`);
    const now = new Date(utcTimestamp(nowRes.rows[0]!.now));
    return {
      minutes,
      maxWarehouses,
      defaultWarehouse,
      multiWarehouse: read('FEATURE_MULTI_WAREHOUSE_ENABLED', false) === true,
      now,
    };
  }

  async reservations(ref: StockReference): Promise<StockReservation[]> {
    const rows = await this.orm
      .select({
        reservationId: sql<string>`${inventoryReservations.reservationId}::text`,
        skuId: sql<string>`${inventoryReservations.skuId}::text`,
        warehouseId: sql<string>`${inventoryReservations.warehouseId}::text`,
        quantity: inventoryReservations.quantity,
        status: sql<StockReservation['status']>`${inventoryReservations.status}`,
        expiresAt: sql<Date | string>`${inventoryReservations.expiresAt} AT TIME ZONE 'UTC'`,
        skuUuid: sql<string>`${productSkus.uuid}::text`,
      })
      .from(inventoryReservations)
      .innerJoin(productSkus, eq(productSkus.skuId, inventoryReservations.skuId))
      .where(
        and(
          eq(inventoryReservations.referenceType, ref.type),
          eq(inventoryReservations.referenceId, ref.id),
          inArray(inventoryReservations.status, ['RESERVED', 'CONFIRMED', 'COMMITTED']),
        ),
      )
      .orderBy(
        asc(inventoryReservations.skuId),
        asc(inventoryReservations.warehouseId),
        asc(inventoryReservations.reservationId),
      )
      .for('update', { of: inventoryReservations });
    return rows.map((row) => ({
      ...row,
      expiresAt: new Date(utcTimestamp(row.expiresAt)),
    }));
  }

  async stocks(skuIds: string[], activeOnly = true): Promise<ReservableStock[]> {
    if (skuIds.length === 0) return [];
    const conditions = [inArray(inventory.skuId, skuIds)];
    if (activeOnly) {
      conditions.push(eq(warehouses.status, 'ACTIVE'));
    }
    const rows = await this.orm
      .select({
        inventoryId: sql<string>`${inventory.inventoryId}::text`,
        skuId: sql<string>`${inventory.skuId}::text`,
        skuUuid: sql<string>`${productSkus.uuid}::text`,
        warehouseId: sql<string>`${inventory.warehouseId}::text`,
        warehouseCode: warehouses.warehouseCode,
        available: inventory.availableQuantity,
        total: inventory.totalQuantity,
        reserved: inventory.reservedQuantity,
      })
      .from(inventory)
      .innerJoin(warehouses, eq(warehouses.warehouseId, inventory.warehouseId))
      .innerJoin(productSkus, eq(productSkus.skuId, inventory.skuId))
      .where(and(...conditions))
      .orderBy(asc(inventory.skuId), asc(inventory.warehouseId))
      .for('update', { of: inventory });
    return rows;
  }

  async insert(
    ref: StockReference,
    line: StockLine,
    stock: ReservableStock,
    quantity: number,
    expires: Date,
    confirmed: boolean,
  ) {
    const inserted = await this.orm
      .insert(inventoryReservations)
      .values({
        skuId: line.skuId,
        warehouseId: stock.warehouseId,
        quantity,
        referenceType: ref.type,
        referenceId: ref.id,
        status: confirmed ? 'CONFIRMED' : 'RESERVED',
        idempotencyKey: `hold:${randomUUID()}`,
        expiresAt: sql`${expires.toISOString()}::timestamptz AT TIME ZONE 'UTC'`,
      })
      .returning({ id: sql<string>`${inventoryReservations.reservationId}::text` });

    await this.orm
      .update(inventory)
      .set({
        reservedQuantity: sql`${inventory.reservedQuantity} + ${quantity}`,
        updatedAt: sql`CURRENT_TIMESTAMP AT TIME ZONE 'UTC'`,
      })
      .where(eq(inventory.inventoryId, stock.inventoryId));

    const reservationId = inserted[0]!.id;
    if (ref.type === 'ORDER' && line.orderItemId) {
      await this.allocate(ref.id, line.orderItemId, {
        reservationId,
        skuId: line.skuId,
        warehouseId: stock.warehouseId,
        quantity,
      });
    }
    return reservationId;
  }

  async allocate(
    orderId: string,
    orderItemId: string,
    row: Pick<StockReservation, 'reservationId' | 'skuId' | 'warehouseId' | 'quantity'>,
  ) {
    await this.orm.execute(sql`
      INSERT INTO inventory_allocations(order_id, order_item_id, sku_id, warehouse_id, reservation_id, quantity, status)
      SELECT ${orderId}::bigint, ${orderItemId}::bigint, ${row.skuId}::bigint, ${row.warehouseId}::bigint, ${row.reservationId}::bigint, ${row.quantity}, 'ALLOCATED'
      WHERE NOT EXISTS (
        SELECT 1 FROM inventory_allocations
        WHERE reservation_id = ${row.reservationId}::bigint AND order_item_id = ${orderItemId}::bigint
      )
    `);
  }

  async confirm(row: StockReservation) {
    await this.orm
      .update(inventoryReservations)
      .set({
        status: 'CONFIRMED',
        updatedAt: sql`CURRENT_TIMESTAMP AT TIME ZONE 'UTC'`,
      })
      .where(eq(inventoryReservations.reservationId, row.reservationId));
  }

  async auctionHours() {
    const rows = await this.orm
      .select({ value: systemConfigs.configValue })
      .from(systemConfigs)
      .where(eq(systemConfigs.configKey, 'AUCTION_PAYMENT_DEADLINE_HOURS'));
    const value = Number(rows[0]?.value ?? 24);
    if (!Number.isFinite(value) || value < 1 || value > 720) {
      throw new Error('Invalid auction payment deadline');
    }
    return value;
  }

  async extend(ref: StockReference, deadline: Date) {
    await this.orm
      .update(inventoryReservations)
      .set({
        expiresAt: sql`${deadline.toISOString()}::timestamptz AT TIME ZONE 'UTC'`,
        updatedAt: sql`CURRENT_TIMESTAMP AT TIME ZONE 'UTC'`,
      })
      .where(
        and(
          eq(inventoryReservations.referenceType, ref.type),
          eq(inventoryReservations.referenceId, ref.id),
          eq(inventoryReservations.status, 'RESERVED'),
        ),
      );
  }

  async transfer(row: StockReservation, orderId: string, deadline: Date) {
    await this.orm
      .update(inventoryReservations)
      .set({
        referenceType: 'ORDER',
        referenceId: orderId,
        expiresAt: sql`${deadline.toISOString()}::timestamptz AT TIME ZONE 'UTC'`,
        updatedAt: sql`CURRENT_TIMESTAMP AT TIME ZONE 'UTC'`,
      })
      .where(eq(inventoryReservations.reservationId, row.reservationId));
  }

  async finish(row: StockReservation, status: 'RELEASED' | 'EXPIRED' | 'COMMITTED') {
    const deductTotal = status === 'COMMITTED' ? row.quantity : 0;
    const updated = await this.orm
      .update(inventory)
      .set({
        reservedQuantity: sql`${inventory.reservedQuantity} - ${row.quantity}`,
        totalQuantity: sql`${inventory.totalQuantity} - ${deductTotal}`,
        updatedAt: sql`CURRENT_TIMESTAMP AT TIME ZONE 'UTC'`,
      })
      .where(
        and(
          eq(inventory.skuId, row.skuId),
          eq(inventory.warehouseId, row.warehouseId),
          gte(inventory.reservedQuantity, row.quantity),
        ),
      )
      .returning({ id: inventory.inventoryId });
    if (updated.length !== 1) throw new Error('Reserved stock mismatch');

    await this.orm
      .update(inventoryReservations)
      .set({
        status,
        updatedAt: sql`CURRENT_TIMESTAMP AT TIME ZONE 'UTC'`,
      })
      .where(eq(inventoryReservations.reservationId, row.reservationId));

    await this.orm
      .update(inventoryAllocations)
      .set({
        status: status === 'COMMITTED' ? 'SHIPPED' : 'RELEASED',
        updatedAt: sql`CURRENT_TIMESTAMP AT TIME ZONE 'UTC'`,
      })
      .where(
        and(
          eq(inventoryAllocations.reservationId, row.reservationId),
          eq(inventoryAllocations.status, 'ALLOCATED'),
        ),
      );
  }

  async record(
    ref: StockReference,
    row: Pick<StockReservation, 'skuId' | 'warehouseId' | 'quantity' | 'skuUuid'>,
    event: string,
    note: string,
    actor?: string,
  ) {
    const movement =
      event === 'InventoryCommitted' ? 'COMMIT' : event === 'InventoryReserved' ? 'RESERVE' : 'RELEASE';
    await this.orm.insert(inventoryMovements).values({
      skuId: row.skuId,
      warehouseId: row.warehouseId,
      movementType: movement,
      quantityDelta: event === 'InventoryCommitted' ? -row.quantity : 0,
      referenceType: ref.type,
      referenceId: ref.id,
      idempotencyKey: `movement:${randomUUID()}`,
      note: `${note} (${row.quantity})`.slice(0, 500),
      createdBy: actor ?? null,
    });
    const eventId = randomUUID();
    const payload = JSON.stringify({ skuId: row.skuUuid, quantity: row.quantity, referenceType: ref.type });
    await this.orm.insert(eventLogs).values({
      eventId,
      eventType: event,
      aggregateType: 'SKU',
      aggregateId: row.skuUuid,
      message: note,
      payload,
      occurredAt: sql`CURRENT_TIMESTAMP AT TIME ZONE 'UTC'`,
    });
    await this.orm.insert(integrationOutbox).values({
      eventId,
      eventType: event,
      aggregateType: 'SKU',
      aggregateId: row.skuUuid,
      payload,
    });
  }
}
