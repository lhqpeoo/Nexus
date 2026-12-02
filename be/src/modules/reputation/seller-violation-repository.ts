import { randomUUID } from 'node:crypto';
import type pg from 'pg';
import { computeTrustLevel, INITIAL_DEFAULT_REPUTATION } from '../admin/admin-repository.js';
import { utcTimestamp } from '../../shared/utc-timestamp.js';
import { AppError } from '../../shared/errors.js';

export type ViolationSource = 'SELLER_ACCEPTED' | 'SUPPORT_REVIEW' | 'SUPPORT_TIMEOUT';

export async function recordSellerViolation(
  client: pg.PoolClient, input: { requestId: string; complaintId: string; sellerId: string; actorId: string; source: ViolationSource },
) {
  // Serialize monthly counting and score updates with all other writes to this seller.
  const { rows: [seller] } = await client.query<{ id: string; score: string | null }>(
    `SELECT u.uuid::text AS id, COALESCE(u.reputation_score, rs.reputation_score)::text AS score
     FROM public.users u LEFT JOIN public.reputation_summaries rs ON rs.user_id = u.user_id
     WHERE u.user_id = $1::bigint FOR UPDATE OF u`, [input.sellerId],
  );
  if (!seller) throw new AppError(404, 'SELLER_NOT_FOUND', 'Không tìm thấy người bán của đơn hàng.');
  const { rows: [period] } = await client.query<{ month: string; number: number; at: string }>(
    `WITH stamp AS (SELECT clock_timestamp() AS at), month AS (
       SELECT at, date_trunc('month', at AT TIME ZONE 'Asia/Ho_Chi_Minh')::date AS start FROM stamp
     )
     SELECT start::text AS month, at::text AS at,
       (SELECT COALESCE(max(complaint_monthly_number), 0) + 1 FROM public.reputation_penalties
        WHERE user_id = $1::bigint AND complaint_month = month.start
          AND penalty_type = 'SELLER_ORDER_COMPLAINT' AND reference_type = 'SUPPORT_REQUEST') AS number
     FROM month`, [input.sellerId],
  );
  if (!period) throw new Error('Could not determine the complaint violation period');
  const points = period.number === 1 ? 5 : period.number === 2 ? 15 : 30;
  const before = Number(seller.score ?? INITIAL_DEFAULT_REPUTATION);
  const after = Math.max(0, before - points);
  const trust = computeTrustLevel(after);
  const delta = Math.round((after - before) * 100) / 100;
  const reason = 'Vi phạm được xác nhận qua khiếu nại đơn hàng.';
  const { rowCount } = await client.query(
    `INSERT INTO public.reputation_penalties
       (reference_id, user_id, applied_by, complaint_decision_source, complaint_month, complaint_monthly_number,
        complaint_penalty_points, complaint_score_before, complaint_score_after, created_at,
        penalty_type, reference_type, points_delta, reason)
     VALUES ($1::bigint, $2::bigint, $3::bigint, $4, $5::date, $6, $7, $8, $9, $10::timestamptz AT TIME ZONE 'UTC',
       'SELLER_ORDER_COMPLAINT', 'SUPPORT_REQUEST', $11, $12)
     ON CONFLICT (reference_id) WHERE penalty_type = 'SELLER_ORDER_COMPLAINT' AND reference_type = 'SUPPORT_REQUEST' DO NOTHING`,
    [input.requestId, input.sellerId, input.actorId, input.source, period.month, period.number, points, before, after, period.at, delta, reason],
  );
  if (!rowCount) return;

  await client.query(
    `UPDATE public.users SET reputation_score = $2::numeric, trust_level = $3, updated_at = CURRENT_TIMESTAMP
     WHERE user_id = $1::bigint`, [input.sellerId, after, trust],
  );
  await client.query(
    `INSERT INTO public.reputation_summaries (user_id, reputation_score, trust_level, updated_at)
     VALUES ($1::bigint, $2::numeric, $3, CURRENT_TIMESTAMP)
     ON CONFLICT (user_id) DO UPDATE SET reputation_score = EXCLUDED.reputation_score,
       trust_level = EXCLUDED.trust_level, updated_at = EXCLUDED.updated_at`, [input.sellerId, after, trust],
  );
  const payload = JSON.stringify({
    complaintId: input.complaintId, source: input.source, monthlyNumber: period.number,
    penaltyPoints: points, pointsDelta: delta, reputationScore: after, trustLevel: trust, reason,
  });
  await client.query(
    `INSERT INTO public.audit_logs (actor_user_id, action, entity_type, entity_id, old_values, new_values)
     VALUES ($1::bigint, 'REPUTATION.PENALTY.APPLY', 'USER', $2, $3, $4)`,
    [input.actorId, seller.id, JSON.stringify({ reputationScore: before }), payload],
  );
  await client.query(
    `INSERT INTO public.integration_outbox (event_id, event_type, aggregate_type, aggregate_id, payload, correlation_id)
     VALUES ($1::uuid, 'ReputationPenaltyApplied', 'USER', $2, $3, $4)`,
    [randomUUID(), seller.id, payload, input.complaintId],
  );
}

export async function listSellerViolations(pool: pg.Pool, month: string, seller: string, page: number) {
  const size = 10;
  const { rows } = await pool.query<{
    id: string; complaintCode: string; orderCode: string; sellerName: string; sellerUsername: string;
    subject: string; decisionSource: ViolationSource; decidedBy: string; monthlyNumber: number;
    penaltyPoints: number; scoreBefore: number; scoreAfter: number; createdAt: Date | string;
    buyerImageIds: string[]; sellerImageIds: string[];
  }>(`
    SELECT r.uuid::text AS id, r.request_code AS "complaintCode", o.order_code AS "orderCode",
      u.full_name AS "sellerName", u.username AS "sellerUsername", r.subject,
      v.complaint_decision_source AS "decisionSource", actor.full_name AS "decidedBy", v.complaint_monthly_number AS "monthlyNumber",
      v.complaint_penalty_points AS "penaltyPoints", v.complaint_score_before::float8 AS "scoreBefore",
      v.complaint_score_after::float8 AS "scoreAfter", v.created_at AS "createdAt",
      ARRAY(SELECT e.uuid::text FROM public.order_complaint_evidence e WHERE e.request_id = r.request_id AND e.party = 'BUYER' ORDER BY e.position) AS "buyerImageIds",
      ARRAY(SELECT e.uuid::text FROM public.order_complaint_evidence e WHERE e.request_id = r.request_id AND e.party = 'SELLER' ORDER BY e.position) AS "sellerImageIds"
    FROM public.reputation_penalties v
    JOIN public.support_requests r ON r.request_id = v.reference_id
    JOIN public.orders o ON o.order_id = r.order_id
    JOIN public.users u ON u.user_id = v.user_id
    JOIN public.users actor ON actor.user_id = v.applied_by
    WHERE v.penalty_type = 'SELLER_ORDER_COMPLAINT' AND v.reference_type = 'SUPPORT_REQUEST'
      AND v.complaint_month = $1::date AND ($2 = '' OR strpos(lower(u.full_name), lower($2)) > 0 OR strpos(lower(u.username), lower($2)) > 0)
    ORDER BY v.created_at DESC, v.penalty_id DESC LIMIT $3 OFFSET $4`,
    [`${month}-01`, seller, size + 1, (page - 1) * size],
  );
  return { items: rows.slice(0, size).map(row => ({ ...row, createdAt: utcTimestamp(row.createdAt) })), hasNext: rows.length > size };
}
