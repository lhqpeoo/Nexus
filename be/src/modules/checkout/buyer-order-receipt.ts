import type { Pool } from 'pg';
import { AppError } from '../../shared/errors.js';
import { utcTimestamp } from '../../shared/utc-timestamp.js';

const receiptNote = 'Người mua đã xác nhận nhận hàng.';

// The confirmation is recorded in order history without changing fulfillment status.
export const buyerConfirmedAtSql = `(SELECT MAX(h.created_at)::text FROM public.order_status_history h
  WHERE h.order_id = o.order_id AND h.changed_by = o.buyer_id
    AND h.old_status = h.new_status AND h.new_status IN ('DELIVERED', 'COMPLETED')
    AND h.note = '${receiptNote}')`;

export const buyerReceiptBlockedSql = `EXISTS (
  SELECT 1 FROM public.support_requests r
  WHERE r.order_id = o.order_id AND r.requester_id = o.buyer_id
    AND (r.status <> 'RESOLVED' OR r.allow_receipt_confirmation IS DISTINCT FROM TRUE)
)`;

export const buyerRatingScoreSql = `(SELECT r.score::int FROM public.ratings r
  WHERE r.order_id = o.order_id AND r.rater_id = o.buyer_id
  ORDER BY r.rating_id DESC LIMIT 1)`;

export const buyerOrderRatingJoin = `LEFT JOIN LATERAL (
  SELECT r.score::int AS buyer_rating_score, r.comment AS buyer_rating_comment,
    ARRAY(SELECT i.uuid::text FROM public.order_rating_images i
      WHERE i.rating_id = r.rating_id ORDER BY i.position) AS buyer_rating_image_ids
  FROM public.ratings r
  WHERE r.order_id = o.order_id AND r.rater_id = o.buyer_id
    AND COALESCE(r.status, 'ACTIVE') <> 'DELETED'
  ORDER BY r.rating_id DESC LIMIT 1
) buyer_rating ON true`;

export async function confirmBuyerOrderReceipt(pool: Pool, buyerId: string, orderId: string) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await client.query("SET LOCAL TIME ZONE 'UTC'");
    const { rows: [order] } = await client.query<{ id: string; status: string }>(
      `SELECT o.order_id::text AS id, o.status FROM public.orders o
       WHERE o.buyer_id = $1::bigint AND (o.order_id::text = $2 OR o.uuid::text = $2) FOR UPDATE`,
      [buyerId, orderId],
    );
    if (!order) throw new AppError(404, 'ORDER_NOT_FOUND', 'Không tìm thấy đơn hàng của bạn.');
    if (!['DELIVERED', 'COMPLETED'].includes(order.status)) {
      throw new AppError(409, 'ORDER_NOT_DELIVERED', 'Chỉ xác nhận nhận hàng khi đơn đã giao.');
    }
    const { rows: [receipt] } = await client.query<{ confirmed_at: Date | string | null; receipt_blocked: boolean }>(
      `SELECT ${buyerConfirmedAtSql} AS confirmed_at, ${buyerReceiptBlockedSql} AS receipt_blocked
       FROM public.orders o WHERE o.order_id = $1::bigint`,
      [order.id],
    );
    if (!receipt?.confirmed_at && receipt?.receipt_blocked) {
      throw new AppError(409, 'ORDER_RECEIPT_BLOCKED_BY_COMPLAINT', 'Đơn hàng chưa thể xác nhận nhận hàng. Vui lòng xem khiếu nại đã gửi.');
    }
    const confirmedAt = receipt?.confirmed_at ?? (await client.query<{ created_at: Date | string }>(
      `INSERT INTO public.order_status_history(order_id, changed_by, old_status, new_status, note)
       VALUES ($1::bigint, $2::bigint, $3, $3, $4) RETURNING created_at::text AS created_at`,
      [order.id, buyerId, order.status, receiptNote],
    )).rows[0]!.created_at;
    await client.query('COMMIT');
    return { buyerConfirmedAt: utcTimestamp(confirmedAt) };
  } catch (error) {
    await client.query('ROLLBACK').catch(() => undefined);
    throw error;
  } finally {
    client.release();
  }
}
