import type { Pool } from 'pg';
import { buyerConfirmedAtSql } from './buyer-order-receipt.js';
import type { BuyerOrderPage, BuyerOrderPageQuery, CheckoutOrder } from './checkout-types.js';

const pageSize = 10;

export async function listBuyerOrderPage(
  pool: Pool,
  userId: string,
  query: BuyerOrderPageQuery,
  loadOrders: (ids: string[]) => Promise<CheckoutOrder[]>,
): Promise<BuyerOrderPage> {
  const days = query.period === '30_DAYS' ? 30 : query.period === '90_DAYS' ? 90 : null;
  const direction = query.sort === 'OLDEST' ? 'ASC' : 'DESC';
  const result = await pool.query<{
    ids: string[]; page: number; total: number; counts: BuyerOrderPage['counts'];
  }>(`
    WITH buyer_orders AS (
      SELECT o.order_id, o.order_code, o.created_at,
        CASE
          WHEN o.status IN ('PENDING_PAYMENT','PAID','PROCESSING','PAYMENT_FAILED','PAYMENT_REVIEW') THEN 'PACKING'
          WHEN o.status IN ('COMPLETED','DELIVERED') THEN 'COMPLETED'
          WHEN o.status = 'CANCELLED' THEN 'CANCELLED'
          WHEN o.status IN ('SHIPPING','DELIVERING') AND COALESCE((
            SELECT s.status FROM public.shipments s WHERE s.order_id = o.order_id AND s.status <> 'CANCELLED'
            ORDER BY s.shipment_id DESC LIMIT 1
          ), '') NOT IN ('RETURNED','FAILED') THEN 'SHIPPING'
        END AS bucket,
        CASE WHEN o.status IN ('COMPLETED','DELIVERED') THEN
          ${buyerConfirmedAtSql} IS NOT NULL OR EXISTS (
            SELECT 1 FROM public.ratings r WHERE r.order_id = o.order_id
              AND r.rater_id = o.buyer_id AND COALESCE(r.status, 'ACTIVE') <> 'DELETED'
          )
        ELSE false END AS can_rate
      FROM public.orders o WHERE o.buyer_id = $1::bigint
    ), totals AS (
      SELECT jsonb_build_object(
        'ALL', COUNT(*),
        'PACKING', COUNT(*) FILTER (WHERE bucket = 'PACKING'),
        'SHIPPING', COUNT(*) FILTER (WHERE bucket = 'SHIPPING'),
        'COMPLETED', COUNT(*) FILTER (WHERE bucket = 'COMPLETED'),
        'RATING', COUNT(*) FILTER (WHERE can_rate),
        'CANCELLED', COUNT(*) FILTER (WHERE bucket = 'CANCELLED')
      ) AS counts FROM buyer_orders
    ), filtered AS (
      SELECT b.order_id, b.created_at FROM buyer_orders b
      WHERE ($2 = 'ALL' OR b.bucket = $2 OR ($2 = 'RATING' AND b.can_rate))
        AND ($3::int IS NULL OR b.created_at >= (CURRENT_TIMESTAMP AT TIME ZONE 'UTC') - $3::int * INTERVAL '1 day')
        AND ($4 = '' OR strpos(lower(b.order_code), lower($4)) > 0 OR EXISTS (
          SELECT 1 FROM public.order_items i WHERE i.order_id = b.order_id
            AND strpos(lower(i.product_name_snapshot), lower($4)) > 0
        ))
    ), paging AS (
      SELECT COUNT(*)::int AS total,
        LEAST($5::int, GREATEST(1, CEIL(COUNT(*)::numeric / $6::int)::int)) AS page
      FROM filtered
    )
    SELECT paging.page, paging.total, totals.counts, ARRAY(
      SELECT order_id::text FROM filtered ORDER BY created_at ${direction}, order_id ${direction}
      LIMIT $6::int OFFSET (SELECT (page - 1) * $6::int FROM paging)
    ) AS ids
    FROM paging CROSS JOIN totals`, [userId, query.status, days, query.search, query.page, pageSize]);

  const { ids, counts, total, page } = result.rows[0]!;
  const orders = ids.length ? await loadOrders(ids) : [];
  const byId = new Map(orders.map(order => [order.orderId, order]));
  const items = ids.flatMap(id => {
    const order = byId.get(id);
    return order ? [order] : [];
  });
  return { items, counts, total, page, pageSize };
}
