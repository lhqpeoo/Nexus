import { StockReservationService } from '../fulfillment/stock-reservation-service.js';
import { StockReservationRepository } from '../fulfillment/stock-reservation-repository.js';
import { randomUUID } from 'node:crypto';
import type pg from 'pg';
import { AppError } from '../../shared/errors.js';
import { assertBuyerBidEligibility, type BuyerBidEligibility } from './buyer-bid-eligibility.js';
import { buyerBidMinimumSql } from '../reputation/buyer-reputation-policy.js';
import { auditDemoAuctionEnd, demoEndReason, markAuctionDueForDemo } from './auction-demo-settlement.js';
import { wholeVnd } from '../../shared/utils/numeric-parser.js';
import type { RequestMeta } from '../user/types/auth.js';
import type {
  BuyerAuctionDetail,
  BuyerAuctionItem,
  BuyerAuctionPage,
  BuyerAuctionPaymentStatus,
  BuyerAuctionQuery,
  BuyerMyAuctionQuery,
  BuyerAuctionRepository,
  BuyerAuctionStatus,
  EarlyAuctionEnd,
  BuyerBidHistoryItem,
  BuyerBidResult,
  BuyerMyAuctionItem,
  PlaceBuyerBidInput,
} from './buyer-auction-types.js';

type AuctionRow = {
  auction_id: string;
  auction_code: string;
  product_id: string;
  product_name: string;
  sku_id: string;
  seller_name: string;
  image_url: string | null;
  starting_price: string;
  current_price: string;
  bid_increment: string;
  final_price: string | null;
  start_at: Date | string;
  end_at: Date | string;
  status: BuyerAuctionStatus;
  bid_count: number;
  winner_user_id: string | null;
  payment_deadline_at: Date | string | null;
  payment_status: BuyerAuctionPaymentStatus | null;
  order_id: string | null;
  your_highest_bid: string | null;
};

type BidRow = {
  bid_id: string;
  bidder_label: string;
  bid_amount: string;
  placed_at: Date | string;
  is_you: boolean;
};

type LockedAuction = {
  auction_id: string;
  auction_uuid: string;
  auction_code: string;
  product_name: string;
  seller_id: string;
  status: BuyerAuctionStatus;
  start_at: Date | string;
  end_at: Date | string;
  starting_price: string;
  current_price: string;
  bid_increment: string;
  extension_count: number;
  max_extension_count: number;
  row_version: string;
};

const iso = (value: Date | string): string =>
  value instanceof Date ? value.toISOString() : new Date(value).toISOString();
const money = (value: string): string => wholeVnd(value).toString();
const nullableMoney = (value: string | null): string | null => value === null ? null : money(value);

const itemFromRow = (row: AuctionRow): BuyerAuctionItem => ({
  auction_id: row.auction_id,
  auction_code: row.auction_code,
  product_id: row.product_id,
  product_name: row.product_name,
  image_url: row.image_url,
  starting_price: money(row.starting_price),
  current_price: money(row.current_price),
  bid_increment: money(row.bid_increment),
  start_at: iso(row.start_at),
  end_at: iso(row.end_at),
  status: row.status,
  bid_count: row.bid_count,
});

export class PgBuyerAuctionRepository implements BuyerAuctionRepository {
  constructor(private readonly pool: pg.Pool) {}

  private where(query: BuyerAuctionQuery, values: unknown[]) {
    const filters = [
      `a.status IN ('ACTIVE', 'SCHEDULED')`,
      `(a.visibility = 'PUBLIC' OR EXISTS (
        SELECT 1 FROM public.auction_access aa
        WHERE aa.auction_id = a.auction_id AND aa.user_id = $1::bigint
      ))`,
      `p.status = 'ACTIVE' AND p.deleted_at IS NULL`,
      `ps.status = 'ACTIVE'`,
      `seller.status = 'ACTIVE' AND seller.deleted_at IS NULL`,
    ];
    if (query.status) {
      values.push(query.status);
      filters.push(`a.status = $${values.length}`);
    }
    if (query.q) {
      values.push(`%${query.q.replace(/[\\%_]/g, '\\$&')}%`);
      filters.push(`(a.auction_code ILIKE $${values.length} ESCAPE '\\'
        OR p.product_name ILIKE $${values.length} ESCAPE '\\')`);
    }
    if (query.productId) {
      values.push(query.productId);
      filters.push(`(p.uuid::text = $${values.length} OR p.product_id::text = $${values.length})`);
    }
    return filters.join(' AND ');
  }

  private selectColumns() {
    return `a.uuid::text AS auction_id, a.auction_code, p.uuid::text AS product_id,
      p.product_name, ps.uuid::text AS sku_id, seller.full_name AS seller_name,
      image.image_url, a.starting_price::text AS starting_price,
      a.current_price::text AS current_price, a.bid_increment::text AS bid_increment,
      a.final_price::text AS final_price, a.start_at AT TIME ZONE 'UTC' AS start_at,
      a.end_at AT TIME ZONE 'UTC' AS end_at, a.status,
      (SELECT COUNT(*)::int FROM public.auction_bids b
       WHERE b.auction_id = a.auction_id AND b.status = 'VALID') AS bid_count,
      a.winner_user_id::text AS winner_user_id,
      a.payment_deadline_at AT TIME ZONE 'UTC' AS payment_deadline_at,
      (SELECT s.status FROM public.auction_settlements s
       WHERE s.auction_id = a.auction_id ORDER BY s.settlement_id DESC LIMIT 1) AS payment_status,
      (SELECT s.order_id::text FROM public.auction_settlements s
       WHERE s.auction_id = a.auction_id ORDER BY s.settlement_id DESC LIMIT 1) AS order_id,
      (SELECT MAX(own.bid_amount)::text FROM public.auction_bids own
       WHERE own.auction_id = a.auction_id AND own.bidder_id = $1::bigint
         AND own.status = 'VALID') AS your_highest_bid`;
  }

  private joins() {
    return `FROM public.auctions a
      JOIN public.products p ON p.product_id = a.product_id
      JOIN public.product_skus ps ON ps.sku_id = a.sku_id
      JOIN public.users seller ON seller.user_id = a.seller_id
      LEFT JOIN LATERAL (
        SELECT pi.image_url FROM public.product_images pi
        WHERE pi.product_id = p.product_id
        ORDER BY pi.is_primary DESC, pi.sort_order, pi.image_id LIMIT 1
      ) image ON true`;
  }

  async list(userId: string, query: BuyerAuctionQuery): Promise<BuyerAuctionPage<BuyerAuctionItem>> {
    const values: unknown[] = [userId];
    const where = this.where(query, values);
    const count = await this.pool.query<{ total: number }>(
      `SELECT COUNT(*)::int AS total ${this.joins()} WHERE ${where}`,
      values,
    );
    const totalItems = count.rows[0]?.total ?? 0;
    const pageValues = [...values, query.pageSize, (query.page - 1) * query.pageSize];
    const rows = await this.pool.query<AuctionRow>(
      `SELECT ${this.selectColumns()} ${this.joins()} WHERE ${where}
       ORDER BY a.created_at DESC, a.auction_id DESC
       LIMIT $${pageValues.length - 1} OFFSET $${pageValues.length}`,
      pageValues,
    );
    return {
      items: rows.rows.map(itemFromRow),
      totalItems,
      page: query.page,
      pageSize: query.pageSize,
      totalPages: totalItems ? Math.ceil(totalItems / query.pageSize) : 0,
    };
  }

  async detail(userId: string, auctionId: string): Promise<BuyerAuctionDetail | null> {
    const result = await this.pool.query<AuctionRow>(
      `SELECT ${this.selectColumns()} ${this.joins()}
       WHERE (a.uuid::text = $2 OR a.auction_id::text = $2)
         AND a.status <> 'DRAFT'
         AND (a.visibility = 'PUBLIC' OR EXISTS (
           SELECT 1 FROM public.auction_access aa
           WHERE aa.auction_id = a.auction_id AND aa.user_id = $1::bigint
         ))
         AND p.status = 'ACTIVE' AND p.deleted_at IS NULL AND ps.status = 'ACTIVE'
         AND seller.status = 'ACTIVE' AND seller.deleted_at IS NULL
       LIMIT 1`,
      [userId, auctionId],
    );
    const row = result.rows[0];
    if (!row) return null;
    return {
      ...itemFromRow(row),
      product_id: row.product_id,
      sku_id: row.sku_id,
      seller_name: row.seller_name,
      final_price: nullableMoney(row.final_price),
      winner: row.winner_user_id === null ? null : row.winner_user_id === userId ? 'YOU' : 'OTHER',
      your_highest_bid: nullableMoney(row.your_highest_bid),
      is_outbid: row.status === 'ACTIVE' && row.your_highest_bid !== null &&
        wholeVnd(row.your_highest_bid) < wholeVnd(row.current_price),
      payment_deadline_at: row.payment_deadline_at ? iso(row.payment_deadline_at) : null,
      payment_status: row.payment_status,
      order_id: row.order_id,
    };
  }

  async bidHistory(
    userId: string,
    auctionId: string,
    page: number,
    pageSize: number,
  ): Promise<BuyerAuctionPage<BuyerBidHistoryItem> | null> {
    const auction = await this.pool.query<{ auction_id: string }>(
      `SELECT a.auction_id::text FROM public.auctions a
       WHERE (a.uuid::text = $2 OR a.auction_id::text = $2)
         AND a.status <> 'DRAFT'
         AND (a.visibility = 'PUBLIC' OR EXISTS (
           SELECT 1 FROM public.auction_access aa
           WHERE aa.auction_id = a.auction_id AND aa.user_id = $1::bigint
         ))`,
      [userId, auctionId],
    );
    const internalId = auction.rows[0]?.auction_id;
    if (!internalId) return null;

    const [count, rows] = await Promise.all([
      this.pool.query<{ total: number }>(
        `SELECT COUNT(*)::int AS total FROM public.auction_bids
         WHERE auction_id = $1::bigint AND status = 'VALID'`,
        [internalId],
      ),
      this.pool.query<BidRow>(
        `SELECT b.uuid::text AS bid_id,
           CASE WHEN b.bidder_id = $2::bigint THEN 'Bạn'
             ELSE 'Người tham gia ' || bidder.ordinal::text END AS bidder_label,
           b.bid_amount::text AS bid_amount,
           b.placed_at AT TIME ZONE 'UTC' AS placed_at,
           b.bidder_id = $2::bigint AS is_you
         FROM public.auction_bids b
         JOIN LATERAL (
           SELECT COUNT(DISTINCT older.bidder_id)::int AS ordinal
           FROM public.auction_bids older
           WHERE older.auction_id = b.auction_id AND older.status = 'VALID'
             AND older.bidder_id <= b.bidder_id
         ) bidder ON true
         WHERE b.auction_id = $1::bigint AND b.status = 'VALID'
         ORDER BY b.placed_at DESC, b.bid_id DESC
         LIMIT $3::int OFFSET $4::int`,
        [internalId, userId, pageSize, (page - 1) * pageSize],
      ),
    ]);
    const totalItems = count.rows[0]?.total ?? 0;
    return {
      items: rows.rows.map(row => ({
        bid_id: row.bid_id,
        bidder_label: row.bidder_label,
        bid_amount: money(row.bid_amount),
        placed_at: iso(row.placed_at),
        is_you: row.is_you,
      })),
      totalItems,
      page,
      pageSize,
      totalPages: totalItems ? Math.ceil(totalItems / pageSize) : 0,
    };
  }

  async myAuctions(userId: string, query: BuyerMyAuctionQuery): Promise<BuyerAuctionPage<BuyerMyAuctionItem>> {
    const values: unknown[] = [userId];
    const filters = [`EXISTS (
      SELECT 1 FROM public.auction_bids mine
      WHERE mine.auction_id = a.auction_id AND mine.bidder_id = $1::bigint
        AND mine.status = 'VALID'
    )`, `a.status <> 'DRAFT'`,
      `p.status = 'ACTIVE' AND p.deleted_at IS NULL`,
      `seller.status = 'ACTIVE' AND seller.deleted_at IS NULL`];
    if (query.status) {
      values.push(query.status);
      filters.push(`a.status = $${values.length}`);
    }
    if (query.status === 'ACTIVE') {
      filters.push("(CURRENT_TIMESTAMP AT TIME ZONE 'UTC') >= a.start_at AND (CURRENT_TIMESTAMP AT TIME ZONE 'UTC') < a.end_at");
    }
    if (query.result) {
      filters.push("a.status IN ('ENDED', 'SETTLED')");
      if (query.result === 'WON') filters.push('a.winner_user_id = $1::bigint');
      if (query.result === 'LOST') filters.push('a.winner_user_id IS DISTINCT FROM $1::bigint');
      if (query.result === 'PENDING_PAYMENT') filters.push(`a.status = 'SETTLED' AND a.winner_user_id = $1::bigint
        AND EXISTS (
          SELECT 1 FROM public.auction_settlements s
          WHERE s.auction_id = a.auction_id AND s.winner_user_id = $1::bigint AND s.status = 'PENDING'
            AND s.payment_deadline_at > (CURRENT_TIMESTAMP AT TIME ZONE 'UTC')
        )`);
    }
    if (query.q) {
      values.push(`%${query.q.replace(/[\\%_]/g, '\\$&')}%`);
      filters.push(`(a.auction_code ILIKE $${values.length} ESCAPE '\\'
        OR p.product_name ILIKE $${values.length} ESCAPE '\\')`);
    }
    const where = filters.join(' AND ');
    const [count, rows] = await Promise.all([
      this.pool.query<{ total: number }>(`SELECT COUNT(*)::int AS total ${this.joins()} WHERE ${where}`, values),
      this.pool.query<AuctionRow & { your_bid_count: number }>(
        `SELECT ${this.selectColumns()},
           (SELECT COUNT(*)::int FROM public.auction_bids own
            WHERE own.auction_id = a.auction_id AND own.bidder_id = $1::bigint
              AND own.status = 'VALID') AS your_bid_count
         ${this.joins()} WHERE ${where}
         ORDER BY a.updated_at DESC, a.auction_id DESC
         LIMIT $${values.length + 1} OFFSET $${values.length + 2}`,
        [...values, query.pageSize, (query.page - 1) * query.pageSize],
      ),
    ]);
    const totalItems = count.rows[0]?.total ?? 0;
    return {
      items: rows.rows.map(row => {
        const base = itemFromRow(row);
        const won = row.winner_user_id === userId;
        const ended = row.status === 'ENDED' || row.status === 'SETTLED';
        const leading = !ended && row.your_highest_bid !== null &&
          wholeVnd(row.your_highest_bid) === wholeVnd(row.current_price);
        return {
          ...base,
          your_highest_bid: money(row.your_highest_bid ?? '0'),
          your_bid_count: row.your_bid_count,
          participation: won ? 'WON' : ended ? 'LOST' : leading ? 'LEADING' : 'OUTBID',
          final_price: nullableMoney(row.final_price),
          payment_deadline_at: row.payment_deadline_at ? iso(row.payment_deadline_at) : null,
          payment_status: won ? row.payment_status : null,
        };
      }),
      totalItems,
      page: query.page,
      pageSize: query.pageSize,
      totalPages: totalItems ? Math.ceil(totalItems / query.pageSize) : 0,
    };
  }

  async placeBid(
    userId: string,
    auctionId: string,
    input: PlaceBuyerBidInput,
    meta: RequestMeta,
  ): Promise<BuyerBidResult & { outbid_user_id?: string }> {
    const client = await this.pool.connect();
    try {
      await client.query('BEGIN');
      await client.query("SET LOCAL TIME ZONE 'UTC'");
      await client.query(
        'SELECT pg_advisory_xact_lock(hashtextextended($1, 0))',
        [`nexus:auction:bid:${userId}:${input.idempotencyKey}`],
      );
      const previous = await client.query<{
        bid_id: string; auction_id: string; bid_amount: string; status: string;
      }>(
        `SELECT b.uuid::text AS bid_id, a.uuid::text AS auction_id,
                b.bid_amount::text AS bid_amount, b.status
         FROM public.auction_bids b JOIN public.auctions a ON a.auction_id = b.auction_id
         WHERE b.bidder_id = $1::bigint AND b.idempotency_key = $2
         LIMIT 1`,
        [userId, input.idempotencyKey],
      );
      const existing = previous.rows[0];
      if (existing) {
        if (existing.auction_id !== auctionId || money(existing.bid_amount) !== input.amount || existing.status !== 'VALID') {
          throw new AppError(409, 'IDEMPOTENCY_KEY_REUSED', 'Idempotency-Key đã được sử dụng cho yêu cầu khác.');
        }
        const snapshot = await client.query<{
          auction_id: string; current_price: string; bid_increment: string;
          bid_count: number; end_at: Date | string; status: BuyerAuctionStatus;
        }>(
          `SELECT a.uuid::text AS auction_id, a.current_price::text AS current_price,
             a.bid_increment::text AS bid_increment, a.status,
             a.end_at AT TIME ZONE 'UTC' AS end_at,
             (SELECT COUNT(*)::int FROM public.auction_bids b
              WHERE b.auction_id = a.auction_id AND b.status = 'VALID') AS bid_count
           FROM public.auctions a WHERE a.uuid::text = $1`,
          [existing.auction_id],
        );
        const row = snapshot.rows[0];
        if (!row) throw new AppError(404, 'AUCTION_NOT_FOUND', 'Không tìm thấy phiên đấu giá.');
        await client.query('COMMIT');
        return {
          bid_id: existing.bid_id, auction_id: row.auction_id, bid_amount: input.amount,
          current_price: money(row.current_price), bid_increment: money(row.bid_increment),
          bid_count: row.bid_count, end_at: iso(row.end_at), status: row.status,
          idempotent_replay: true,
        };
      }

      const lockedResult = await client.query<LockedAuction>(
        `SELECT a.auction_id::text, a.uuid::text AS auction_uuid, a.auction_code,
           p.product_name,
           a.seller_id::text, a.status, a.start_at AT TIME ZONE 'UTC' AS start_at,
           a.end_at AT TIME ZONE 'UTC' AS end_at, a.starting_price::text,
           a.current_price::text, a.bid_increment::text, a.extension_count,
           a.max_extension_count, a.row_version::text
         FROM public.auctions a
         JOIN public.products p ON p.product_id = a.product_id
         WHERE a.uuid::text = $1 OR a.auction_id::text = $1
         FOR UPDATE`,
        [auctionId],
      );
      const auction = lockedResult.rows[0];
      if (!auction) throw new AppError(404, 'AUCTION_NOT_FOUND', 'Không tìm thấy phiên đấu giá.');
      const nowResult = await client.query<{ now: Date }>('SELECT clock_timestamp() AS now');
      const now = nowResult.rows[0]!.now;
      const start = new Date(iso(auction.start_at));
      const end = new Date(iso(auction.end_at));
      if (auction.status !== 'ACTIVE' || start > now || end <= now) {
        throw new AppError(409, 'AUCTION_NOT_BIDDABLE', 'Phiên đấu giá hiện không nhận đặt giá.');
      }

      const eligibility = await client.query<BuyerBidEligibility>(
        `SELECT (u.status = 'ACTIVE' AND u.deleted_at IS NULL) AS account_active,
           (u.user_id = $2::bigint) AS owns_auction, score::text, minimum::text,
           (score >= minimum) AS meets_minimum
         FROM public.users u
         LEFT JOIN public.reputation_summaries rs ON rs.user_id = u.user_id
         CROSS JOIN LATERAL (
           SELECT COALESCE(rs.reputation_score, u.reputation_score, 0) AS score,
            ${buyerBidMinimumSql} AS minimum
         ) reputation
         WHERE u.user_id = $1::bigint
         FOR SHARE OF u`,
        [userId, auction.seller_id],
      );
      assertBuyerBidEligibility(eligibility.rows[0]);

      const highest = await client.query<{ highest: string | null; bidder_id: string | null }>(
        `SELECT bid_amount::text AS highest, bidder_id::text
         FROM public.auction_bids WHERE auction_id = $1::bigint AND status = 'VALID'
         ORDER BY bid_amount DESC, placed_at ASC, bid_id ASC LIMIT 1`,
        [auction.auction_id],
      );
      const previousLeader = highest.rows[0] ?? null;
      const minimum = wholeVnd(previousLeader?.highest ?? auction.starting_price) +
        (previousLeader ? wholeVnd(auction.bid_increment) : 0n);
      if (wholeVnd(input.amount) < minimum) {
        throw new AppError(409, 'BID_BELOW_MINIMUM', `Giá đặt tối thiểu là ${minimum.toString()} VNĐ.`);
      }

      const config = await client.query<{ config_key: string; config_value: string }>(
        `SELECT config_key, config_value FROM public.system_configs
         WHERE config_key = ANY($1::varchar[]) AND is_secret = false`,
        [['ANTI_SNIPING_ENABLED']],
      );
      const configValue = (key: string, fallback: string) => {
        const raw = config.rows.find(row => row.config_key === key)?.config_value;
        if (!raw) return fallback;
        try { return String(JSON.parse(raw)); } catch { return raw; }
      };
      const antiSnipingEnabled = configValue('ANTI_SNIPING_ENABLED', 'true') === 'true';
      const extensionMinutes = 5;
      const eventId = randomUUID();
      const bid = await client.query<{ bid_id: string }>(
        `INSERT INTO public.auction_bids
           (auction_id, bidder_id, bid_amount, status, idempotency_key, placed_at)
         VALUES ($1::bigint, $2::bigint, $3::numeric, 'VALID', $4, CURRENT_TIMESTAMP)
         RETURNING uuid::text AS bid_id`,
        [auction.auction_id, userId, input.amount, input.idempotencyKey],
      );
      const extendedEnd = antiSnipingEnabled && extensionMinutes > 0 &&
        end.getTime() - now.getTime() <= extensionMinutes * 60_000 &&
        auction.extension_count < 10;
      const endAtResult = await client.query<{ end_at: Date | string }>(
        `UPDATE public.auctions
         SET current_price = $1::numeric,
             end_at = CASE WHEN $2::boolean
               THEN GREATEST(end_at, clock_timestamp()) + ($3::int * interval '1 minute')
               ELSE end_at END,
             extension_count = extension_count + CASE WHEN $2::boolean THEN 1 ELSE 0 END,
             row_version = row_version + 1,
             updated_at = CURRENT_TIMESTAMP
         WHERE auction_id = $4::bigint
         RETURNING end_at AT TIME ZONE 'UTC' AS end_at`,
        [input.amount, extendedEnd, extensionMinutes, auction.auction_id],
      );
      const bidCount = await client.query<{ bid_count: number }>(
        `SELECT COUNT(*)::int AS bid_count FROM public.auction_bids
         WHERE auction_id = $1::bigint AND status = 'VALID'`,
        [auction.auction_id],
      );
      const extensionLimitReached = extendedEnd && auction.extension_count + 1 === 10;
      let extensionLimitUserIds: string[] = [];
      if (extensionLimitReached) {
        const recipients = await client.query<{ user_id: string }>(
          `SELECT DISTINCT bidder_id::text AS user_id
           FROM public.auction_bids
           WHERE auction_id = $1::bigint AND status = 'VALID'
           ORDER BY user_id`,
          [auction.auction_id],
        );
        extensionLimitUserIds = recipients.rows.map(row => row.user_id);
      }
      const payload = JSON.stringify({
        auctionId: auction.auction_uuid, bidId: bid.rows[0]!.bid_id,
        bidderId: userId, amount: input.amount, endAt: iso(endAtResult.rows[0]!.end_at),
        extensionApplied: extendedEnd,
      });
      await client.query(
        `INSERT INTO public.audit_logs
          (actor_user_id, action, entity_type, entity_id, new_values, ip_address, user_agent)
         VALUES ($1::bigint, 'AUCTION.BID', 'AUCTION', $2, $3, $4, $5)`,
        [userId, auction.auction_id, JSON.stringify({ amount: input.amount }), meta.ip, meta.userAgent],
      );
      await client.query(
        `INSERT INTO public.event_logs
          (event_id, event_type, aggregate_type, aggregate_id, operator_user_id, message, payload, trace_id, occurred_at)
         VALUES ($1::uuid, 'BidPlaced', 'AUCTION', $2, $3::bigint, 'Bid placed', $4, $5, CURRENT_TIMESTAMP)`,
        [eventId, auction.auction_uuid, userId, payload, meta.traceId],
      );
      await client.query(
        `INSERT INTO public.integration_outbox
          (event_id, event_type, aggregate_type, aggregate_id, payload, correlation_id)
         VALUES ($1::uuid, 'BidPlaced', 'AUCTION', $2, $3, $4)`,
        [eventId, auction.auction_uuid, payload, meta.traceId],
      );
      let outbidUserId: string | undefined;
      if (previousLeader?.bidder_id && previousLeader.bidder_id !== userId) {
        outbidUserId = previousLeader.bidder_id;
        const outbidEventId = randomUUID();
        const outbidPayload = JSON.stringify({
          auctionId: auction.auction_uuid,
          outbidUserId: previousLeader.bidder_id,
          bidId: bid.rows[0]!.bid_id,
          amount: input.amount,
        });
        await client.query(
          `INSERT INTO public.integration_outbox
            (event_id, event_type, aggregate_type, aggregate_id, payload, correlation_id)
           VALUES ($1::uuid, 'Outbid', 'AUCTION', $2, $3, $4)`,
          [outbidEventId, auction.auction_uuid, outbidPayload, meta.traceId],
        );
        await client.query(
          `INSERT INTO public.notifications
            (user_id, event_id, notification_type, channel, status, mandatory,
             related_entity_type, related_entity_id, title, content, created_at, sent_at)
           VALUES ($1::bigint, $2, 'AUCTION_OUTBID', 'IN_APP', 'SENT', false,
             'AUCTION', $3::bigint, 'Bạn đã bị vượt giá', $4, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)`,
          [
            previousLeader.bidder_id,
            outbidEventId,
            auction.auction_id,
            `trong phiên đấu giá ${auction.product_name}`,
          ],
        );
      }
      if (extensionLimitReached) {
        const limitEventId = randomUUID();
        const limitPayload = JSON.stringify({
          auctionId: auction.auction_uuid,
          endAt: iso(endAtResult.rows[0]!.end_at),
          extensionCount: 10,
        });
        await client.query(
          `INSERT INTO public.event_logs
            (event_id, event_type, aggregate_type, aggregate_id, operator_user_id, message, payload, trace_id, occurred_at)
           VALUES ($1::uuid, 'AuctionExtensionLimitReached', 'AUCTION', $2, $3::bigint,
                   'Auction extension limit reached', $4::jsonb, $5, CURRENT_TIMESTAMP)`,
          [limitEventId, auction.auction_uuid, userId, limitPayload, meta.traceId],
        );
        await client.query(
          `INSERT INTO public.integration_outbox
            (event_id, event_type, aggregate_type, aggregate_id, payload, correlation_id)
           VALUES ($1::uuid, 'AuctionExtensionLimitReached', 'AUCTION', $2, $3::jsonb, $4)`,
          [limitEventId, auction.auction_uuid, limitPayload, meta.traceId],
        );
        if (extensionLimitUserIds.length > 0) {
          await client.query(
            `INSERT INTO public.notifications
              (user_id, event_id, notification_type, channel, status, mandatory,
               related_entity_type, related_entity_id, title, content, created_at, sent_at)
             SELECT recipient.user_id::bigint, $2, 'AUCTION_EXTENSION_LIMIT', 'IN_APP', 'SENT', false,
                    'AUCTION', $3::bigint, 'Phiên đấu giá sắp kết thúc',
                    $4, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP
             FROM unnest($1::bigint[]) AS recipient(user_id)`,
            [
              extensionLimitUserIds,
              limitEventId,
              auction.auction_id,
              `Phiên đấu giá ${auction.product_name} sắp kết thúc và sẽ không được gia hạn thêm.`,
            ],
          );
        }
      }
      await client.query('COMMIT');
      return {
        bid_id: bid.rows[0]!.bid_id, auction_id: auction.auction_uuid,
        bid_amount: input.amount, current_price: input.amount,
        bid_increment: money(auction.bid_increment), bid_count: bidCount.rows[0]!.bid_count,
        end_at: iso(endAtResult.rows[0]!.end_at), status: 'ACTIVE',
        idempotent_replay: false,
        ...(outbidUserId ? { outbid_user_id: outbidUserId } : {}),
        ...(extensionLimitUserIds.length ? { extension_limit_user_ids: extensionLimitUserIds } : {}),
      };
    } catch (error) {
      await client.query('ROLLBACK').catch(() => undefined);
      throw error;
    } finally {
      client.release();
    }
  }

  async settleExpired(limit: number, onNotification?: (userId: string) => void, earlyEnd?: EarlyAuctionEnd): Promise<number> {
    const notificationRecipients = new Set<string>();
    const client = await this.pool.connect();
    try {
      await client.query('BEGIN');
      await client.query("SET LOCAL TIME ZONE 'UTC'");
      if (earlyEnd) await markAuctionDueForDemo(client, earlyEnd.auctionId);
      const config = await client.query<{ config_value: string }>(
        `SELECT config_value FROM public.system_configs
         WHERE config_key = 'AUCTION_PAYMENT_DEADLINE_HOURS' AND is_secret = false`,
      );
      const configured = Number(config.rows[0]?.config_value ?? '24');
      const paymentHours = Number.isFinite(configured) ? Math.min(Math.max(configured, 1), 720) : 24;
      const started = earlyEnd ? { rows: [] } : await client.query<{ auction_id: string; auction_uuid: string }>(
        `UPDATE public.auctions
         SET status = 'ACTIVE', updated_at = CURRENT_TIMESTAMP,
             row_version = row_version + 1
         WHERE status = 'SCHEDULED' AND start_at <= CURRENT_TIMESTAMP
           AND end_at > CURRENT_TIMESTAMP
         RETURNING auction_id::text, uuid::text AS auction_uuid`,
      );
      for (const auction of started.rows) {
        const eventId = randomUUID();
        const payload = JSON.stringify({ auctionId: auction.auction_uuid });
        await client.query(
          `INSERT INTO public.auction_status_history
            (auction_id, old_status, new_status, changed_by, reason)
           VALUES ($1::bigint, 'SCHEDULED', 'ACTIVE', NULL, 'Scheduled auction started')`,
          [auction.auction_id],
        );
        await client.query(
          `INSERT INTO public.event_logs
            (event_id, event_type, aggregate_type, aggregate_id, message, payload, occurred_at)
           VALUES ($1::uuid, 'AuctionStarted', 'AUCTION', $2, 'AuctionStarted', $3, CURRENT_TIMESTAMP)`,
          [eventId, auction.auction_uuid, payload],
        );
        await client.query(
          `INSERT INTO public.integration_outbox
            (event_id, event_type, aggregate_type, aggregate_id, payload)
           VALUES ($1::uuid, 'AuctionStarted', 'AUCTION', $2, $3)`,
          [eventId, auction.auction_uuid, payload],
        );
      }
      const due = await client.query<{
        auction_id: string; auction_uuid: string; auction_code: string;
        status: BuyerAuctionStatus; seller_id: string;
      }>(
        `SELECT a.auction_id::text, a.uuid::text AS auction_uuid,
           a.auction_code, a.status, a.seller_id::text
         FROM public.auctions a
         WHERE a.status IN ('ACTIVE', 'SCHEDULED', 'ENDED')
           AND (($2::uuid IS NULL AND a.end_at <= CURRENT_TIMESTAMP) OR a.uuid = $2::uuid)
           AND NOT EXISTS(SELECT 1 FROM auction_settlements done WHERE done.auction_id=a.auction_id)
         ORDER BY a.end_at, a.auction_id
         LIMIT $1::int FOR UPDATE SKIP LOCKED`,
        [limit, earlyEnd?.auctionId ?? null],
      );
      if (earlyEnd && due.rows.length !== 1) throw new AppError(409, 'AUCTION_NOT_RUNNING', 'Phiên không còn đủ điều kiện kết thúc sớm.');
      for (const auction of due.rows) {
        const stock = new StockReservationService(new StockReservationRepository(client));
        const high = await client.query<{
          bid_id: string;
          bid_uuid: string;
          bidder_id: string;
          amount: string;
        }>(
          `SELECT bid_id::text, uuid::text AS bid_uuid, bidder_id::text,
             bid_amount::text AS amount
           FROM public.auction_bids
           WHERE auction_id = $1::bigint AND status = 'VALID'
           ORDER BY bid_amount DESC, placed_at ASC, bid_id ASC LIMIT 1`,
          [auction.auction_id],
        );
        const winner = high.rows[0] ?? null;
        if (!winner) await stock.release({ type: 'AUCTION', id: auction.auction_id });
        const deadline = winner ? paymentHours : null;
        const eventType = winner ? 'AuctionWon' : 'AuctionFailed';
        const eventId = randomUUID();
        const payload = JSON.stringify({
          auctionId: auction.auction_uuid,
          winnerUserId: winner?.bidder_id ?? null,
          winningBidId: winner?.bid_uuid ?? null,
          finalPrice: winner?.amount ?? null,
          paymentDeadlineHours: deadline,
        });
        await client.query(
          `UPDATE public.auctions SET status = $1, winner_user_id = $2::bigint,
             winning_bid_id = $3::bigint, final_price = $4::numeric,
             payment_deadline_at = CASE WHEN $2::bigint IS NULL THEN NULL
               ELSE CURRENT_TIMESTAMP + ($5::int * interval '1 hour') END,
             settled_at = CURRENT_TIMESTAMP, updated_at = CURRENT_TIMESTAMP,
             row_version = row_version + 1
           WHERE auction_id = $6::bigint`,
          [winner ? 'SETTLED' : 'ENDED', winner?.bidder_id ?? null,
            winner?.bid_id ?? null, winner?.amount ?? null, paymentHours, auction.auction_id],
        );
        if (winner) {
          const row = await client.query<{ deadline: Date }>("SELECT payment_deadline_at AT TIME ZONE 'UTC' AS deadline FROM auctions WHERE auction_id=$1::bigint", [auction.auction_id]);
          await stock.extendAuction(auction.auction_id, row.rows[0]!.deadline);
        }
        await client.query(
          `INSERT INTO public.auction_settlements
            (auction_id, winner_user_id, winning_bid_id, final_price, status,
             payment_deadline_at, idempotency_key, settled_at)
           VALUES ($1::bigint, $2::bigint, $3::bigint, $4::numeric, $5,
             CASE WHEN $2::bigint IS NULL THEN NULL
               ELSE CURRENT_TIMESTAMP + ($6::int * interval '1 hour') END, $7, CURRENT_TIMESTAMP)`,
          [auction.auction_id, winner?.bidder_id ?? null, winner?.bid_id ?? null,
            winner?.amount ?? null, winner ? 'PENDING' : 'FAILED', paymentHours,
            `auction-settlement:${auction.auction_uuid}`],
        );
        await client.query(
          `INSERT INTO public.auction_status_history
            (auction_id, old_status, new_status, changed_by, reason)
           VALUES ($1::bigint, $2, $3, $4::bigint, $5)`,
          [auction.auction_id, auction.status, winner ? 'SETTLED' : 'ENDED',
            earlyEnd?.actorId ?? null, earlyEnd ? demoEndReason : winner ? 'Auction ended and winner determined' : 'Auction ended without valid bids'],
        );
        if (earlyEnd) await auditDemoAuctionEnd(client, earlyEnd, winner ? 'SETTLED' : 'ENDED');
        await client.query(
          `INSERT INTO public.event_logs
            (event_id, event_type, aggregate_type, aggregate_id, message, payload, occurred_at)
           VALUES ($1::uuid, $2, 'AUCTION', $3, 'Auction settled', $4, CURRENT_TIMESTAMP)`,
          [eventId, eventType, auction.auction_uuid, payload],
        );
        await client.query(
          `INSERT INTO public.integration_outbox
            (event_id, event_type, aggregate_type, aggregate_id, payload)
           VALUES ($1::uuid, $2, 'AUCTION', $3, $4)`,
          [eventId, eventType, auction.auction_uuid, payload],
        );
        if (winner) {
          await client.query(
            `INSERT INTO public.notifications
              (user_id, event_id, notification_type, channel, status, mandatory,
               related_entity_type, related_entity_id, title, content, created_at, sent_at)
             VALUES ($1::bigint, $2, 'AUCTION_WON', 'IN_APP', 'SENT', true,
               'AUCTION', $3::bigint, 'Bạn đã thắng đấu giá!', $4, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)`,
            [
              winner.bidder_id,
              eventId,
              auction.auction_id,
              `Phiên ${auction.auction_code}: Bạn đã thắng đấu giá! Vui lòng thanh toán trong vòng ${paymentHours} giờ.`,
            ],
          );
          notificationRecipients.add(winner.bidder_id);
        }
      }
      if (earlyEnd) {
        await client.query('COMMIT');
        for (const userId of notificationRecipients) onNotification?.(userId);
        return due.rows.length;
      }
      const reminders = await client.query<{
        settlement_id: string;
        auction_id: string;
        auction_uuid: string;
        auction_code: string;
        winner_user_id: string;
        reminder_minutes: number;
        payment_deadline_at: Date | string;
      }>(
        `SELECT s.settlement_id::text, s.auction_id::text, a.uuid::text AS auction_uuid,
           a.auction_code, s.winner_user_id::text,
           reminder.minutes AS reminder_minutes,
           s.payment_deadline_at AT TIME ZONE 'UTC' AS payment_deadline_at
         FROM public.auction_settlements s
         JOIN public.auctions a ON a.auction_id = s.auction_id
         JOIN (VALUES (120, 115), (60, 55), (30, 25), (15, 10))
           AS reminder(minutes, lower_minutes) ON true
         WHERE s.status = 'PENDING' AND s.winner_user_id IS NOT NULL
           AND s.payment_deadline_at > CURRENT_TIMESTAMP
           AND s.payment_deadline_at <= CURRENT_TIMESTAMP + (reminder.minutes * INTERVAL '1 minute')
           AND s.payment_deadline_at > CURRENT_TIMESTAMP + (reminder.lower_minutes * INTERVAL '1 minute')
           AND (s.order_id IS NULL OR EXISTS (
             SELECT 1 FROM public.orders o
             WHERE o.order_id = s.order_id AND o.status = 'PENDING_PAYMENT'
           ))
           AND NOT EXISTS (
             SELECT 1 FROM public.payments pay
             WHERE pay.order_id = s.order_id AND pay.status = 'SUCCEEDED'
           )
           AND NOT EXISTS (
             SELECT 1 FROM public.notifications n
             WHERE n.event_id = 'auction-payment-reminder:' || s.settlement_id::text || ':' || reminder.minutes::text
           )
         ORDER BY s.payment_deadline_at, reminder.minutes DESC, s.settlement_id
         LIMIT $1::int FOR UPDATE OF s SKIP LOCKED`,
        [limit],
      );
      for (const reminder of reminders.rows) {
        const label = reminder.reminder_minutes === 120
          ? '2 giờ'
          : reminder.reminder_minutes === 60
            ? '1 giờ'
            : `${reminder.reminder_minutes} phút`;
        await client.query(
          `INSERT INTO public.notifications
            (user_id, event_id, notification_type, channel, status, mandatory,
             related_entity_type, related_entity_id, title, content, created_at, sent_at)
           VALUES ($1::bigint, $2, 'AUCTION_PAYMENT_REMINDER', 'IN_APP', 'SENT', true,
             'AUCTION', $3::bigint, 'Nhắc thanh toán đấu giá', $4, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)`,
          [
            reminder.winner_user_id,
            `auction-payment-reminder:${reminder.settlement_id}:${reminder.reminder_minutes}`,
            reminder.auction_id,
            `Phiên ${reminder.auction_code} còn ${label} để thanh toán trước hạn ${iso(reminder.payment_deadline_at)}.`,
          ],
        );
        notificationRecipients.add(reminder.winner_user_id);
      }
      const penaltyConfig = await client.query<{ config_value: string }>(
        `SELECT config_value FROM public.system_configs
         WHERE config_key = 'PAYMENT_TIMEOUT_PENALTY_SCORE' AND is_secret = false`,
      );
      const configuredPenalty = Number(penaltyConfig.rows[0]?.config_value ?? '10');
      const penaltyScore = Number.isFinite(configuredPenalty) ? Math.min(Math.max(configuredPenalty, 0), 100) : 10;
      const timedOut = await client.query<{
        auction_id: string; auction_uuid: string; winner_user_id: string; order_id: string | null;
      }>(
        `SELECT s.auction_id::text, a.uuid::text AS auction_uuid,
           s.winner_user_id::text,s.order_id::text
         FROM public.auction_settlements s
         JOIN public.auctions a ON a.auction_id = s.auction_id
         WHERE s.status = 'PENDING' AND s.winner_user_id IS NOT NULL
           AND s.payment_deadline_at <= CURRENT_TIMESTAMP
           AND (s.order_id IS NULL OR EXISTS (
             SELECT 1 FROM public.orders o
             WHERE o.order_id = s.order_id AND o.status NOT IN ('PAID', 'SHIPPING', 'COMPLETED')
               AND NOT EXISTS(SELECT 1 FROM payments pay WHERE pay.order_id=o.order_id AND pay.status='SUCCEEDED')
           ))
         ORDER BY s.payment_deadline_at, s.settlement_id
         LIMIT $1::int FOR UPDATE OF s SKIP LOCKED`,
        [limit],
      );
      for (const settlement of timedOut.rows) {
        await new StockReservationService(new StockReservationRepository(client)).release(settlement.order_id ? { type: 'ORDER', id: settlement.order_id } : { type: 'AUCTION', id: settlement.auction_id }, true);
        if (settlement.order_id) {
          const expiredOrder = await client.query<{ order_id: string }>(
            `UPDATE public.orders SET status = 'PAYMENT_FAILED', updated_at = CURRENT_TIMESTAMP
             WHERE order_id = $1::bigint AND status = 'PENDING_PAYMENT'
             RETURNING order_id::text`,
            [settlement.order_id],
          );
          await client.query(
            `UPDATE public.payments SET status = 'FAILED', updated_at = CURRENT_TIMESTAMP
             WHERE order_id = $1::bigint AND status = 'PENDING'`,
            [settlement.order_id],
          );
          if (expiredOrder.rows[0]) {
            await client.query(
              `INSERT INTO public.order_status_history
                (order_id, old_status, new_status, changed_by, note, created_at)
               VALUES ($1::bigint, 'PENDING_PAYMENT', 'PAYMENT_FAILED', NULL,
                 'Auction payment deadline expired', CURRENT_TIMESTAMP)`,
              [settlement.order_id],
            );
          }
        }
        await client.query(
          `UPDATE public.auction_settlements SET status = 'PAYMENT_TIMEOUT'
           WHERE auction_id = $1::bigint AND status = 'PENDING'`,
          [settlement.auction_id],
        );
        if (penaltyScore > 0) {
          const updatedRep = await client.query<{ new_score: string; new_trust: string }>(
            `UPDATE public.users
             SET reputation_score = GREATEST(0, COALESCE(reputation_score, 85.00) - $2::numeric),
                 trust_level = CASE
                   WHEN GREATEST(0, COALESCE(reputation_score, 85.00) - $2::numeric) >= 70 THEN 'HIGH'
                   WHEN GREATEST(0, COALESCE(reputation_score, 85.00) - $2::numeric) >= 50 THEN 'NORMAL'
                   WHEN GREATEST(0, COALESCE(reputation_score, 85.00) - $2::numeric) >= 40 THEN 'LOW'
                   ELSE 'RESTRICTED'
                 END,
                 updated_at = CURRENT_TIMESTAMP
             WHERE user_id = $1::bigint
             RETURNING reputation_score::text AS new_score, trust_level AS new_trust`,
            [settlement.winner_user_id, penaltyScore],
          );
          const newScore = updatedRep.rows[0]?.new_score ?? '75.00';
          const newTrust = updatedRep.rows[0]?.new_trust ?? 'HIGH';
          await client.query(
            `INSERT INTO public.reputation_summaries (user_id, reputation_score, trust_level, updated_at)
             VALUES ($1::bigint, $2::numeric, $3, CURRENT_TIMESTAMP)
             ON CONFLICT (user_id) DO UPDATE
             SET reputation_score = EXCLUDED.reputation_score,
                 trust_level = EXCLUDED.trust_level,
                 updated_at = CURRENT_TIMESTAMP`,
            [settlement.winner_user_id, newScore, newTrust],
          );
        }
        const eventId = randomUUID();
        const payload = JSON.stringify({
          auctionId: settlement.auction_uuid,
          winnerUserId: settlement.winner_user_id,
          penaltyScore,
        });
        await client.query(
          `INSERT INTO public.event_logs
            (event_id, event_type, aggregate_type, aggregate_id, message, payload, occurred_at)
           VALUES ($1::uuid, 'AuctionPaymentTimeout', 'AUCTION', $2,
             'AuctionPaymentTimeout', $3, CURRENT_TIMESTAMP)`,
          [eventId, settlement.auction_uuid, payload],
        );
        await client.query(
          `INSERT INTO public.integration_outbox
            (event_id, event_type, aggregate_type, aggregate_id, payload)
           VALUES ($1::uuid, 'AuctionPaymentTimeout', 'AUCTION', $2, $3)`,
          [eventId, settlement.auction_uuid, payload],
        );
      }
      await client.query('COMMIT');
      for (const userId of notificationRecipients) onNotification?.(userId);
      return due.rows.length + started.rows.length + reminders.rows.length + timedOut.rows.length;
    } catch (error) {
      await client.query('ROLLBACK').catch(() => undefined);
      throw error;
    } finally {
      client.release();
    }
  }
}
