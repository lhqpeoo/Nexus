import { and, eq, sql } from 'drizzle-orm';
import { randomUUID } from 'node:crypto';
import type { Pool, PoolClient } from 'pg';
import { createOrm, type OrmDatabase } from '../../db/orm.js';
import {
  auditLogs,
  eventLogs,
  integrationOutbox,
  orders,
  orderStatusHistory,
  payments,
} from '../../db/schema.js';
import type {
  SellerOrderDetail,
  SellerOrderQuery,
  SellerOrderState,
  SellerOrderStore,
  SellerOrderSummary,
} from './seller-order-types.js';

const paymentJoin = sql`
  LEFT JOIN LATERAL (
    SELECT p.status, p.payment_method
    FROM payments p
    WHERE p.order_id = o.order_id
    ORDER BY (p.status = 'SUCCEEDED') DESC, p.payment_id DESC
    LIMIT 1
  ) pay ON true
`;

const shipmentJoin = sql`
  LEFT JOIN LATERAL (
    SELECT jsonb_build_object(
      'shipmentId', s.uuid::text,
      'trackingNumber', s.tracking_number,
      'carrierCode', s.carrier_code,
      'status', s.status,
      'updatedAt', to_char(s.updated_at, 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')
    ) AS data
    FROM shipments s
    WHERE s.order_id = o.order_id
    ORDER BY (s.status <> 'CANCELLED') DESC, s.shipment_id DESC
    LIMIT 1
  ) shipping ON true
`;

const summaryColumns = sql`
  o.uuid::text AS "orderId", o.order_code AS "orderCode", o.source_type AS "sourceType", o.status,
  to_char(o.created_at, 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') AS "createdAt",
  COALESCE(pay.status, 'UNKNOWN') AS "paymentStatus",
  pay.payment_method AS "paymentMethod",
  o.subtotal::text, o.discount_amount::text AS "discountAmount", o.tax_amount::text AS "taxAmount",
  o.shipping_fee::text AS "shippingFee", o.total_amount::text AS "totalAmount",
  o.shipping_recipient AS "recipientName",
  md5(o.status || ':' || o.updated_at::text) AS version,
  shipping.data AS shipment
`;

export class DrizzleSellerOrderStore implements SellerOrderStore {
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
      await db.query("SET LOCAL statement_timeout='15s'");
      const result = await work(db);
      await db.query('COMMIT');
      return result;
    } catch (error) {
      await db.query('ROLLBACK').catch(() => undefined);
      throw error;
    } finally {
      db.release();
    }
  }

  async list(sellerId: string, query: SellerOrderQuery) {
    const conditions = [sql`o.seller_id = ${sellerId}::bigint`];
    if (query.q) {
      const pattern = `%${query.q.replace(/[\\%_]/g, '\\$&')}%`;
      conditions.push(sql`o.order_code ILIKE ${pattern} ESCAPE '\\'`);
    }
    if (query.status) conditions.push(sql`o.status = ${query.status}`);
    if (query.paymentStatus) conditions.push(sql`pay.status = ${query.paymentStatus}`);
    if (query.from) conditions.push(sql`o.created_at >= ${query.from}::date`);
    if (query.to) conditions.push(sql`o.created_at < ${query.to}::date + INTERVAL '1 day'`);
    const filter = sql.join(conditions, sql` AND `);

    const countRes = await this.orm.execute<{ count: number }>(
      sql`SELECT count(*)::int AS count FROM orders o ${paymentJoin} WHERE ${filter}`,
    );
    const totalItems = countRes.rows[0]!.count;
    const totalPages = Math.max(1, Math.ceil(totalItems / query.pageSize));
    const page = Math.min(query.page, totalPages);
    const offset = (page - 1) * query.pageSize;

    const result = await this.orm.execute<SellerOrderSummary & Record<string, unknown>>(sql`
      SELECT ${summaryColumns}
      FROM orders o ${paymentJoin} ${shipmentJoin}
      WHERE ${filter}
      ORDER BY o.created_at DESC, o.order_id DESC
      LIMIT ${query.pageSize} OFFSET ${offset}
    `);

    return { items: result.rows, totalItems, totalPages, page, pageSize: query.pageSize };
  }

  async detail(sellerId: string, id: string): Promise<SellerOrderDetail | null> {
    const result = await this.orm.execute<
      SellerOrderDetail & { address: unknown } & Record<string, unknown>
    >(sql`
      SELECT ${summaryColumns},
        o.shipping_phone AS "recipientPhone",
        o.shipping_address_snapshot AS address,
        o.cancel_reason AS "cancelReason",
        to_char(o.cancelled_at, 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') AS "cancelledAt",
        COALESCE((
          SELECT jsonb_agg(jsonb_build_object(
            'orderItemId', i.uuid::text,
            'productName', i.product_name_snapshot,
            'skuCode', i.sku_code_snapshot,
            'quantity', i.quantity,
            'unitPrice', i.unit_price::text,
            'lineSubtotal', i.line_subtotal::text
          ) ORDER BY i.order_item_id)
          FROM order_items i WHERE i.order_id = o.order_id
        ), '[]'::jsonb) AS items,
        COALESCE((
          SELECT jsonb_agg(jsonb_build_object(
            'oldStatus', h.old_status,
            'newStatus', h.new_status,
            'note', h.note,
            'createdAt', to_char(h.created_at, 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')
          ) ORDER BY h.created_at, h.history_id)
          FROM order_status_history h WHERE h.order_id = o.order_id
        ), '[]'::jsonb) AS history,
        COALESCE((
          SELECT jsonb_agg(jsonb_build_object(
            'shipmentId', s.uuid::text,
            'trackingNumber', s.tracking_number,
            'carrierCode', s.carrier_code,
            'status', s.status,
            'updatedAt', to_char(s.updated_at, 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')
          ) ORDER BY s.shipment_id DESC)
          FROM shipments s WHERE s.order_id = o.order_id
        ), '[]'::jsonb) AS shipments
      FROM orders o ${paymentJoin} ${shipmentJoin}
      WHERE o.seller_id = ${sellerId}::bigint AND o.uuid = ${id}::uuid
    `);
    const row = result.rows[0];
    if (!row) return null;
    let snapshot: unknown = row.address;
    if (typeof snapshot === 'string') {
      try {
        snapshot = JSON.parse(snapshot);
      } catch {
        snapshot = null;
      }
    }
    const source =
      snapshot && typeof snapshot === 'object' && !Array.isArray(snapshot)
        ? (snapshot as Record<string, unknown>)
        : null;
    const address = source
      ? Object.fromEntries(
          ['addressLine', 'ward', 'district', 'province', 'postalCode', 'country']
            .filter((key) => typeof source[key] === 'string')
            .map((key) => [key, source[key]]),
        )
      : null;
    return { ...row, address };
  }

  async state(sellerId: string, id: string, db?: PoolClient) {
    const targetOrm = db ? createOrm(db) : this.orm;
    const lockClause = db ? sql`FOR UPDATE OF o` : sql``;
    const result = await targetOrm.execute<SellerOrderState & Record<string, unknown>>(sql`
      SELECT o.order_id::text AS id, o.uuid::text AS "orderId", o.status,
        pay.payment_method AS method, md5(o.status || ':' || o.updated_at::text) AS version,
        EXISTS(SELECT 1 FROM payments p WHERE p.order_id = o.order_id AND p.status = 'SUCCEEDED') AS "hasPaid",
        EXISTS(SELECT 1 FROM shipments s WHERE s.order_id = o.order_id AND s.status <> 'CANCELLED') AS "hasShipment",
        EXISTS(SELECT 1 FROM inventory_reservations r WHERE r.reference_type = 'ORDER' AND r.reference_id = o.order_id AND r.status = 'COMMITTED') AS "hasCommitted",
        (EXISTS(SELECT 1 FROM order_items WHERE order_id = o.order_id) AND NOT EXISTS (
          SELECT 1 FROM (SELECT sku_id, sum(quantity) AS qty FROM order_items WHERE order_id = o.order_id GROUP BY sku_id) expected
          FULL JOIN (SELECT sku_id, sum(quantity) AS qty FROM inventory_reservations WHERE reference_type = 'ORDER' AND reference_id = o.order_id AND status = 'CONFIRMED' GROUP BY sku_id) held USING(sku_id)
          WHERE expected.qty IS DISTINCT FROM held.qty
        )) AS "completeHold"
      FROM orders o ${paymentJoin}
      WHERE o.seller_id = ${sellerId}::bigint AND o.uuid = ${id}::uuid
      ${lockClause}
    `);
    return result.rows[0] ?? null;
  }

  async cancel(
    db: PoolClient,
    order: SellerOrderState,
    sellerId: string,
    reason: string,
    traceId: string,
  ) {
    const txOrm = createOrm(db);
    await txOrm
      .update(orders)
      .set({
        status: 'CANCELLED',
        cancelledAt: sql`CURRENT_TIMESTAMP`,
        cancelReason: reason,
        updatedAt: sql`CURRENT_TIMESTAMP`,
      })
      .where(eq(orders.orderId, order.id));

    await txOrm
      .update(payments)
      .set({
        status: 'CANCELLED',
        updatedAt: sql`CURRENT_TIMESTAMP`,
      })
      .where(and(eq(payments.orderId, order.id), eq(payments.status, 'PENDING')));

    await txOrm.insert(orderStatusHistory).values({
      orderId: order.id,
      oldStatus: order.status,
      newStatus: 'CANCELLED',
      changedBy: sellerId,
      note: reason,
    });

    const eventId = randomUUID();
    const payload = JSON.stringify({
      orderId: order.orderId,
      status: 'CANCELLED',
      reason,
      traceId,
    });

    await txOrm.insert(auditLogs).values({
      actorUserId: sellerId,
      action: 'ORDER.CANCEL',
      entityType: 'ORDER',
      entityId: order.orderId,
      oldValues: JSON.stringify({ status: order.status }),
      newValues: payload,
    });

    await txOrm.insert(eventLogs).values({
      eventId,
      eventType: 'OrderCancelled',
      aggregateType: 'ORDER',
      aggregateId: order.orderId,
      message: reason,
      payload,
      occurredAt: sql`CURRENT_TIMESTAMP`,
    });

    await txOrm.insert(integrationOutbox).values({
      eventId,
      eventType: 'OrderCancelled',
      aggregateType: 'ORDER',
      aggregateId: order.orderId,
      payload,
    });
  }
}
