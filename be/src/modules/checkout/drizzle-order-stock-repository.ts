import { and, eq, sql } from 'drizzle-orm';
import { randomUUID } from 'node:crypto';
import type { Pool, PoolClient } from 'pg';
import { createOrm, type OrmDatabase } from '../../db/orm.js';
import {
  auditLogs,
  eventLogs,
  idempotencyRecords,
  integrationOutbox,
  orders,
  orderStatusHistory,
  payments,
} from '../../db/schema.js';
import type { StockOrderRow } from './order-stock-repository.js';
import type { FulfillmentOrder, FulfillmentOrderPage } from './order-stock-types.js';

const legacyReadySql = sql`
  o.status = 'DELIVERING'
  AND EXISTS(SELECT 1 FROM shipments s WHERE s.order_id = o.order_id AND s.status IN ('READY_FOR_PICKUP', 'CANCELLED'))
  AND NOT EXISTS(SELECT 1 FROM shipments s WHERE s.order_id = o.order_id AND s.status NOT IN ('READY_FOR_PICKUP', 'CANCELLED'))
  AND EXISTS(SELECT 1 FROM payments p WHERE p.order_id = o.order_id AND (p.status = 'SUCCEEDED' OR (p.payment_method = 'COD' AND p.status = 'PENDING')))
`;

export class DrizzleOrderStockRepository {
  private readonly orm: OrmDatabase;

  constructor(private readonly pool: Pool) {
    this.orm = createOrm(pool);
  }

  async transaction<T>(work: (db: PoolClient) => Promise<T>) {
    const db = await this.pool.connect();
    try {
      await db.query('BEGIN');
      await db.query("SET LOCAL TIME ZONE 'UTC'");
      await db.query("SET LOCAL lock_timeout='5s'");
      await db.query("SET LOCAL statement_timeout='15000ms'");
      const result = await work(db);
      await db.query('COMMIT');
      return result;
    } catch (e) {
      await db.query('ROLLBACK').catch(() => undefined);
      throw e;
    } finally {
      db.release();
    }
  }

  async prior(db: PoolClient, operation: string, key: string) {
    const txOrm = createOrm(db);
    await txOrm.execute(
      sql`SELECT pg_advisory_xact_lock(hashtextextended(${`${operation}:${key}`}, 0))`,
    );
    const rows = await txOrm
      .select({
        hash: idempotencyRecords.requestHash,
        body: sql<string>`${idempotencyRecords.responseBody}`,
      })
      .from(idempotencyRecords)
      .where(
        and(
          eq(idempotencyRecords.operation, operation),
          eq(idempotencyRecords.idempotencyKey, key),
          eq(idempotencyRecords.status, 'COMPLETED'),
        ),
      )
      .limit(1);
    return rows[0] ?? null;
  }

  async save(
    db: PoolClient,
    operation: string,
    key: string,
    hash: string,
    result: { orderId: string; status: string },
  ) {
    const txOrm = createOrm(db);
    await txOrm.insert(idempotencyRecords).values({
      idempotencyKey: key,
      operation,
      requestHash: hash,
      resourceType: 'ORDER',
      resourceId: result.orderId,
      responseCode: 200,
      responseBody: JSON.stringify(result),
      status: 'COMPLETED',
      completedAt: sql`CURRENT_TIMESTAMP`,
    });
  }

  async closePendingPayments(
    db: PoolClient,
    orderId: string,
    status: 'CANCELLED' | 'EXPIRED',
  ) {
    const txOrm = createOrm(db);
    await txOrm
      .update(payments)
      .set({
        status,
        updatedAt: sql`CURRENT_TIMESTAMP`,
      })
      .where(and(eq(payments.orderId, orderId), eq(payments.status, 'PENDING')));
  }

  async queue(sellerId: string, page: number): Promise<FulfillmentOrderPage> {
    const whereClause = sql`
      o.seller_id = ${sellerId}::bigint
      AND (
        o.status = 'PAID'
        OR (o.status = 'PROCESSING' AND EXISTS(SELECT 1 FROM payments p WHERE p.order_id = o.order_id AND p.payment_method = 'COD'))
        OR (${legacyReadySql})
      )
      AND EXISTS(SELECT 1 FROM inventory_reservations r WHERE r.reference_type = 'ORDER' AND r.reference_id = o.order_id AND r.status = 'CONFIRMED')
    `;
    const countRes = await this.orm.execute<{ count: number }>(
      sql`SELECT count(*)::int AS count FROM orders o WHERE ${whereClause}`,
    );
    const totalItems = countRes.rows[0]!.count;
    const totalPages = Math.max(1, Math.ceil(totalItems / 10));
    page = Math.min(page, totalPages);
    const offset = (page - 1) * 10;

    const rowsRes = await this.orm.execute<FulfillmentOrder & Record<string, unknown>>(sql`
      SELECT o.uuid::text AS "orderId", o.order_code AS "orderCode", o.status,
        (SELECT payment_method FROM payments WHERE order_id = o.order_id ORDER BY payment_id DESC LIMIT 1) AS "paymentMethod",
        to_char(o.created_at, 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') AS "createdAt",
        md5(o.status || ':' || o.updated_at::text) AS version,
        (SELECT jsonb_agg(jsonb_build_object('productName', oi.product_name_snapshot, 'skuCode', oi.sku_code_snapshot, 'quantity', oi.quantity) ORDER BY oi.order_item_id) FROM order_items oi WHERE oi.order_id = o.order_id) AS items
      FROM orders o
      WHERE ${whereClause}
      ORDER BY o.created_at, o.order_id
      LIMIT 10 OFFSET ${offset}
    `);
    return { items: rowsRes.rows, totalItems, totalPages, page };
  }

  async order(
    db: PoolClient,
    id: string,
    actorId: string,
    kind: 'SELLER' | 'BUYER',
  ): Promise<StockOrderRow | null> {
    const txOrm = createOrm(db);
    const ownerFilter =
      kind === 'SELLER' ? sql`o.seller_id = ${actorId}::bigint` : sql`o.buyer_id = ${actorId}::bigint`;
    const res = await txOrm.execute<StockOrderRow & Record<string, unknown>>(sql`
      SELECT o.order_id::text AS id, o.uuid::text AS "orderId", o.status,
        o.buyer_id::text AS "buyerId", o.seller_id::text AS "sellerId",
        (SELECT payment_method FROM payments WHERE order_id = o.order_id ORDER BY payment_id DESC LIMIT 1) AS method,
        md5(o.status || ':' || o.updated_at::text) AS version,
        (${legacyReadySql}) AS "legacyReady"
      FROM orders o
      WHERE ${ownerFilter} AND (o.uuid::text = ${id} OR o.order_id::text = ${id})
      FOR UPDATE OF o
    `);
    return res.rows[0] ?? null;
  }

  async transition(
    db: PoolClient,
    order: StockOrderRow,
    next: string,
    note: string,
    actor?: string,
  ) {
    const txOrm = createOrm(db);
    await txOrm
      .update(orders)
      .set({
        status: next,
        updatedAt: sql`CURRENT_TIMESTAMP`,
      })
      .where(eq(orders.orderId, order.id));

    await txOrm.insert(orderStatusHistory).values({
      orderId: order.id,
      oldStatus: order.status,
      newStatus: next,
      note: note.slice(0, 500),
      changedBy: actor ?? null,
    });

    const eventType = next === 'CANCELLED' ? 'OrderCancelled' : 'OrderStatusChanged';
    const eventId = randomUUID();
    const payload = JSON.stringify({ orderId: order.orderId, status: next });

    await txOrm.insert(eventLogs).values({
      eventId,
      eventType,
      aggregateType: 'ORDER',
      aggregateId: order.orderId,
      message: note,
      payload,
      occurredAt: sql`CURRENT_TIMESTAMP`,
    });

    await txOrm.insert(integrationOutbox).values({
      eventId,
      eventType,
      aggregateType: 'ORDER',
      aggregateId: order.orderId,
      payload,
    });

    await txOrm.insert(auditLogs).values({
      actorUserId: actor ?? null,
      action: next === 'CANCELLED' ? 'ORDER.CANCEL' : 'INVENTORY.DISPATCH',
      entityType: 'ORDER',
      entityId: order.orderId,
      newValues: payload,
    });
  }

  async completeHold(db: PoolClient, orderId: string) {
    const txOrm = createOrm(db);
    const res = await txOrm.execute<{ valid: boolean }>(sql`
      WITH expected AS (
        SELECT sku_id, sum(quantity) AS quantity
        FROM order_items
        WHERE order_id = ${orderId}::bigint
        GROUP BY sku_id
      ),
      held AS (
        SELECT sku_id, sum(quantity) AS quantity
        FROM inventory_reservations
        WHERE reference_type = 'ORDER'
          AND reference_id = ${orderId}::bigint
          AND status = 'CONFIRMED'
        GROUP BY sku_id
      )
      SELECT EXISTS(SELECT 1 FROM expected)
        AND NOT EXISTS(
          SELECT 1 FROM expected e
          FULL JOIN held h ON h.sku_id = e.sku_id
          WHERE e.quantity IS DISTINCT FROM h.quantity
        ) AS valid
    `);
    return res.rows[0]!.valid;
  }

  async expireCandidates(db: PoolClient, limit: number) {
    const txOrm = createOrm(db);
    const res = await txOrm.execute<StockOrderRow & Record<string, unknown>>(sql`
      SELECT o.order_id::text AS id, o.uuid::text AS "orderId", o.status,
        o.buyer_id::text AS "buyerId", o.seller_id::text AS "sellerId",
        '' AS method, '' AS version
      FROM orders o
      WHERE o.status = 'PENDING_PAYMENT'
        AND (
          EXISTS(
            SELECT 1 FROM inventory_reservations r
            WHERE r.reference_type = 'ORDER'
              AND r.reference_id = o.order_id
              AND r.status = 'RESERVED'
              AND r.expires_at <= clock_timestamp() AT TIME ZONE 'UTC'
          )
          OR EXISTS(
            SELECT 1 FROM auction_settlements s
            WHERE s.order_id = o.order_id
              AND s.status = 'PAYMENT_TIMEOUT'
          )
        )
      ORDER BY o.order_id
      LIMIT ${limit}
      FOR UPDATE OF o SKIP LOCKED
    `);
    return res.rows;
  }
}
