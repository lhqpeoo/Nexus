import type { Pool } from 'pg';
import { utcTimestamp } from '../../shared/utc-timestamp.js';
import { wholeVnd } from '../../shared/utils/numeric-parser.js';
import type { AdminOrderOverviewItemDto } from './admin-types.js';
import type { AdminOrderList, AdminOrderQuery } from './admin-order-types.js';

const joins = `JOIN users buyer ON buyer.user_id=o.buyer_id
  JOIN users seller ON seller.user_id=o.seller_id
  LEFT JOIN LATERAL (SELECT p.status,p.payment_method FROM payments p WHERE p.order_id=o.order_id
    ORDER BY (p.status IN ('SUCCEEDED','SUCCESS')) DESC,p.payment_id DESC LIMIT 1) pay ON true
  LEFT JOIN LATERAL (SELECT s.status FROM shipments s WHERE s.order_id=o.order_id
    AND s.status<>'CANCELLED' ORDER BY s.shipment_id DESC LIMIT 1) shipping ON true`;
const displayStatus = `CASE
  WHEN o.status IN ('SHIPPING','DELIVERING') AND shipping.status='RETURNED' THEN 'RETURNED'
  WHEN o.status IN ('SHIPPING','DELIVERING') AND shipping.status='FAILED' THEN 'DELIVERY_FAILED'
  WHEN o.status IN ('SHIPPING','DELIVERING') THEN 'SHIPPING'
  WHEN o.status='DELIVERED' THEN 'COMPLETED'
  WHEN o.status='REFUND_REQUESTED' THEN 'REFUND_PENDING'
  ELSE o.status END`;
const packing = ['PENDING_PAYMENT', 'PAID', 'PROCESSING', 'CONFIRMED', 'PAYMENT_FAILED', 'PAYMENT_REVIEW'];

export class AdminOrderRepository {
  constructor(private readonly pool: Pool) {}

  async itemImages(orderId: string) {
    const { rows } = await this.pool.query<{ orderItemId: string; imageUrl: string | null }>(
      `SELECT item.uuid::text AS "orderItemId",
        (SELECT image.image_url FROM product_images image WHERE image.product_id=item.product_id
         ORDER BY image.is_primary DESC NULLS LAST,image.sort_order,image.image_id LIMIT 1) AS "imageUrl"
       FROM order_items item JOIN orders o ON o.order_id=item.order_id WHERE o.uuid=$1::uuid`, [orderId]);
    return new Map(rows.map(row => [row.orderItemId, row.imageUrl]));
  }

  async owner(orderId: string) {
    const { rows } = await this.pool.query<{ sellerId: string; buyerName: string; buyerEmail: string; sellerName: string }>(
      `SELECT o.seller_id::text AS "sellerId",buyer.full_name AS "buyerName",
        buyer.email AS "buyerEmail",seller.full_name AS "sellerName"
       FROM orders o JOIN users buyer ON buyer.user_id=o.buyer_id
       JOIN users seller ON seller.user_id=o.seller_id WHERE o.uuid=$1::uuid`, [orderId]);
    return rows[0] ?? null;
  }

  async list(query: AdminOrderQuery): Promise<AdminOrderList> {
    const values: unknown[] = [];
    const filters: string[] = [];
    if (query.search) {
      values.push(`%${query.search.replace(/[\\%_]/g, '\\$&')}%`);
      const parameter = `$${values.length}`;
      filters.push(`(o.order_code ILIKE ${parameter} ESCAPE '\\'
        OR buyer.full_name ILIKE ${parameter} ESCAPE '\\'
        OR seller.full_name ILIKE ${parameter} ESCAPE '\\')`);
    }
    if (query.from) {
      values.push(`${query.from}T00:00:00+07:00`);
      filters.push(`o.created_at >= ($${values.length}::timestamptz AT TIME ZONE 'UTC')`);
    }
    if (query.to) {
      values.push(`${query.to}T00:00:00+07:00`);
      filters.push(`o.created_at < (($${values.length}::timestamptz + INTERVAL '1 day') AT TIME ZONE 'UTC')`);
    }
    const where = filters.length ? filters.join(' AND ') : 'true';
    const base = `WITH base AS (SELECT o.uuid::text AS "orderId",o.order_code AS "orderCode",
      buyer.full_name AS "buyerName",buyer.email AS "buyerEmail",seller.full_name AS "sellerName",
      o.source_type AS "sourceType",o.total_amount::text AS "totalAmount",o.shipping_fee::text AS "shippingFee",
      o.status,${displayStatus} AS "displayStatus",shipping.status AS "shipmentStatus",
      CASE WHEN pay.status='SUCCESS' THEN 'SUCCEEDED' ELSE COALESCE(pay.status,'UNKNOWN') END AS "paymentStatus",pay.payment_method AS "paymentMethod",
      to_jsonb(o)->>'created_at' AS "createdAt",o.created_at AS sort_time,o.order_id AS sort_id
      FROM orders o ${joins} WHERE ${where})`;
    const summaryResult = await this.pool.query<AdminOrderList['summary']>(`${base} SELECT
      count(*)::int AS "totalOrders",
      count(*) FILTER (WHERE "displayStatus"=ANY($${values.length + 1}::text[]))::int AS "pendingCount",
      count(*) FILTER (WHERE "displayStatus"='SHIPPING')::int AS "shippingCount",
      count(*) FILTER (WHERE "displayStatus"='COMPLETED')::int AS "completedCount",
      count(*) FILTER (WHERE "displayStatus"='CANCELLED')::int AS "cancelledCount",
      count(*) FILTER (WHERE "displayStatus"='REFUNDED')::int AS "refundedCount",
      count(*) FILTER (WHERE "displayStatus"='RETURNED')::int AS "returnedCount",
      count(*) FILTER (WHERE "displayStatus"='DELIVERY_FAILED')::int AS "deliveryFailedCount",
      count(*) FILTER (WHERE "displayStatus"='REFUND_PENDING')::int AS "refundPendingCount",
      COALESCE(sum("totalAmount"::numeric) FILTER (WHERE status NOT IN ('CANCELLED','REFUNDED')),0)::text AS "gmvTotal"
      FROM base`, [...values, packing]);
    let statusFilter = 'true';
    if (query.status && query.status !== 'ALL') {
      const statuses = query.status === 'PACKING' ? packing : [query.status];
      values.push(statuses);
      const field = ['PACKING', 'CANCELLED', 'REFUNDED', 'REFUND_PENDING', 'SHIPPING', 'COMPLETED', 'RETURNED', 'DELIVERY_FAILED'].includes(query.status)
        ? '"displayStatus"' : 'status';
      statusFilter = `${field}=ANY($${values.length}::text[])`;
    }
    const count = await this.pool.query<{ total: number }>(`${base} SELECT count(*)::int AS total FROM base WHERE ${statusFilter}`, values);
    const totalItems = count.rows[0]!.total;
    const page = Math.min(query.page, Math.max(1, Math.ceil(totalItems / query.pageSize)));
    const { rows } = await this.pool.query<AdminOrderOverviewItemDto>(`${base} SELECT "orderId","orderCode",
      "buyerName","buyerEmail","sellerName","sourceType","totalAmount","shippingFee",status,
      "displayStatus","shipmentStatus","paymentStatus","paymentMethod","createdAt"
      FROM base WHERE ${statusFilter} ORDER BY sort_time DESC,sort_id DESC
      LIMIT $${values.length + 1} OFFSET $${values.length + 2}`, [...values, query.pageSize, (page - 1) * query.pageSize]);
    const summary = summaryResult.rows[0]!;
    return { summary: { ...summary, gmvTotal: wholeVnd(summary.gmvTotal).toString() },
      items: rows.map(row => ({ ...row, totalAmount: wholeVnd(row.totalAmount).toString(),
        shippingFee: wholeVnd(row.shippingFee).toString(),createdAt: utcTimestamp(row.createdAt) })),
      page, pageSize: query.pageSize, totalItems };
  }
}
