import { and, asc, desc, eq, inArray, or, sql } from 'drizzle-orm';
import { randomUUID } from 'node:crypto';
import type pg from 'pg';
import { createOrm, type OrmDatabase } from '../../db/orm.js';
import {
  auctionBids,
  auctions,
  auctionSettlements,
  auctionStatusHistory,
  auditLogs,
  eventLogs,
  integrationOutbox,
  notifications,
  products,
  reputationSummaries,
  systemConfigs,
} from '../../db/schema.js';
import { AppError } from '../../shared/errors.js';
import { auditDemoAuctionEnd, demoEndReason, markAuctionDueForDemo } from './auction-demo-settlement.js';
import { assertBuyerBidEligibility, type BuyerBidEligibility } from './buyer-bid-eligibility.js';
import { buyerBidMinimumSql } from '../reputation/buyer-reputation-policy.js';
import { wholeVnd } from '../../shared/utils/numeric-parser.js';
import { DrizzleStockReservationRepository } from '../fulfillment/drizzle-stock-reservation-repository.js';
import { StockReservationService } from '../fulfillment/stock-reservation-service.js';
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

import { utcTimestamp } from '../../shared/utc-timestamp.js';
const iso = (value: Date | string): string => utcTimestamp(value);
const money = (value: string): string => wholeVnd(value).toString();
const nullableMoney = (value: string | null): string | null =>
  value === null ? null : money(value);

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

export class DrizzleBuyerAuctionRepository implements BuyerAuctionRepository {
  private readonly orm: OrmDatabase;

  constructor(private readonly pool: pg.Pool) {
    this.orm = createOrm(pool);
  }

  private whereCondition(userId: string, query: BuyerAuctionQuery) {
    const conditions = [
      sql`a.status IN ('ACTIVE', 'SCHEDULED')`,
      sql`(a.visibility = 'PUBLIC' OR EXISTS (
        SELECT 1 FROM public.auction_access aa
        WHERE aa.auction_id = a.auction_id AND aa.user_id = ${userId}::bigint
      ))`,
      sql`p.status = 'ACTIVE' AND p.deleted_at IS NULL`,
      sql`ps.status = 'ACTIVE'`,
      sql`seller.status = 'ACTIVE' AND seller.deleted_at IS NULL`,
    ];
    if (query.status) {
      conditions.push(sql`a.status = ${query.status}`);
    }
    if (query.q) {
      const pattern = `%${query.q.replace(/[\\%_]/g, '\\$&')}%`;
      conditions.push(
        sql`(a.auction_code ILIKE ${pattern} ESCAPE '\\' OR p.product_name ILIKE ${pattern} ESCAPE '\\')`,
      );
    }
    if (query.productId) {
      conditions.push(
        sql`(p.uuid::text = ${query.productId} OR p.product_id::text = ${query.productId})`,
      );
    }
    return sql.join(conditions, sql` AND `);
  }

  private selectColumns(userId: string) {
    return sql`
      a.uuid::text AS auction_id, a.auction_code, p.uuid::text AS product_id,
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
       WHERE own.auction_id = a.auction_id AND own.bidder_id = ${userId}::bigint
         AND own.status = 'VALID') AS your_highest_bid
    `;
  }

  private joins() {
    return sql`
      FROM public.auctions a
      JOIN public.products p ON p.product_id = a.product_id
      JOIN public.product_skus ps ON ps.sku_id = a.sku_id
      JOIN public.users seller ON seller.user_id = a.seller_id
      LEFT JOIN LATERAL (
        SELECT pi.image_url FROM public.product_images pi
        WHERE pi.product_id = p.product_id
        ORDER BY pi.is_primary DESC, pi.sort_order, pi.image_id LIMIT 1
      ) image ON true
    `;
  }

  async list(userId: string, query: BuyerAuctionQuery): Promise<BuyerAuctionPage<BuyerAuctionItem>> {
    const where = this.whereCondition(userId, query);
    const countRes = await this.orm.execute<{ total: number }>(
      sql`SELECT COUNT(*)::int AS total ${this.joins()} WHERE ${where}`,
    );
    const totalItems = countRes.rows[0]?.total ?? 0;
    const offset = (query.page - 1) * query.pageSize;
    const rowsRes = await this.orm.execute<AuctionRow>(sql`
      SELECT ${this.selectColumns(userId)} ${this.joins()}
      WHERE ${where}
      ORDER BY a.created_at DESC, a.auction_id DESC
      LIMIT ${query.pageSize} OFFSET ${offset}
    `);
    return {
      items: rowsRes.rows.map(itemFromRow),
      totalItems,
      page: query.page,
      pageSize: query.pageSize,
      totalPages: totalItems ? Math.ceil(totalItems / query.pageSize) : 0,
    };
  }

  async detail(userId: string, auctionId: string): Promise<BuyerAuctionDetail | null> {
    const result = await this.orm.execute<AuctionRow>(sql`
      SELECT ${this.selectColumns(userId)} ${this.joins()}
      WHERE (a.uuid::text = ${auctionId} OR a.auction_id::text = ${auctionId})
        AND a.status <> 'DRAFT'
        AND (a.visibility = 'PUBLIC' OR EXISTS (
          SELECT 1 FROM public.auction_access aa
          WHERE aa.auction_id = a.auction_id AND aa.user_id = ${userId}::bigint
        ))
        AND p.status = 'ACTIVE' AND p.deleted_at IS NULL AND ps.status = 'ACTIVE'
        AND seller.status = 'ACTIVE' AND seller.deleted_at IS NULL
      LIMIT 1
    `);
    const row = result.rows[0];
    if (!row) return null;
    return {
      ...itemFromRow(row),
      product_id: row.product_id,
      sku_id: row.sku_id,
      seller_name: row.seller_name,
      final_price: nullableMoney(row.final_price),
      winner:
        row.winner_user_id === null ? null : row.winner_user_id === userId ? 'YOU' : 'OTHER',
      your_highest_bid: nullableMoney(row.your_highest_bid),
      is_outbid:
        row.status === 'ACTIVE' &&
        row.your_highest_bid !== null &&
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
    const auctionRes = await this.orm.execute<{ auction_id: string }>(sql`
      SELECT a.auction_id::text FROM public.auctions a
      WHERE (a.uuid::text = ${auctionId} OR a.auction_id::text = ${auctionId})
        AND a.status <> 'DRAFT'
        AND (a.visibility = 'PUBLIC' OR EXISTS (
          SELECT 1 FROM public.auction_access aa
          WHERE aa.auction_id = a.auction_id AND aa.user_id = ${userId}::bigint
        ))
    `);
    const internalId = auctionRes.rows[0]?.auction_id;
    if (!internalId) return null;

    const offset = (page - 1) * pageSize;
    const [countRows, rowsRes] = await Promise.all([
      this.orm
        .select({ total: sql<number>`COUNT(*)::int` })
        .from(auctionBids)
        .where(and(eq(auctionBids.auctionId, internalId), eq(auctionBids.status, 'VALID'))),
      this.orm.execute<BidRow>(sql`
        SELECT b.uuid::text AS bid_id,
          CASE WHEN b.bidder_id = ${userId}::bigint THEN 'Bạn'
            ELSE 'Người tham gia ' || bidder.ordinal::text END AS bidder_label,
          b.bid_amount::text AS bid_amount,
          b.placed_at AT TIME ZONE 'UTC' AS placed_at,
          b.bidder_id = ${userId}::bigint AS is_you
        FROM public.auction_bids b
        JOIN LATERAL (
          SELECT COUNT(DISTINCT older.bidder_id)::int AS ordinal
          FROM public.auction_bids older
          WHERE older.auction_id = b.auction_id AND older.status = 'VALID'
            AND older.bidder_id <= b.bidder_id
        ) bidder ON true
        WHERE b.auction_id = ${internalId}::bigint AND b.status = 'VALID'
        ORDER BY b.placed_at DESC, b.bid_id DESC
        LIMIT ${pageSize}::int OFFSET ${offset}::int
      `),
    ]);
    const totalItems = countRows[0]?.total ?? 0;
    return {
      items: rowsRes.rows.map((row) => ({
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

  async myAuctions(
    userId: string,
    query: BuyerMyAuctionQuery,
  ): Promise<BuyerAuctionPage<BuyerMyAuctionItem>> {
    const conditions = [
      sql`EXISTS (
        SELECT 1 FROM public.auction_bids mine
        WHERE mine.auction_id = a.auction_id AND mine.bidder_id = ${userId}::bigint
          AND mine.status = 'VALID'
      )`,
      sql`a.status <> 'DRAFT'`,
      sql`p.status = 'ACTIVE' AND p.deleted_at IS NULL`,
      sql`seller.status = 'ACTIVE' AND seller.deleted_at IS NULL`,
    ];
    if (query.status) {
      conditions.push(sql`a.status = ${query.status}`);
    }
    if (query.status === 'ACTIVE') {
      conditions.push(sql`(CURRENT_TIMESTAMP AT TIME ZONE 'UTC') >= a.start_at AND (CURRENT_TIMESTAMP AT TIME ZONE 'UTC') < a.end_at`);
    }
    if (query.result) {
      conditions.push(sql`a.status IN ('ENDED', 'SETTLED')`);
      if (query.result === 'WON') conditions.push(sql`a.winner_user_id = ${userId}::bigint`);
      if (query.result === 'LOST') conditions.push(sql`a.winner_user_id IS DISTINCT FROM ${userId}::bigint`);
      if (query.result === 'PENDING_PAYMENT') conditions.push(sql`a.status = 'SETTLED' AND a.winner_user_id = ${userId}::bigint
        AND EXISTS (
          SELECT 1 FROM public.auction_settlements s
          WHERE s.auction_id = a.auction_id AND s.winner_user_id = ${userId}::bigint AND s.status = 'PENDING'
            AND s.payment_deadline_at > (CURRENT_TIMESTAMP AT TIME ZONE 'UTC')
        )`);
    }
    if (query.q) {
      const pattern = `%${query.q.replace(/[\\%_]/g, '\\$&')}%`;
      conditions.push(
        sql`(a.auction_code ILIKE ${pattern} ESCAPE '\\' OR p.product_name ILIKE ${pattern} ESCAPE '\\')`,
      );
    }
    const where = sql.join(conditions, sql` AND `);
    const offset = (query.page - 1) * query.pageSize;
    const [countRes, rowsRes] = await Promise.all([
      this.orm.execute<{ total: number }>(
        sql`SELECT COUNT(*)::int AS total ${this.joins()} WHERE ${where}`,
      ),
      this.orm.execute<AuctionRow & { your_bid_count: number }>(sql`
        SELECT ${this.selectColumns(userId)},
          (SELECT COUNT(*)::int FROM public.auction_bids own
           WHERE own.auction_id = a.auction_id AND own.bidder_id = ${userId}::bigint
             AND own.status = 'VALID') AS your_bid_count
        ${this.joins()} WHERE ${where}
        ORDER BY a.updated_at DESC, a.auction_id DESC
        LIMIT ${query.pageSize} OFFSET ${offset}
      `),
    ]);
    const totalItems = countRes.rows[0]?.total ?? 0;
    return {
      items: rowsRes.rows.map((row) => {
        const base = itemFromRow(row);
        const won = row.winner_user_id === userId;
        const ended = row.status === 'ENDED' || row.status === 'SETTLED';
        const leading =
          !ended &&
          row.your_highest_bid !== null &&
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
      const txOrm = createOrm(client);
      await client.query('BEGIN');
      await client.query("SET LOCAL TIME ZONE 'UTC'");
      await txOrm.execute(
        sql`SELECT pg_advisory_xact_lock(hashtextextended(${`nexus:auction:bid:${userId}:${input.idempotencyKey}`}, 0))`,
      );

      const previousRows = await txOrm
        .select({
          bid_id: sql<string>`${auctionBids.uuid}::text`,
          auction_id: sql<string>`${auctions.uuid}::text`,
          bid_amount: sql<string>`${auctionBids.bidAmount}::text`,
          status: auctionBids.status,
        })
        .from(auctionBids)
        .innerJoin(auctions, eq(auctions.auctionId, auctionBids.auctionId))
        .where(
          and(
            eq(auctionBids.bidderId, userId),
            eq(auctionBids.idempotencyKey, input.idempotencyKey),
          ),
        )
        .limit(1);

      const existing = previousRows[0];
      if (existing) {
        if (
          existing.auction_id !== auctionId ||
          money(existing.bid_amount) !== input.amount ||
          existing.status !== 'VALID'
        ) {
          throw new AppError(
            409,
            'IDEMPOTENCY_KEY_REUSED',
            'Idempotency-Key đã được sử dụng cho yêu cầu khác.',
          );
        }
        const snapshotRows = await txOrm
          .select({
            auction_id: sql<string>`${auctions.uuid}::text`,
            current_price: sql<string>`${auctions.currentPrice}::text`,
            bid_increment: sql<string>`${auctions.bidIncrement}::text`,
            status: sql<BuyerAuctionStatus>`${auctions.status}`,
            end_at: sql<Date | string>`${auctions.endAt} AT TIME ZONE 'UTC'`,
            bid_count: sql<number>`(
              SELECT COUNT(*)::int FROM public.auction_bids b
              WHERE b.auction_id = ${auctions.auctionId} AND b.status = 'VALID'
            )`,
          })
          .from(auctions)
          .where(sql`${auctions.uuid}::text = ${existing.auction_id}`);

        const row = snapshotRows[0];
        if (!row) throw new AppError(404, 'AUCTION_NOT_FOUND', 'Không tìm thấy phiên đấu giá.');
        await client.query('COMMIT');
        return {
          bid_id: existing.bid_id,
          auction_id: row.auction_id,
          bid_amount: input.amount,
          current_price: money(row.current_price),
          bid_increment: money(row.bid_increment),
          bid_count: row.bid_count,
          end_at: iso(row.end_at),
          status: row.status,
          idempotent_replay: true,
        };
      }

      const lockedRows = await txOrm
        .select({
          auction_id: sql<string>`${auctions.auctionId}::text`,
          auction_uuid: sql<string>`${auctions.uuid}::text`,
          auction_code: auctions.auctionCode,
          product_name: products.productName,
          seller_id: sql<string>`${auctions.sellerId}::text`,
          status: sql<BuyerAuctionStatus>`${auctions.status}`,
          start_at: sql<Date | string>`${auctions.startAt} AT TIME ZONE 'UTC'`,
          end_at: sql<Date | string>`${auctions.endAt} AT TIME ZONE 'UTC'`,
          starting_price: sql<string>`${auctions.startingPrice}::text`,
          current_price: sql<string>`${auctions.currentPrice}::text`,
          bid_increment: sql<string>`${auctions.bidIncrement}::text`,
          extension_count: auctions.extensionCount,
          max_extension_count: auctions.maxExtensionCount,
          row_version: sql<string>`${auctions.rowVersion}::text`,
        })
        .from(auctions)
        .innerJoin(products, eq(products.productId, auctions.productId))
        .where(
          or(
            sql`${auctions.uuid}::text = ${auctionId}`,
            sql`${auctions.auctionId}::text = ${auctionId}`,
          ),
        )
        .for('update', { of: auctions });

      const auction = lockedRows[0];
      if (!auction) throw new AppError(404, 'AUCTION_NOT_FOUND', 'Không tìm thấy phiên đấu giá.');

      const nowResult = await txOrm.execute<{ now: Date | string }>(sql`SELECT clock_timestamp() AS now`);
      const now = new Date(iso(nowResult.rows[0]!.now));
      const start = new Date(iso(auction.start_at));
      const end = new Date(iso(auction.end_at));
      if (auction.status !== 'ACTIVE' || start > now || end <= now) {
        throw new AppError(409, 'AUCTION_NOT_BIDDABLE', 'Phiên đấu giá hiện không nhận đặt giá.');
      }

      const eligibility = await txOrm.execute<BuyerBidEligibility>(sql`
        SELECT (u.status = 'ACTIVE' AND u.deleted_at IS NULL) AS account_active,
          (u.user_id = ${auction.seller_id}::bigint) AS owns_auction, score::text, minimum::text,
          (score >= minimum) AS meets_minimum
        FROM public.users u
        LEFT JOIN public.reputation_summaries rs ON rs.user_id = u.user_id
        CROSS JOIN LATERAL (
          SELECT COALESCE(rs.reputation_score, u.reputation_score, 0) AS score,
            ${sql.raw(buyerBidMinimumSql)} AS minimum
        ) reputation
        WHERE u.user_id = ${userId}::bigint
        FOR SHARE OF u
      `);
      assertBuyerBidEligibility(eligibility.rows[0]);

      const highestRows = await txOrm
        .select({
          highest: sql<string | null>`${auctionBids.bidAmount}::text`,
          bidder_id: sql<string | null>`${auctionBids.bidderId}::text`,
        })
        .from(auctionBids)
        .where(and(eq(auctionBids.auctionId, auction.auction_id), eq(auctionBids.status, 'VALID')))
        .orderBy(desc(auctionBids.bidAmount), asc(auctionBids.placedAt), asc(auctionBids.bidId))
        .limit(1);

      const previousLeader = highestRows[0] ?? null;
      const minimum =
        wholeVnd(previousLeader?.highest ?? auction.starting_price) +
        (previousLeader ? wholeVnd(auction.bid_increment) : 0n);
      if (wholeVnd(input.amount) < minimum) {
        throw new AppError(
          409,
          'BID_BELOW_MINIMUM',
          `Giá đặt tối thiểu là ${minimum.toString()} VNĐ.`,
        );
      }

      const configRows = await txOrm
        .select({ config_key: systemConfigs.configKey, config_value: systemConfigs.configValue })
        .from(systemConfigs)
        .where(
          and(
            eq(systemConfigs.configKey, 'ANTI_SNIPING_ENABLED'),
            eq(systemConfigs.isSecret, false),
          ),
        );
      const configValue = (key: string, fallback: string) => {
        const raw = configRows.find((row) => row.config_key === key)?.config_value;
        if (!raw) return fallback;
        try {
          return String(JSON.parse(raw));
        } catch {
          return raw;
        }
      };
      const antiSnipingEnabled = configValue('ANTI_SNIPING_ENABLED', 'true') === 'true';
      const extensionMinutes = 5;
      const eventId = randomUUID();

      const bidRows = await txOrm
        .insert(auctionBids)
        .values({
          auctionId: auction.auction_id,
          bidderId: userId,
          bidAmount: input.amount,
          status: 'VALID',
          idempotencyKey: input.idempotencyKey,
          placedAt: sql`CURRENT_TIMESTAMP`,
        })
        .returning({ bid_id: sql<string>`${auctionBids.uuid}::text` });

      const extendedEnd =
        antiSnipingEnabled &&
        extensionMinutes > 0 &&
        end.getTime() - now.getTime() <= extensionMinutes * 60_000 &&
        auction.extension_count < 10;

      const endAtRows = await txOrm
        .update(auctions)
        .set({
          currentPrice: input.amount,
          endAt: extendedEnd
            ? sql`GREATEST(${auctions.endAt}, clock_timestamp()) + (${extensionMinutes}::int * interval '1 minute')`
            : auctions.endAt,
          extensionCount: extendedEnd
            ? sql`${auctions.extensionCount} + 1`
            : auctions.extensionCount,
          rowVersion: sql`${auctions.rowVersion} + 1`,
          updatedAt: sql`CURRENT_TIMESTAMP`,
        })
        .where(eq(auctions.auctionId, auction.auction_id))
        .returning({ end_at: sql<Date | string>`${auctions.endAt} AT TIME ZONE 'UTC'` });

      const bidCountRows = await txOrm
        .select({ bid_count: sql<number>`COUNT(*)::int` })
        .from(auctionBids)
        .where(and(eq(auctionBids.auctionId, auction.auction_id), eq(auctionBids.status, 'VALID')));

      const bidId = bidRows[0]!.bid_id;
      const newEndAt = endAtRows[0]!.end_at;
      const extensionLimitReached = extendedEnd && auction.extension_count + 1 === 10;
      let extensionLimitUserIds: string[] = [];
      if (extensionLimitReached) {
        const recipients = await txOrm.execute<{ user_id: string }>(sql`
          SELECT DISTINCT bidder_id::text AS user_id
          FROM public.auction_bids
          WHERE auction_id = ${auction.auction_id}::bigint AND status = 'VALID'
          ORDER BY user_id
        `);
        extensionLimitUserIds = recipients.rows.map(row => row.user_id);
      }
      const payload = JSON.stringify({
        auctionId: auction.auction_uuid,
        bidId,
        bidderId: userId,
        amount: input.amount,
        endAt: iso(newEndAt),
        extensionApplied: extendedEnd,
      });

      await txOrm.insert(auditLogs).values({
        actorUserId: userId,
        action: 'AUCTION.BID',
        entityType: 'AUCTION',
        entityId: auction.auction_id,
        newValues: JSON.stringify({ amount: input.amount }),
        ipAddress: meta.ip,
        userAgent: meta.userAgent,
      });
      await txOrm.insert(eventLogs).values({
        eventId,
        eventType: 'BidPlaced',
        aggregateType: 'AUCTION',
        aggregateId: auction.auction_uuid,
        operatorUserId: userId,
        message: 'Bid placed',
        payload,
        traceId: meta.traceId,
        occurredAt: sql`CURRENT_TIMESTAMP`,
      });
      await txOrm.insert(integrationOutbox).values({
        eventId,
        eventType: 'BidPlaced',
        aggregateType: 'AUCTION',
        aggregateId: auction.auction_uuid,
        payload,
        correlationId: meta.traceId,
      });

      let outbidUserId: string | undefined;
      if (previousLeader?.bidder_id && previousLeader.bidder_id !== userId) {
        outbidUserId = previousLeader.bidder_id;
        const outbidEventId = randomUUID();
        const outbidPayload = JSON.stringify({
          auctionId: auction.auction_uuid,
          outbidUserId: previousLeader.bidder_id,
          bidId,
          amount: input.amount,
        });
        await txOrm.insert(integrationOutbox).values({
          eventId: outbidEventId,
          eventType: 'Outbid',
          aggregateType: 'AUCTION',
          aggregateId: auction.auction_uuid,
          payload: outbidPayload,
          correlationId: meta.traceId,
        });
        await txOrm.insert(notifications).values({
          userId: previousLeader.bidder_id,
          eventId: outbidEventId,
          notificationType: 'AUCTION_OUTBID',
          channel: 'IN_APP',
          status: 'SENT',
          mandatory: false,
          relatedEntityType: 'AUCTION',
          relatedEntityId: auction.auction_id,
          title: 'Bạn đã bị vượt giá',
          content: `trong phiên đấu giá ${auction.product_name}`,
          sentAt: sql`CURRENT_TIMESTAMP`,
        });
      }
      if (extensionLimitReached) {
        const limitEventId = randomUUID();
        const limitPayload = JSON.stringify({
          auctionId: auction.auction_uuid,
          endAt: iso(newEndAt),
          extensionCount: 10,
        });
        await txOrm.insert(eventLogs).values({
          eventId: limitEventId,
          eventType: 'AuctionExtensionLimitReached',
          aggregateType: 'AUCTION',
          aggregateId: auction.auction_uuid,
          operatorUserId: userId,
          message: 'Auction extension limit reached',
          payload: limitPayload,
          traceId: meta.traceId,
          occurredAt: sql`CURRENT_TIMESTAMP`,
        });
        await txOrm.insert(integrationOutbox).values({
          eventId: limitEventId,
          eventType: 'AuctionExtensionLimitReached',
          aggregateType: 'AUCTION',
          aggregateId: auction.auction_uuid,
          payload: limitPayload,
          correlationId: meta.traceId,
        });
        if (extensionLimitUserIds.length > 0) {
          await txOrm.insert(notifications).values(extensionLimitUserIds.map(recipientId => ({
            userId: recipientId,
            eventId: limitEventId,
            notificationType: 'AUCTION_EXTENSION_LIMIT',
            channel: 'IN_APP',
            status: 'SENT',
            mandatory: false,
            relatedEntityType: 'AUCTION',
            relatedEntityId: auction.auction_id,
            title: 'Phiên đấu giá sắp kết thúc',
            content: `Phiên đấu giá ${auction.product_name} sắp kết thúc và sẽ không được gia hạn thêm.`,
            sentAt: sql`CURRENT_TIMESTAMP`,
          })));
        }
      }

      await client.query('COMMIT');
      return {
        bid_id: bidId,
        auction_id: auction.auction_uuid,
        bid_amount: input.amount,
        current_price: input.amount,
        bid_increment: money(auction.bid_increment),
        bid_count: bidCountRows[0]!.bid_count,
        end_at: iso(newEndAt),
        status: 'ACTIVE',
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
      const txOrm = createOrm(client);
      await client.query('BEGIN');
      await client.query("SET LOCAL TIME ZONE 'UTC'");
      if (earlyEnd) await markAuctionDueForDemo(client, earlyEnd.auctionId);
      const configRows = await txOrm
        .select({ config_value: systemConfigs.configValue })
        .from(systemConfigs)
        .where(
          and(
            eq(systemConfigs.configKey, 'AUCTION_PAYMENT_DEADLINE_HOURS'),
            eq(systemConfigs.isSecret, false),
          ),
        );
      const configured = Number(configRows[0]?.config_value ?? '24');
      const paymentHours = Number.isFinite(configured)
        ? Math.min(Math.max(configured, 1), 720)
        : 24;

      const startedRows = earlyEnd ? [] : await txOrm
        .update(auctions)
        .set({
          status: 'ACTIVE',
          updatedAt: sql`CURRENT_TIMESTAMP`,
          rowVersion: sql`${auctions.rowVersion} + 1`,
        })
        .where(
          and(
            eq(auctions.status, 'SCHEDULED'),
            sql`${auctions.startAt} <= CURRENT_TIMESTAMP`,
            sql`${auctions.endAt} > CURRENT_TIMESTAMP`,
          ),
        )
        .returning({
          auction_id: sql<string>`${auctions.auctionId}::text`,
          auction_uuid: sql<string>`${auctions.uuid}::text`,
        });

      for (const auction of startedRows) {
        const eventId = randomUUID();
        const payload = JSON.stringify({ auctionId: auction.auction_uuid });
        await txOrm.insert(auctionStatusHistory).values({
          auctionId: auction.auction_id,
          oldStatus: 'SCHEDULED',
          newStatus: 'ACTIVE',
          changedBy: null,
          reason: 'Scheduled auction started',
        });
        await txOrm.insert(eventLogs).values({
          eventId,
          eventType: 'AuctionStarted',
          aggregateType: 'AUCTION',
          aggregateId: auction.auction_uuid,
          message: 'AuctionStarted',
          payload,
          occurredAt: sql`CURRENT_TIMESTAMP`,
        });
        await txOrm.insert(integrationOutbox).values({
          eventId,
          eventType: 'AuctionStarted',
          aggregateType: 'AUCTION',
          aggregateId: auction.auction_uuid,
          payload,
        });
      }

      const dueRes = await txOrm.execute<{
        auction_id: string;
        auction_uuid: string;
        auction_code: string;
        status: BuyerAuctionStatus;
        seller_id: string;
      }>(sql`
        SELECT a.auction_id::text, a.uuid::text AS auction_uuid,
          a.auction_code, a.status, a.seller_id::text
        FROM public.auctions a
        WHERE a.status IN ('ACTIVE', 'SCHEDULED', 'ENDED')
          AND ${earlyEnd ? sql`a.uuid = ${earlyEnd.auctionId}::uuid` : sql`a.end_at <= CURRENT_TIMESTAMP`}
          AND NOT EXISTS(SELECT 1 FROM auction_settlements done WHERE done.auction_id = a.auction_id)
        ORDER BY a.end_at, a.auction_id
        LIMIT ${limit}::int FOR UPDATE SKIP LOCKED
      `);
      if (earlyEnd && dueRes.rows.length !== 1) throw new AppError(409, 'AUCTION_NOT_RUNNING', 'Phiên không còn đủ điều kiện kết thúc sớm.');

      for (const auction of dueRes.rows) {
        const stock = new StockReservationService(new DrizzleStockReservationRepository(client));
        const highRows = await txOrm
          .select({
            bid_id: sql<string>`${auctionBids.bidId}::text`,
            bid_uuid: sql<string>`${auctionBids.uuid}::text`,
            bidder_id: sql<string>`${auctionBids.bidderId}::text`,
            amount: sql<string>`${auctionBids.bidAmount}::text`,
          })
          .from(auctionBids)
          .where(and(eq(auctionBids.auctionId, auction.auction_id), eq(auctionBids.status, 'VALID')))
          .orderBy(desc(auctionBids.bidAmount), asc(auctionBids.placedAt), asc(auctionBids.bidId))
          .limit(1);

        const winner = highRows[0] ?? null;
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

        await txOrm
          .update(auctions)
          .set({
            status: winner ? 'SETTLED' : 'ENDED',
            winnerUserId: winner?.bidder_id ?? null,
            winningBidId: winner?.bid_id ?? null,
            finalPrice: winner?.amount ?? null,
            paymentDeadlineAt: winner
              ? sql`CURRENT_TIMESTAMP + (${paymentHours}::int * interval '1 hour')`
              : null,
            settledAt: sql`CURRENT_TIMESTAMP`,
            updatedAt: sql`CURRENT_TIMESTAMP`,
            rowVersion: sql`${auctions.rowVersion} + 1`,
          })
          .where(eq(auctions.auctionId, auction.auction_id));

        if (winner) {
          const deadlineRows = await txOrm
            .select({ deadline: sql<Date | string>`${auctions.paymentDeadlineAt} AT TIME ZONE 'UTC'` })
            .from(auctions)
            .where(eq(auctions.auctionId, auction.auction_id));
          await stock.extendAuction(auction.auction_id, new Date(iso(deadlineRows[0]!.deadline)));
        }

        await txOrm.insert(auctionSettlements).values({
          auctionId: auction.auction_id,
          winnerUserId: winner?.bidder_id ?? null,
          winningBidId: winner?.bid_id ?? null,
          finalPrice: winner?.amount ?? null,
          status: winner ? 'PENDING' : 'FAILED',
          paymentDeadlineAt: winner
            ? sql`CURRENT_TIMESTAMP + (${paymentHours}::int * interval '1 hour')`
            : null,
          idempotencyKey: `auction-settlement:${auction.auction_uuid}`,
          settledAt: sql`CURRENT_TIMESTAMP`,
        });

        await txOrm.insert(auctionStatusHistory).values({
          auctionId: auction.auction_id,
          oldStatus: auction.status,
          newStatus: winner ? 'SETTLED' : 'ENDED',
          changedBy: earlyEnd?.actorId ?? null,
          reason: earlyEnd ? demoEndReason : winner
            ? 'Auction ended and winner determined'
            : 'Auction ended without valid bids',
        });
        if (earlyEnd) await auditDemoAuctionEnd(client, earlyEnd, winner ? 'SETTLED' : 'ENDED');

        await txOrm.insert(eventLogs).values({
          eventId,
          eventType,
          aggregateType: 'AUCTION',
          aggregateId: auction.auction_uuid,
          message: 'Auction settled',
          payload,
          occurredAt: sql`CURRENT_TIMESTAMP`,
        });

        await txOrm.insert(integrationOutbox).values({
          eventId,
          eventType,
          aggregateType: 'AUCTION',
          aggregateId: auction.auction_uuid,
          payload,
        });
        if (winner) {
          await txOrm.insert(notifications).values({
            userId: winner.bidder_id,
            eventId,
            notificationType: 'AUCTION_WON',
            channel: 'IN_APP',
            status: 'SENT',
            mandatory: true,
            relatedEntityType: 'AUCTION',
            relatedEntityId: auction.auction_id,
            title: 'Bạn đã thắng đấu giá!',
            content: `Phiên ${auction.auction_code}: Bạn đã thắng đấu giá! Vui lòng thanh toán trong vòng ${paymentHours} giờ.`,
            sentAt: sql`CURRENT_TIMESTAMP`,
          });
          notificationRecipients.add(winner.bidder_id);
        }
      }

      if (earlyEnd) {
        await client.query('COMMIT');
        for (const userId of notificationRecipients) onNotification?.(userId);
        return dueRes.rows.length;
      }
      const reminders = await txOrm.execute<{
        settlement_id: string;
        auction_id: string;
        auction_code: string;
        winner_user_id: string;
        reminder_minutes: number;
        payment_deadline_at: Date | string;
      }>(sql`
        SELECT s.settlement_id::text, s.auction_id::text, a.auction_code,
          s.winner_user_id::text, reminder.minutes AS reminder_minutes,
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
        LIMIT ${limit}::int FOR UPDATE OF s SKIP LOCKED
      `);
      for (const reminder of reminders.rows) {
        const label = reminder.reminder_minutes === 120
          ? '2 giờ'
          : reminder.reminder_minutes === 60
            ? '1 giờ'
            : `${reminder.reminder_minutes} phút`;
        await txOrm.insert(notifications).values({
          userId: reminder.winner_user_id,
          eventId: `auction-payment-reminder:${reminder.settlement_id}:${reminder.reminder_minutes}`,
          notificationType: 'AUCTION_PAYMENT_REMINDER',
          channel: 'IN_APP',
          status: 'SENT',
          mandatory: true,
          relatedEntityType: 'AUCTION',
          relatedEntityId: reminder.auction_id,
          title: 'Nhắc thanh toán đấu giá',
          content: `Phiên ${reminder.auction_code} còn ${label} để thanh toán trước hạn ${iso(reminder.payment_deadline_at)}.`,
          sentAt: sql`CURRENT_TIMESTAMP`,
        });
        notificationRecipients.add(reminder.winner_user_id);
      }

      const penaltyRows = await txOrm
        .select({ config_value: systemConfigs.configValue })
        .from(systemConfigs)
        .where(
          and(
            eq(systemConfigs.configKey, 'PAYMENT_TIMEOUT_PENALTY_SCORE'),
            eq(systemConfigs.isSecret, false),
          ),
        );
      const configuredPenalty = Number(penaltyRows[0]?.config_value ?? '10');
      const penaltyScore = Number.isFinite(configuredPenalty)
        ? Math.min(Math.max(configuredPenalty, 0), 100)
        : 10;

      const timedOutRes = await txOrm.execute<{
        auction_id: string;
        auction_uuid: string;
        winner_user_id: string;
        order_id: string | null;
      }>(sql`
        SELECT s.auction_id::text, a.uuid::text AS auction_uuid,
          s.winner_user_id::text, s.order_id::text
        FROM public.auction_settlements s
        JOIN public.auctions a ON a.auction_id = s.auction_id
        WHERE s.status = 'PENDING' AND s.winner_user_id IS NOT NULL
          AND s.payment_deadline_at <= CURRENT_TIMESTAMP
          AND (s.order_id IS NULL OR EXISTS (
            SELECT 1 FROM public.orders o
            WHERE o.order_id = s.order_id AND o.status NOT IN ('PAID', 'SHIPPING', 'COMPLETED')
              AND NOT EXISTS(SELECT 1 FROM payments pay WHERE pay.order_id = o.order_id AND pay.status = 'SUCCEEDED')
          ))
        ORDER BY s.payment_deadline_at, s.settlement_id
        LIMIT ${limit}::int FOR UPDATE OF s SKIP LOCKED
      `);

      for (const settlement of timedOutRes.rows) {
        await new StockReservationService(new DrizzleStockReservationRepository(client)).release(
          settlement.order_id
            ? { type: 'ORDER', id: settlement.order_id }
            : { type: 'AUCTION', id: settlement.auction_id },
          true,
        );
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
        await txOrm
          .update(auctionSettlements)
          .set({ status: 'PAYMENT_TIMEOUT' })
          .where(
            and(
              eq(auctionSettlements.auctionId, settlement.auction_id),
              eq(auctionSettlements.status, 'PENDING'),
            ),
          );
        if (penaltyScore > 0) {
          const updatedRep = await txOrm.execute<{ new_score: string; new_trust: string }>(sql`
            UPDATE public.users
            SET reputation_score = GREATEST(0, COALESCE(reputation_score, 85.00) - ${penaltyScore}::numeric),
                trust_level = CASE
                  WHEN GREATEST(0, COALESCE(reputation_score, 85.00) - ${penaltyScore}::numeric) >= 70 THEN 'HIGH'
                  WHEN GREATEST(0, COALESCE(reputation_score, 85.00) - ${penaltyScore}::numeric) >= 50 THEN 'NORMAL'
                  WHEN GREATEST(0, COALESCE(reputation_score, 85.00) - ${penaltyScore}::numeric) >= 40 THEN 'LOW'
                  ELSE 'RESTRICTED'
                END,
                updated_at = CURRENT_TIMESTAMP
            WHERE user_id = ${settlement.winner_user_id}::bigint
            RETURNING reputation_score::text AS new_score, trust_level AS new_trust
          `);
          const newScore = updatedRep.rows[0]?.new_score ?? '75.00';
          const newTrust = updatedRep.rows[0]?.new_trust ?? 'HIGH';
          await txOrm
            .insert(reputationSummaries)
            .values({
              userId: settlement.winner_user_id,
              reputationScore: newScore,
              trustLevel: newTrust,
              updatedAt: sql`CURRENT_TIMESTAMP`,
            })
            .onConflictDoUpdate({
              target: reputationSummaries.userId,
              set: {
                reputationScore: newScore,
                trustLevel: newTrust,
                updatedAt: sql`CURRENT_TIMESTAMP`,
              },
            });
        }
        const eventId = randomUUID();
        const payload = JSON.stringify({
          auctionId: settlement.auction_uuid,
          winnerUserId: settlement.winner_user_id,
          penaltyScore,
        });
        await txOrm.insert(eventLogs).values({
          eventId,
          eventType: 'AuctionPaymentTimeout',
          aggregateType: 'AUCTION',
          aggregateId: settlement.auction_uuid,
          message: 'AuctionPaymentTimeout',
          payload,
          occurredAt: sql`CURRENT_TIMESTAMP`,
        });
        await txOrm.insert(integrationOutbox).values({
          eventId,
          eventType: 'AuctionPaymentTimeout',
          aggregateType: 'AUCTION',
          aggregateId: settlement.auction_uuid,
          payload,
        });
      }

      await client.query('COMMIT');
      for (const userId of notificationRecipients) onNotification?.(userId);
      return dueRes.rows.length + startedRows.length + reminders.rows.length + timedOutRes.rows.length;
    } catch (error) {
      await client.query('ROLLBACK').catch(() => undefined);
      throw error;
    } finally {
      client.release();
    }
  }
}
