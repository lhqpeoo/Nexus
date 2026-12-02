import type pg from 'pg';
import { randomUUID } from 'node:crypto';
import { AppError } from '../../shared/errors.js';
import { utcTimestamp } from '../../shared/utc-timestamp.js';
import { buyerConfirmedAtSql } from '../checkout/buyer-order-receipt.js';
import { MIN_REPUTATION_FOR_DIRECT_SALES } from '../reputation/seller-selling-policy.js';
import { buyerBidMinimumSql, MIN_REPUTATION_TO_BID, MIN_REPUTATION_TO_BUY } from '../reputation/buyer-reputation-policy.js';
import type { RequestMeta } from '../user/types/auth.js';
import type { SubmitRatingInput } from './profile-dto.js';
import type { RatingImage } from './profile-rating-images.js';
import type {
  UserEligibleRatingTransaction,
  UserReceivedRatingItem,
  UserReputationHistoryItem,
  UserReputationSummaryDto,
} from './profile-types.js';

function computeTrustLevel(score: number): 'HIGH' | 'NORMAL' | 'LOW' | 'RESTRICTED' {
  if (score >= 70) return 'HIGH';
  if (score >= 50) return 'NORMAL';
  if (score >= 40) return 'LOW';
  return 'RESTRICTED';
}

export async function getUserReputationSummary(
  pool: pg.Pool,
  userId: string,
  roleHint?: 'BUYER' | 'SELLER',
): Promise<UserReputationSummaryDto> {
  const userRes = await pool.query<{
    user_id: string;
    uuid: string | null;
    reputation_score: string | null;
    buyer_score: string;
    bid_minimum: string;
    updated_at: Date | string | null;
  }>(
    `SELECT
       u.user_id::text,
       to_jsonb(u)->>'uuid' AS uuid,
       COALESCE(u.reputation_score, rs.reputation_score, 85.00)::text AS reputation_score,
       COALESCE(rs.reputation_score, u.reputation_score, 0)::text AS buyer_score,
       (${buyerBidMinimumSql})::text AS bid_minimum,
       COALESCE(rs.updated_at, u.updated_at, u.created_at) AS updated_at
     FROM public.users u
     LEFT JOIN public.reputation_summaries rs ON rs.user_id = u.user_id
     WHERE u.user_id = $1::bigint AND u.deleted_at IS NULL
     LIMIT 1`,
    [userId],
  );
  const uRow = userRes.rows[0];
  const buyerScore = Number(uRow?.buyer_score ?? 0);
  const minReputationToBid = Number(uRow?.bid_minimum ?? MIN_REPUTATION_TO_BID);
  const score = Math.round(Math.min(100, Math.max(0, roleHint === 'BUYER' ? buyerScore : Number(uRow?.reputation_score ?? 85))) * 100) / 100;
  const trustLevel = computeTrustLevel(score);

  const orderRoleWhere =
    roleHint === 'SELLER'
      ? 'o.seller_id = $1::bigint'
      : roleHint === 'BUYER'
        ? 'o.buyer_id = $1::bigint'
        : '(o.buyer_id = $1::bigint OR o.seller_id = $1::bigint)';

  const [statsRes, auctionRes, historyRes, receivedRes, eligibleRes] = await Promise.all([
    pool.query<{
      total_tx: number;
      completed_tx: number;
      cancelled_tx: number;
    }>(
      `SELECT
         COUNT(*)::int AS total_tx,
         COUNT(*) FILTER (WHERE UPPER(o.status) IN ('COMPLETED', 'DELIVERED', 'PAID'))::int AS completed_tx,
         COUNT(*) FILTER (WHERE UPPER(o.status) IN ('CANCELLED', 'REFUNDED', 'FAILED'))::int AS cancelled_tx
       FROM public.orders o
       WHERE ${orderRoleWhere}`,
      [userId],
    ),
    pool.query<{ won_auctions: number }>(
      roleHint === 'SELLER'
        ? `SELECT COUNT(*)::int AS won_auctions FROM public.auctions WHERE seller_id = $1::bigint AND UPPER(status) IN ('SETTLED', 'ENDED')`
        : `SELECT COUNT(*)::int AS won_auctions FROM public.auctions WHERE winner_user_id = $1::bigint`,
      [userId],
    ),
    pool.query<{
      audit_log_id: string;
      action: string;
      old_values: string | null;
      new_values: string | null;
      created_at: Date | string;
    }>(
      `SELECT audit_log_id::text, action, old_values, new_values, created_at
       FROM public.audit_logs
       WHERE entity_type = 'USER'
         AND (entity_id = $1 OR ($2::text IS NOT NULL AND entity_id = $2))
         AND action IN ('REPUTATION.PENALTY.APPLY', 'USER.REPUTATION.ADJUST', 'USER.CREATE')
       ORDER BY created_at DESC, audit_log_id DESC
       LIMIT 20`,
      [userId, uRow?.uuid ?? null],
    ),
    pool.query<{
      rating_id: string;
      transaction_type: string;
      order_code: string | null;
      auction_code: string | null;
      reviewer_name: string | null;
      score: number;
      comment: string | null;
      image_ids: string[];
      submitted_at: Date | string;
    }>(
      `SELECT
         r.rating_id::text,
         COALESCE(r.transaction_type, 'ORDER') AS transaction_type,
         o.order_code,
         a.auction_code,
         u.full_name AS reviewer_name,
         r.score::int AS score,
         r.comment,
         ARRAY(SELECT i.uuid::text FROM public.order_rating_images i WHERE i.rating_id = r.rating_id ORDER BY i.position) AS image_ids,
         r.submitted_at
       FROM public.ratings r
       LEFT JOIN public.users u ON u.user_id = r.rater_id
       LEFT JOIN public.orders o ON o.order_id = r.order_id
       LEFT JOIN public.auctions a ON a.auction_id = r.auction_id
       WHERE r.ratee_id = $1::bigint
         AND COALESCE(r.status, 'ACTIVE') <> 'DELETED'
       ORDER BY r.submitted_at DESC, r.rating_id DESC
       LIMIT 30`,
      [userId],
    ).catch(() => ({ rows: [] })),
    pool.query<{
      order_id: string;
      order_code: string;
      source_type: string | null;
      counterparty_id: string;
      counterparty_name: string | null;
      counterparty_role: 'BUYER' | 'SELLER';
      first_item_name: string | null;
      item_count: number;
      total_amount: string;
      status: string;
      completed_at: Date | string;
      rating_score: number | null;
      rating_comment: string | null;
      image_ids: string[];
      rated_at: Date | string | null;
    }>(
      `SELECT
         COALESCE(o.uuid::text, o.order_id::text) AS order_id,
         o.order_code,
         o.source_type,
         CASE WHEN o.seller_id = $1::bigint THEN o.buyer_id::text ELSE o.seller_id::text END AS counterparty_id,
         CASE WHEN o.seller_id = $1::bigint THEN bu.full_name ELSE su.full_name END AS counterparty_name,
         CASE WHEN o.seller_id = $1::bigint THEN 'BUYER' ELSE 'SELLER' END AS counterparty_role,
         (SELECT oi.product_name_snapshot FROM public.order_items oi WHERE oi.order_id = o.order_id ORDER BY oi.order_item_id ASC LIMIT 1) AS first_item_name,
         (SELECT COUNT(*)::int FROM public.order_items oi WHERE oi.order_id = o.order_id) AS item_count,
         o.total_amount::text AS total_amount,
         o.status,
         COALESCE(o.updated_at, o.created_at) AS completed_at,
         rt.score::int AS rating_score,
         rt.comment AS rating_comment,
         ARRAY(SELECT i.uuid::text FROM public.order_rating_images i WHERE i.rating_id = rt.rating_id ORDER BY i.position) AS image_ids,
         rt.submitted_at AS rated_at
       FROM public.orders o
       LEFT JOIN public.users bu ON bu.user_id = o.buyer_id
       LEFT JOIN public.users su ON su.user_id = o.seller_id
       LEFT JOIN LATERAL (
         SELECT r.rating_id, r.score, r.comment, r.submitted_at
         FROM public.ratings r
         WHERE r.order_id = o.order_id AND r.rater_id = $1::bigint
         ORDER BY r.rating_id DESC
         LIMIT 1
       ) rt ON true
       WHERE ${orderRoleWhere}
         AND UPPER(o.status) IN ('COMPLETED', 'DELIVERED')
         AND (o.seller_id = $1::bigint OR rt.score IS NOT NULL OR ${buyerConfirmedAtSql} IS NOT NULL)
       ORDER BY o.updated_at DESC, o.order_id DESC
       LIMIT 25`,
      [userId],
    ).catch(() => ({ rows: [] })),
  ]);

  const history: UserReputationHistoryItem[] = historyRes.rows.map((h) => {
    let oldObj: Record<string, unknown> = {};
    let newObj: Record<string, unknown> = {};
    try { if (h.old_values) oldObj = JSON.parse(h.old_values) as Record<string, unknown>; } catch { /* ignore */ }
    try { if (h.new_values) newObj = JSON.parse(h.new_values) as Record<string, unknown>; } catch { /* ignore */ }

    if (h.action === 'USER.CREATE') {
      return {
        eventId: `H-${h.audit_log_id}`,
        title: 'Khởi tạo tài khoản thành viên',
        pointsDelta: 85,
        oldScore: 0,
        newScore: 85,
        reason: 'Điểm uy tín khởi tạo khi đăng ký tài khoản mới.',
        occurredAt: utcTimestamp(h.created_at),
      };
    }
    const oldScore = Number(oldObj.reputationScore ?? 85);
    const newScore = Number(newObj.reputationScore ?? score);
    const delta = Number(newObj.pointsDelta ?? newScore - oldScore);
    const cleanReason = String(newObj.reason ?? 'Cập nhật điểm uy tín tài khoản.')
      .replace(/\s*\((?:SRS|USER\.|REPUTATION\.)[^)]*\)/gi, '')
      .trim();
    return {
      eventId: `H-${h.audit_log_id}`,
      title: newObj.source === 'BUYER_ORDER_RATING' ? 'Cộng điểm từ đánh giá đơn hàng'
        : h.action === 'REPUTATION.PENALTY.APPLY' ? 'Ghi nhận vi phạm giao dịch' : 'Cập nhật điểm uy tín',
      pointsDelta: delta,
      oldScore,
      newScore,
      reason: cleanReason || 'Cập nhật điểm uy tín tài khoản.',
      occurredAt: utcTimestamp(h.created_at),
    };
  });

  const receivedRatings: UserReceivedRatingItem[] = receivedRes.rows.map((r) => ({
    ratingId: r.rating_id,
    transactionCode: r.order_code ? `#${r.order_code}` : r.auction_code ? `#${r.auction_code}` : `#GD-${r.rating_id}`,
    transactionType: r.transaction_type === 'AUCTION' ? 'AUCTION' : 'ORDER',
    reviewerName: r.reviewer_name ?? 'Thành viên NEXUS',
    score: Number(r.score ?? 5),
    comment: r.comment,
    imageIds: r.image_ids,
    submittedAt: utcTimestamp(r.submitted_at),
  }));

  const eligibleTransactions: UserEligibleRatingTransaction[] = eligibleRes.rows.map((r) => {
    const extra = Math.max(0, Number(r.item_count ?? 1) - 1);
    const itemsSummary = r.first_item_name
      ? extra > 0
        ? `${r.first_item_name} (+${extra} sản phẩm)`
        : r.first_item_name
      : `Đơn hàng #${r.order_code}`;
    return {
      orderId: r.order_id,
      orderCode: r.order_code,
      transactionType: (r.source_type ?? '').toUpperCase() === 'AUCTION' ? 'AUCTION' : 'ORDER',
      counterpartyId: r.counterparty_id,
      counterpartyName: r.counterparty_name ?? 'Thành viên NEXUS',
      counterpartyRole: r.counterparty_role,
      itemsSummary,
      totalAmount: Number(r.total_amount ?? 0),
      orderStatus: r.status,
      completedAt: utcTimestamp(r.completed_at),
      reviewed: r.rating_score !== null,
      ratingScore: r.rating_score,
      ratingComment: r.rating_comment,
      ratingImageIds: r.image_ids,
      ratedAt: r.rated_at ? utcTimestamp(r.rated_at) : null,
    };
  });

  const st = statsRes.rows[0] ?? { total_tx: 0, completed_tx: 0, cancelled_tx: 0 };
  const completionRate =
    st.total_tx > 0 ? Math.round((st.completed_tx / st.total_tx) * 1000) / 10 : 100;
  const violationsCount = historyRes.rows.filter((h) => h.action === 'REPUTATION.PENALTY.APPLY').length;
  const avgRating =
    receivedRatings.length > 0
      ? Math.round((receivedRatings.reduce((acc, r) => acc + r.score, 0) / receivedRatings.length) * 10) / 10
      : 0;

  return {
    reputationScore: score,
    trustLevel,
    canSell: score >= MIN_REPUTATION_FOR_DIRECT_SALES,
    canBid: buyerScore >= minReputationToBid,
    canBuy: buyerScore >= MIN_REPUTATION_TO_BUY,
    minReputationToBid,
    minReputationToBuy: MIN_REPUTATION_TO_BUY,
    updatedAt: uRow?.updated_at ? utcTimestamp(uRow.updated_at) : new Date().toISOString(),
    stats: {
      totalTransactions: st.total_tx,
      completedTransactions: st.completed_tx,
      cancelledTransactions: st.cancelled_tx,
      wonAuctions: auctionRes.rows[0]?.won_auctions ?? 0,
      completionRate,
      violationsCount,
      averageRating: avgRating,
      receivedRatingsCount: receivedRatings.length,
    },
    history,
    receivedRatings,
    eligibleTransactions,
  };
}

async function rewardSellerForRating(
  client: pg.PoolClient,
  buyerId: string,
  order: { order_code: string; order_uuid: string; seller_id: string },
  stars: number,
  points: number,
  traceId: string,
) {
  const { rows: [seller] } = await client.query<{ id: string; score: string }>(`
    SELECT u.uuid::text AS id, COALESCE(u.reputation_score, rs.reputation_score, 85)::text AS score
    FROM public.users u LEFT JOIN public.reputation_summaries rs USING (user_id)
    WHERE u.user_id = $1::bigint FOR UPDATE OF u
  `, [order.seller_id]);
  if (!seller) throw new AppError(404, 'SELLER_NOT_FOUND', 'Không tìm thấy người bán của đơn hàng.');
  const before = Number(seller.score);
  const after = Math.round(Math.min(100, before + points) * 100) / 100;
  if (after <= before) return;

  const trust = computeTrustLevel(after);
  await client.query(`
    UPDATE public.users SET reputation_score = $2::numeric, trust_level = $3, updated_at = CURRENT_TIMESTAMP
    WHERE user_id = $1::bigint
  `, [order.seller_id, after, trust]);
  await client.query(`
    INSERT INTO public.reputation_summaries (user_id, reputation_score, trust_level, updated_at)
    VALUES ($1::bigint, $2::numeric, $3, CURRENT_TIMESTAMP)
    ON CONFLICT (user_id) DO UPDATE SET reputation_score = EXCLUDED.reputation_score,
      trust_level = EXCLUDED.trust_level, updated_at = EXCLUDED.updated_at
  `, [order.seller_id, after, trust]);
  const payload = JSON.stringify({
    source: 'BUYER_ORDER_RATING',
    orderId: order.order_uuid,
    stars,
    reputationScore: after,
    trustLevel: trust,
    pointsDelta: Math.round((after - before) * 100) / 100,
    reason: `Người mua đánh giá ${stars} sao cho đơn ${order.order_code}.`,
  });
  await client.query(`
    INSERT INTO public.audit_logs (actor_user_id, action, entity_type, entity_id, old_values, new_values)
    VALUES ($1::bigint, 'USER.REPUTATION.ADJUST', 'USER', $2, $3, $4)
  `, [buyerId, seller.id, JSON.stringify({ reputationScore: before, trustLevel: computeTrustLevel(before) }), payload]);
  await client.query(`
    INSERT INTO public.integration_outbox (event_id, event_type, aggregate_type, aggregate_id, payload, correlation_id)
    VALUES ($1::uuid, 'ReputationScoreUpdated', 'USER', $2, $3, $4)
  `, [randomUUID(), seller.id, payload, traceId]);
}

export async function submitUserOrderRating(
  pool: pg.Pool,
  userId: string,
  input: SubmitRatingInput,
  meta: RequestMeta,
  images: RatingImage[] = [],
): Promise<UserEligibleRatingTransaction> {
  const orderRes = await pool.query<{
    order_id: string;
    order_uuid: string;
    order_code: string;
    source_type: string | null;
    buyer_id: string;
    seller_id: string;
    buyer_name: string | null;
    seller_name: string | null;
    first_item_name: string | null;
    item_count: number;
    total_amount: string;
    status: string;
    completed_at: Date | string;
    buyer_confirmed_at: Date | string | null;
  }>(
    `SELECT
       o.order_id::text,
       COALESCE(o.uuid::text, o.order_id::text) AS order_uuid,
       o.order_code,
       o.source_type,
       o.buyer_id::text,
       o.seller_id::text,
       bu.full_name AS buyer_name,
       su.full_name AS seller_name,
       (SELECT oi.product_name_snapshot FROM public.order_items oi WHERE oi.order_id = o.order_id ORDER BY oi.order_item_id ASC LIMIT 1) AS first_item_name,
       (SELECT COUNT(*)::int FROM public.order_items oi WHERE oi.order_id = o.order_id) AS item_count,
       o.total_amount::text AS total_amount,
       o.status,
       COALESCE(o.updated_at, o.created_at) AS completed_at,
       ${buyerConfirmedAtSql} AS buyer_confirmed_at
     FROM public.orders o
     LEFT JOIN public.users bu ON bu.user_id = o.buyer_id
     LEFT JOIN public.users su ON su.user_id = o.seller_id
     WHERE (o.uuid::text = $1 OR o.order_id::text = $1 OR o.order_code = $1)
       AND (o.buyer_id = $2::bigint OR o.seller_id = $2::bigint)
     LIMIT 1`,
    [input.orderId, userId],
  );
  const order = orderRes.rows[0];
  if (!order) {
    throw new AppError(404, 'ORDER_NOT_FOUND', 'Không tìm thấy giao dịch phù hợp để đánh giá.');
  }
  if (!['COMPLETED', 'DELIVERED'].includes(order.status.toUpperCase())) {
    throw new AppError(400, 'ORDER_NOT_ELIGIBLE', 'Chỉ có thể đánh giá sau khi đơn hàng đã hoàn tất.');
  }
  const isSeller = order.seller_id === userId;
  if (!isSeller && !order.buyer_confirmed_at) {
    throw new AppError(409, 'ORDER_RECEIPT_NOT_CONFIRMED', 'Bạn cần xác nhận đã nhận hàng trước khi đánh giá.');
  }
  const rateeId = isSeller ? order.buyer_id : order.seller_id;
  if (rateeId === userId) {
    throw new AppError(400, 'SELF_RATING_FORBIDDEN', 'Bạn không thể tự đánh giá chính mình.');
  }

  const dup = await pool.query<{ rating_id: string }>(
    `SELECT rating_id::text FROM public.ratings WHERE order_id = $1::bigint AND rater_id = $2::bigint LIMIT 1`,
    [order.order_id, userId],
  );
  if (dup.rows[0]) {
    throw new AppError(409, 'RATING_ALREADY_SUBMITTED', 'Bạn đã đánh giá giao dịch này rồi.');
  }

  const txType = (order.source_type ?? '').toUpperCase() === 'AUCTION' ? 'AUCTION' : 'ORDER';
  const client = await pool.connect();
  let rating: { submitted_at: Date | string; image_ids: string[] };
  try {
    await client.query('BEGIN');
    const inserted = await client.query<{ submitted_at: Date | string; image_ids: string[] }>(
      `WITH submitted AS (
       INSERT INTO public.ratings (transaction_type, order_id, rater_id, ratee_id, score, comment, status, submitted_at, updated_at)
       VALUES ($1, $2::bigint, $3::bigint, $4::bigint, $5, NULLIF($6, ''), 'ACTIVE', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)
       ON CONFLICT (order_id, rater_id, ratee_id) WHERE order_id IS NOT NULL DO NOTHING
       RETURNING rating_id, submitted_at
     ), attachments AS (
       INSERT INTO public.order_rating_images (rating_id, position, content_type, image_bytes)
       SELECT submitted.rating_id, files.position::integer, files.mime, files.bytes
       FROM submitted CROSS JOIN unnest($7::text[], $8::bytea[]) WITH ORDINALITY AS files(mime, bytes, position)
       RETURNING uuid, position
     )
     SELECT submitted_at, ARRAY(SELECT uuid::text FROM attachments ORDER BY position) AS image_ids FROM submitted`,
      [txType, order.order_id, userId, rateeId, input.score, input.comment ?? '',
        images.map(image => image.contentType), images.map(image => image.bytes)],
    );
    const entry = inserted.rows[0];
    if (!entry) throw new AppError(409, 'RATING_ALREADY_SUBMITTED', 'Bạn đã đánh giá giao dịch này rồi.');
    rating = entry;

    if (!isSeller && input.score >= 4) {
      const points = input.score === 5 ? 2 : 1;
      await rewardSellerForRating(client, userId, order, input.score, points, meta.traceId);
    }
    await client.query('COMMIT');
  } catch (error) {
    await client.query('ROLLBACK').catch(() => undefined);
    throw error;
  } finally {
    client.release();
  }

  const extra = Math.max(0, Number(order.item_count ?? 1) - 1);
  const itemsSummary = order.first_item_name
    ? extra > 0
      ? `${order.first_item_name} (+${extra} sản phẩm)`
      : order.first_item_name
    : `Đơn hàng #${order.order_code}`;

  return {
    orderId: order.order_uuid,
    orderCode: order.order_code,
    transactionType: txType,
    counterpartyId: rateeId,
    counterpartyName: (isSeller ? order.buyer_name : order.seller_name) ?? 'Thành viên NEXUS',
    counterpartyRole: isSeller ? 'BUYER' : 'SELLER',
    itemsSummary,
    totalAmount: Number(order.total_amount ?? 0),
    orderStatus: order.status,
    completedAt: utcTimestamp(order.completed_at),
    reviewed: true,
    ratingScore: input.score,
    ratingComment: input.comment?.trim() || null,
    ratingImageIds: rating.image_ids,
    ratedAt: utcTimestamp(rating.submitted_at),
  };
}

export async function getRatingImage(pool: pg.Pool, userId: string, imageId: string) {
  const result = await pool.query<RatingImage>(
    `SELECT i.content_type AS "contentType", i.image_bytes AS bytes
     FROM public.order_rating_images i
     JOIN public.ratings r ON r.rating_id = i.rating_id
     WHERE i.uuid = $1::uuid AND $2::bigint IN (r.rater_id, r.ratee_id)
       AND COALESCE(r.status, 'ACTIVE') <> 'DELETED'`,
    [imageId, userId],
  );
  return result.rows[0];
}
