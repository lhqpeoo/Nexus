import { and, desc, eq, inArray, isNull, or, sql } from 'drizzle-orm';
import { randomUUID } from 'node:crypto';
import type pg from 'pg';
import { createOrm, type OrmDatabase } from '../../db/orm.js';
import {
  auctionBids,
  auctions,
  auctionStatusHistory,
  auditLogs,
  integrationOutbox,
  inventory,
  products,
  productSkus,
  systemConfigs,
} from '../../db/schema.js';
import { AppError } from '../../shared/errors.js';
import { utcTimestamp } from '../../shared/utc-timestamp.js';
import { wholeVnd } from '../../shared/utils/numeric-parser.js';
import { DrizzleStockReservationRepository } from '../fulfillment/drizzle-stock-reservation-repository.js';
import { StockReservationService } from '../fulfillment/stock-reservation-service.js';
import type { RequestMeta } from '../user/types/auth.js';
import type {
  AuctionCreateContext,
  AuctionCreateOptions,
  AuctionCreateProduct,
  CancelSellerAuctionResult,
  CreateSellerAuctionInput,
  SellerAuctionCardItem,
  SellerAuctionDetail,
  SellerAuctionListResult,
  SellerAuctionQuery,
  SellerAuctionRepository,
  UpdateSellerAuctionInput,
} from './seller-auction-types.js';

const toIso = (value: Date | string): string => utcTimestamp(value);

const formatVnd = (value: string): string => wholeVnd(value).toString();
const formatNullableVnd = (value: string | null): string | null =>
  value !== null ? wholeVnd(value).toString() : null;

const EDITABLE_STATUSES = new Set(['DRAFT', 'SCHEDULED']);
const CANCELLABLE_STATUSES = new Set(['DRAFT', 'SCHEDULED', 'PENDING', 'ACTIVE']);

export class DrizzleSellerAuctionRepository implements SellerAuctionRepository {
  private readonly orm: OrmDatabase;

  constructor(private readonly pool: pg.Pool) {
    this.orm = createOrm(pool);
  }

  private async syncStock(
    client: pg.PoolClient,
    txOrm: OrmDatabase,
    auctionId: string,
    status: string,
    endAt?: Date,
  ) {
    const stock = new StockReservationService(new DrizzleStockReservationRepository(client));
    if (status === 'DRAFT' || status === 'CANCELLED') {
      return stock.release({ type: 'AUCTION', id: auctionId });
    }
    if (endAt) {
      const rows = await txOrm
        .select({ id: sql<string>`${auctions.skuId}::text` })
        .from(auctions)
        .where(eq(auctions.auctionId, auctionId));
      await stock.holdAuction(auctionId, rows[0]!.id, endAt);
    }
  }

  /**
   * SRS Section 3.5.1 Lifecycle Management:
   * Tự động chuyển SCHEDULED -> ACTIVE khi đến start_at, và SCHEDULED/ACTIVE -> ENDED khi đến end_at.
   */
  private async syncLifecycleBySeller(db: OrmDatabase, sellerId: string): Promise<void> {
    await db.execute(sql`
      UPDATE public.auctions
      SET auction_code = 'AUC-' || UPPER(SUBSTRING(REPLACE(SUBSTRING(auction_code FROM 5), '-', '') FROM 1 FOR 8))
      WHERE seller_id = ${sellerId}::bigint
        AND LENGTH(auction_code) > 20
        AND auction_code LIKE 'AUC-%'
    `);

    await db.execute(sql`
      WITH activated AS (
        UPDATE public.auctions
        SET status = 'ACTIVE',
            updated_at = CURRENT_TIMESTAMP,
            row_version = row_version + 1
        WHERE seller_id = ${sellerId}::bigint
          AND status = 'SCHEDULED'
          AND start_at <= CURRENT_TIMESTAMP
          AND end_at > CURRENT_TIMESTAMP
        RETURNING auction_id
      )
      INSERT INTO public.auction_status_history (
        auction_id,
        old_status,
        new_status,
        changed_by,
        reason,
        created_at
      )
      SELECT
        auction_id,
        'SCHEDULED',
        'ACTIVE',
        ${sellerId}::bigint,
        'Tự động mở phiên đấu giá khi đến thời gian bắt đầu (SRS 3.5.1)',
        CURRENT_TIMESTAMP
      FROM activated
    `);

    await db.execute(sql`
      WITH ended AS (
        UPDATE public.auctions
        SET status = 'ENDED',
            updated_at = CURRENT_TIMESTAMP,
            row_version = row_version + 1
        WHERE seller_id = ${sellerId}::bigint
          AND status IN ('SCHEDULED', 'ACTIVE')
          AND end_at <= CURRENT_TIMESTAMP
        RETURNING auction_id, status AS new_status
      )
      INSERT INTO public.auction_status_history (
        auction_id,
        old_status,
        new_status,
        changed_by,
        reason,
        created_at
      )
      SELECT
        auction_id,
        'ACTIVE',
        'ENDED',
        ${sellerId}::bigint,
        'Tự động kết thúc phiên đấu giá khi đến thời gian kết thúc (SRS 3.5.1)',
        CURRENT_TIMESTAMP
      FROM ended
    `);
  }

  private async createContext(txOrm: OrmDatabase, sellerId: string): Promise<AuctionCreateContext> {
    await this.syncLifecycleBySeller(txOrm, sellerId);
    const userRes = await txOrm.execute<{
      now: Date;
      reputation: string;
      active: boolean;
      activeCount: number;
    }>(sql`
      SELECT clock_timestamp() AS now,
        COALESCE(r.reputation_score, u.reputation_score)::text AS reputation,
        (u.deleted_at IS NULL AND u.status = 'ACTIVE' AND (u.locked_until IS NULL OR u.locked_until <= clock_timestamp())
         AND EXISTS(SELECT 1 FROM public.user_roles ur JOIN public.roles role ON role.role_id = ur.role_id
           JOIN public.role_permissions rp ON rp.role_id = role.role_id JOIN public.permissions p ON p.permission_id = rp.permission_id
           WHERE ur.user_id = u.user_id AND role.role_code = 'SELLER' AND role.deleted_at IS NULL AND p.permission_code = 'AUCTION.CREATE')) AS active,
        (SELECT count(*)::int FROM public.auctions a WHERE a.seller_id = u.user_id AND a.status IN ('ACTIVE', 'SCHEDULED')) AS "activeCount"
      FROM public.users u
      LEFT JOIN public.reputation_summaries r ON r.user_id = u.user_id
      WHERE u.user_id = ${sellerId}::bigint
    `);
    const row = userRes.rows[0];
    if (!row) throw new AppError(403, 'SELLER_UNAVAILABLE', 'Không tìm thấy tài khoản Seller hợp lệ.');

    const configRows = await txOrm
      .select({ key: systemConfigs.configKey, value: systemConfigs.configValue })
      .from(systemConfigs)
      .where(
        and(
          eq(systemConfigs.isSecret, false),
          inArray(systemConfigs.configKey, [
            'FEATURE_AUCTION_ENABLED',
            'PRODUCT_AUCTION_ENABLED',
            'FEATURE_REPUTATION_ENFORCEMENT',
            'MIN_REPUTATION_TO_SELL',
            'MAX_ACTIVE_AUCTIONS_PER_SELLER',
            'AUCTION_MIN_DURATION_MINUTES',
            'AUCTION_MAX_DURATION_HOURS',
            'DEFAULT_BID_INCREMENT',
          ]),
        ),
      );
    return {
      ...row,
      now: toIso(row.now),
      config: Object.fromEntries(configRows.map((item) => [item.key, item.value])),
    };
  }

  async createOptions(sellerId: string, query: SellerAuctionQuery): Promise<AuctionCreateOptions> {
    const client = await this.pool.connect();
    try {
      const txOrm = createOrm(client);
      const context = await this.createContext(txOrm, sellerId);
      const searchPattern = `%${query.q ?? ''}%`;
      const whereCondition = sql`
        p.seller_id = ${sellerId}::bigint
        AND p.deleted_at IS NULL
        AND p.status = 'ACTIVE'
        AND (p.product_name ILIKE ${searchPattern} OR p.uuid::text ILIKE ${searchPattern})
        AND NOT EXISTS (
          SELECT 1 FROM public.auctions a
          WHERE a.product_id = p.product_id AND a.status IN ('ACTIVE', 'SCHEDULED')
        )
        AND EXISTS (
          SELECT 1 FROM public.product_skus s
          JOIN public.inventory i ON i.sku_id = s.sku_id
          WHERE s.product_id = p.product_id AND s.status = 'ACTIVE' AND i.available_quantity > 0
        )
      `;
      const countRes = await txOrm.execute<{ count: number }>(
        sql`SELECT count(*)::int AS count FROM public.products p WHERE ${whereCondition}`,
      );
      const offset = (query.page - 1) * query.pageSize;
      const productsRes = await txOrm.execute<AuctionCreateProduct & Record<string, unknown>>(sql`
        SELECT
          p.uuid::text AS "productId",
          p.product_name AS "productName",
          (
            SELECT jsonb_agg(
              jsonb_build_object(
                'skuId', s.uuid::text,
                'skuCode', s.sku_code,
                'label', COALESCE(s.variant_name, s.sku_code),
                'price', s.price::text,
                'availableQuantity', (
                  SELECT COALESCE(sum(GREATEST(i.available_quantity, 0)), 0)
                  FROM public.inventory i
                  WHERE i.sku_id = s.sku_id
                )
              ) ORDER BY s.sku_id
            )
            FROM public.product_skus s
            WHERE s.product_id = p.product_id
              AND s.status = 'ACTIVE'
              AND EXISTS (
                SELECT 1 FROM public.inventory i
                WHERE i.sku_id = s.sku_id AND i.available_quantity > 0
              )
          ) AS skus
        FROM public.products p
        WHERE ${whereCondition}
        ORDER BY p.created_at DESC, p.product_id DESC
        LIMIT ${query.pageSize} OFFSET ${offset}
      `);
      return {
        context,
        items: productsRes.rows,
        page: query.page,
        totalPages: Math.ceil((countRes.rows[0]?.count ?? 0) / query.pageSize),
      };
    } finally {
      client.release();
    }
  }

  async listBySeller(
    sellerId: string,
    query: SellerAuctionQuery,
  ): Promise<SellerAuctionListResult> {
    await this.syncLifecycleBySeller(this.orm, sellerId);

    const conditions = [eq(auctions.sellerId, sellerId), isNull(products.deletedAt)];
    if (query.status) {
      conditions.push(eq(auctions.status, query.status));
    }
    if (query.q) {
      const escaped = `%${query.q.replace(/[\\%_]/g, '\\$&')}%`;
      conditions.push(
        sql`(${auctions.auctionCode} ILIKE ${escaped} ESCAPE '\\' OR ${products.productName} ILIKE ${escaped} ESCAPE '\\')`,
      );
    }

    const whereExpr = and(...conditions);

    const countRows = await this.orm
      .select({ total: sql<number>`COUNT(*)::int` })
      .from(auctions)
      .innerJoin(products, eq(products.productId, auctions.productId))
      .where(whereExpr);

    const totalItems = countRows[0]?.total ?? 0;
    const totalPages = totalItems === 0 ? 0 : Math.ceil(totalItems / query.pageSize);
    const offset = (query.page - 1) * query.pageSize;

    const rows = await this.orm
      .select({
        auction_id: sql<string>`${auctions.uuid}::text`,
        auction_code: auctions.auctionCode,
        product_name: products.productName,
        starting_price: sql<string>`${auctions.startingPrice}::text`,
        current_price: sql<string>`${auctions.currentPrice}::text`,
        start_at: auctions.startAt,
        end_at: auctions.endAt,
        status: auctions.status,
      })
      .from(auctions)
      .innerJoin(products, eq(products.productId, auctions.productId))
      .where(whereExpr)
      .orderBy(desc(auctions.createdAt), desc(auctions.auctionId))
      .limit(query.pageSize)
      .offset(offset);

    return {
      items: rows.map((row) => ({
        auction_id: row.auction_id,
        auction_code: row.auction_code,
        product_name: row.product_name,
        starting_price: formatVnd(row.starting_price),
        current_price: formatVnd(row.current_price),
        start_at: toIso(row.start_at),
        end_at: toIso(row.end_at),
        status: row.status,
      })),
      totalItems,
      page: query.page,
      pageSize: query.pageSize,
      totalPages,
    };
  }

  async findDetailBySeller(
    sellerId: string,
    auctionId: string,
  ): Promise<SellerAuctionDetail | null> {
    await this.syncLifecycleBySeller(this.orm, sellerId);

    const detailRows = await this.orm
      .select({
        internal_auction_id: sql<string>`${auctions.auctionId}::text`,
        auction_id: sql<string>`${auctions.uuid}::text`,
        auction_code: auctions.auctionCode,
        product_id: sql<string>`${products.uuid}::text`,
        product_name: products.productName,
        sku_id: sql<string>`${productSkus.uuid}::text`,
        sku_code: productSkus.skuCode,
        image_url: sql<string | null>`(
          SELECT pi.image_url
          FROM public.product_images pi
          WHERE pi.product_id = ${products.productId}
          ORDER BY pi.is_primary DESC, pi.sort_order ASC, pi.image_id ASC
          LIMIT 1
        )`,
        starting_price: sql<string>`${auctions.startingPrice}::text`,
        current_price: sql<string>`${auctions.currentPrice}::text`,
        bid_increment: sql<string>`${auctions.bidIncrement}::text`,
        reserve_price: sql<string | null>`${auctions.reservePrice}::text`,
        final_price: sql<string | null>`${auctions.finalPrice}::text`,
        start_at: auctions.startAt,
        end_at: auctions.endAt,
        original_end_at: auctions.originalEndAt,
        visibility: auctions.visibility,
        status: auctions.status,
        cancellation_reason: auctions.cancellationReason,
        settled_at: auctions.settledAt,
        extension_count: auctions.extensionCount,
        max_extension_count: auctions.maxExtensionCount,
        bid_count: sql<number>`(
          SELECT COUNT(*)::int
          FROM public.auction_bids ab
          WHERE ab.auction_id = ${auctions.auctionId}
            AND ab.status = 'VALID'
        )`,
        created_at: auctions.createdAt,
        updated_at: auctions.updatedAt,
      })
      .from(auctions)
      .innerJoin(
        products,
        and(eq(products.productId, auctions.productId), isNull(products.deletedAt)),
      )
      .innerJoin(productSkus, eq(productSkus.skuId, auctions.skuId))
      .where(
        and(
          eq(auctions.sellerId, sellerId),
          or(
            sql`${auctions.uuid}::text = ${auctionId}`,
            sql`${auctions.auctionId}::text = ${auctionId}`,
          ),
        ),
      )
      .limit(1);

    const row = detailRows[0];
    if (!row) {
      return null;
    }

    const [bidsRows, historyRows] = await Promise.all([
      this.orm
        .select({
          bid_id: sql<string>`${auctionBids.uuid}::text`,
          bid_amount: sql<string>`${auctionBids.bidAmount}::text`,
          status: auctionBids.status,
          placed_at: auctionBids.placedAt,
        })
        .from(auctionBids)
        .where(eq(auctionBids.auctionId, row.internal_auction_id))
        .orderBy(desc(auctionBids.placedAt), desc(auctionBids.bidId))
        .limit(20),
      this.orm
        .select({
          old_status: auctionStatusHistory.oldStatus,
          new_status: auctionStatusHistory.newStatus,
          reason: auctionStatusHistory.reason,
          created_at: auctionStatusHistory.createdAt,
        })
        .from(auctionStatusHistory)
        .where(eq(auctionStatusHistory.auctionId, row.internal_auction_id))
        .orderBy(
          desc(auctionStatusHistory.createdAt),
          desc(auctionStatusHistory.auctionStatusHistoryId),
        )
        .limit(20),
    ]);

    return {
      auction_id: row.auction_id,
      auction_code: row.auction_code,
      product_id: row.product_id,
      product_name: row.product_name,
      sku_id: row.sku_id,
      sku_code: row.sku_code,
      image_url: row.image_url,
      starting_price: formatVnd(row.starting_price),
      current_price: formatVnd(row.current_price),
      bid_increment: formatVnd(row.bid_increment),
      reserve_price: formatNullableVnd(row.reserve_price),
      final_price: formatNullableVnd(row.final_price),
      start_at: toIso(row.start_at),
      end_at: toIso(row.end_at),
      original_end_at: toIso(row.original_end_at),
      visibility: row.visibility,
      status: row.status,
      cancellation_reason: row.cancellation_reason,
      settled_at: row.settled_at ? toIso(row.settled_at) : null,
      extension_count: row.extension_count,
      max_extension_count: row.max_extension_count,
      bid_count: row.bid_count,
      created_at: toIso(row.created_at),
      updated_at: toIso(row.updated_at),
      recent_bids: bidsRows.map((bid) => ({
        bid_id: bid.bid_id,
        bid_amount: formatVnd(bid.bid_amount),
        status: bid.status,
        placed_at: toIso(bid.placed_at),
      })),
      status_history: historyRows.map((item) => ({
        old_status: item.old_status,
        new_status: item.new_status,
        reason: item.reason,
        created_at: toIso(item.created_at),
      })),
    };
  }

  async createBySeller(
    sellerId: string,
    input: CreateSellerAuctionInput,
    meta: RequestMeta,
    validate: (context: AuctionCreateContext) => void,
  ): Promise<SellerAuctionCardItem> {
    const client = await this.pool.connect();
    try {
      const txOrm = createOrm(client);
      await client.query('BEGIN');
      await client.query("SET LOCAL TIME ZONE 'UTC'");
      await client.query("SET LOCAL lock_timeout='3s'");
      await client.query("SET LOCAL statement_timeout='10s'");
      await txOrm.execute(
        sql`SELECT pg_advisory_xact_lock(hashtextextended('auction-create:' || ${sellerId}, 0))`,
      );
      validate(await this.createContext(txOrm, sellerId));

      const productLookup = await txOrm.execute<{
        product_id: string;
        product_name: string;
        sku_id: string;
        status: string;
      }>(sql`
        SELECT
          p.product_id::text AS product_id,
          p.product_name,
          p.status,
          ps.sku_id::text AS sku_id
        FROM public.products p
        INNER JOIN public.product_skus ps
          ON ps.product_id = p.product_id
        WHERE p.seller_id = ${sellerId}::bigint
          AND p.deleted_at IS NULL
          AND (p.uuid::text = ${input.product_id} OR p.product_id::text = ${input.product_id})
          AND ps.status = 'ACTIVE'
          AND (${input.sku_id ?? null}::text IS NULL OR ps.uuid::text = ${input.sku_id ?? null} OR ps.sku_id::text = ${input.sku_id ?? null})
        ORDER BY ps.sku_id ASC
        LIMIT 2
        FOR UPDATE OF p
      `);

      const product = productLookup.rows[0];
      if (!product) {
        throw new AppError(
          404,
          'PRODUCT_NOT_FOUND',
          'Không tìm thấy sản phẩm hợp lệ thuộc quyền sở hữu của Seller.',
        );
      }

      if (product.status !== 'ACTIVE') {
        throw new AppError(
          409,
          'PRODUCT_UNAVAILABLE',
          'Chỉ sản phẩm đang hoạt động mới được đưa lên đấu giá.',
        );
      }
      if (productLookup.rows.length > 1) {
        throw new AppError(400, 'AUCTION_SKU_REQUIRED', 'Vui lòng chọn SKU cụ thể để đấu giá.');
      }

      const duplicate = await txOrm
        .select({ auctionId: auctions.auctionId })
        .from(auctions)
        .where(
          and(
            eq(auctions.productId, product.product_id),
            inArray(auctions.status, ['ACTIVE', 'SCHEDULED']),
          ),
        )
        .limit(1);
      if (duplicate.length) {
        throw new AppError(
          409,
          'PRODUCT_AUCTION_EXISTS',
          'Sản phẩm đã có phiên đấu giá đang hoạt động hoặc lên lịch.',
        );
      }

      const stockRows = await txOrm
        .select({
          available: sql<string>`COALESCE(sum(GREATEST(${inventory.availableQuantity}, 0)), 0)::text`,
        })
        .from(inventory)
        .where(eq(inventory.skuId, product.sku_id));
      if (Number(stockRows[0]?.available ?? 0) < 1) {
        throw new AppError(
          409,
          'AUCTION_OUT_OF_STOCK',
          'SKU đã hết tồn kho khả dụng. Vui lòng chọn SKU khác.',
        );
      }

      const auctionCode = `AUC-${randomUUID().slice(0, 8).toUpperCase()}`;

      const inserted = await txOrm
        .insert(auctions)
        .values({
          auctionCode,
          productId: product.product_id,
          skuId: product.sku_id,
          sellerId,
          startingPrice: input.starting_price,
          currentPrice: input.starting_price,
          bidIncrement: input.bid_increment,
          reservePrice: input.reserve_price ?? null,
          startAt: sql`${input.start_at}::timestamp`,
          endAt: sql`${input.end_at}::timestamp`,
          originalEndAt: sql`${input.end_at}::timestamp`,
          visibility: 'PUBLIC',
          status: input.status,
        })
        .returning({
          internal_id: sql<string>`${auctions.auctionId}::text`,
          auction_id: sql<string>`${auctions.uuid}::text`,
          auction_code: auctions.auctionCode,
          starting_price: sql<string>`${auctions.startingPrice}::text`,
          current_price: sql<string>`${auctions.currentPrice}::text`,
          start_at: auctions.startAt,
          end_at: auctions.endAt,
          status: auctions.status,
        });

      const created = inserted[0]!;
      await this.syncStock(client, txOrm, created.internal_id, created.status, new Date(input.end_at));

      await txOrm.insert(auctionStatusHistory).values({
        auctionId: created.internal_id,
        oldStatus: null,
        newStatus: created.status,
        changedBy: sellerId,
        reason: 'Tạo mới phiên đấu giá',
        createdAt: sql`CURRENT_TIMESTAMP`,
      });

      await txOrm.insert(auditLogs).values({
        actorUserId: sellerId,
        action: 'AUCTION.CREATE',
        entityType: 'AUCTION',
        entityId: created.internal_id,
        newValues: JSON.stringify({ auction_code: created.auction_code, status: created.status }),
        ipAddress: meta.ip,
        userAgent: meta.userAgent,
        createdAt: sql`CURRENT_TIMESTAMP`,
      });

      for (const event of created.status === 'SCHEDULED'
        ? ['AuctionCreated', 'AuctionScheduled']
        : ['AuctionCreated']) {
        await txOrm.insert(integrationOutbox).values({
          eventId: randomUUID(),
          eventType: event,
          aggregateType: 'AUCTION',
          aggregateId: created.auction_id,
          payload: JSON.stringify({ auctionId: created.auction_id, status: created.status }),
          correlationId: meta.traceId,
        });
      }

      await client.query('COMMIT');

      return {
        auction_id: created.auction_id,
        auction_code: created.auction_code,
        product_name: product.product_name,
        starting_price: formatVnd(created.starting_price),
        current_price: formatVnd(created.current_price),
        start_at: toIso(created.start_at),
        end_at: toIso(created.end_at),
        status: created.status,
      };
    } catch (error) {
      await client.query('ROLLBACK').catch(() => undefined);
      throw error;
    } finally {
      client.release();
    }
  }

  async updateBySeller(
    sellerId: string,
    auctionId: string,
    input: UpdateSellerAuctionInput,
    meta: RequestMeta,
  ): Promise<SellerAuctionCardItem> {
    const client = await this.pool.connect();
    try {
      const txOrm = createOrm(client);
      await client.query('BEGIN');
      await client.query("SET LOCAL TIME ZONE 'UTC'");
      await this.syncLifecycleBySeller(txOrm, sellerId);

      const lockRows = await txOrm
        .select({
          internal_id: sql<string>`${auctions.auctionId}::text`,
          auction_id: sql<string>`${auctions.uuid}::text`,
          auction_code: auctions.auctionCode,
          product_name: products.productName,
          status: auctions.status,
        })
        .from(auctions)
        .innerJoin(
          products,
          and(eq(products.productId, auctions.productId), isNull(products.deletedAt)),
        )
        .where(
          and(
            eq(auctions.sellerId, sellerId),
            or(
              sql`${auctions.uuid}::text = ${auctionId}`,
              sql`${auctions.auctionId}::text = ${auctionId}`,
            ),
          ),
        )
        .for('update', { of: auctions });

      const locked = lockRows[0];
      if (!locked) {
        throw new AppError(
          404,
          'AUCTION_NOT_FOUND',
          'Không tìm thấy phiên đấu giá thuộc quyền quản lý của Seller.',
        );
      }

      if (!EDITABLE_STATUSES.has(locked.status)) {
        throw new AppError(
          409,
          'AUCTION_EDIT_LOCKED',
          'Chỉ có thể chỉnh sửa cấu hình trước khi phiên đấu giá bắt đầu (trạng thái DRAFT hoặc SCHEDULED).',
        );
      }

      const requestedStatus = input.status ?? locked.status;
      const startMs = new Date(input.start_at).getTime();
      const nowMs = Date.now();
      const nextStatus =
        requestedStatus === 'SCHEDULED' && startMs <= nowMs ? 'ACTIVE' : requestedStatus;

      const updatedRows = await txOrm
        .update(auctions)
        .set({
          startingPrice: input.starting_price,
          currentPrice: input.starting_price,
          bidIncrement: input.bid_increment,
          reservePrice: input.reserve_price ?? null,
          startAt: sql`${input.start_at}::timestamp`,
          endAt: sql`${input.end_at}::timestamp`,
          originalEndAt: sql`${input.end_at}::timestamp`,
          status: nextStatus,
          updatedAt: sql`CURRENT_TIMESTAMP`,
          rowVersion: sql`${auctions.rowVersion} + 1`,
        })
        .where(eq(auctions.auctionId, locked.internal_id))
        .returning({
          starting_price: sql<string>`${auctions.startingPrice}::text`,
          current_price: sql<string>`${auctions.currentPrice}::text`,
          start_at: auctions.startAt,
          end_at: auctions.endAt,
          status: auctions.status,
        });

      await this.syncStock(client, txOrm, locked.internal_id, nextStatus, new Date(input.end_at));
      if (nextStatus !== locked.status) {
        await txOrm.insert(auctionStatusHistory).values({
          auctionId: locked.internal_id,
          oldStatus: locked.status,
          newStatus: nextStatus,
          changedBy: sellerId,
          reason: 'Cập nhật trạng thái cấu hình phiên đấu giá trước khi mở phiên',
          createdAt: sql`CURRENT_TIMESTAMP`,
        });
      }

      await txOrm.insert(auditLogs).values({
        actorUserId: sellerId,
        action: 'AUCTION_UPDATED',
        entityType: 'AUCTION',
        entityId: locked.internal_id,
        newValues: JSON.stringify(input),
        ipAddress: meta.ip,
        userAgent: meta.userAgent,
        createdAt: sql`CURRENT_TIMESTAMP`,
      });

      await client.query('COMMIT');

      const updated = updatedRows[0]!;
      return {
        auction_id: locked.auction_id,
        auction_code: locked.auction_code,
        product_name: locked.product_name,
        starting_price: formatVnd(updated.starting_price),
        current_price: formatVnd(updated.current_price),
        start_at: toIso(updated.start_at),
        end_at: toIso(updated.end_at),
        status: updated.status,
      };
    } catch (error) {
      await client.query('ROLLBACK').catch(() => undefined);
      throw error;
    } finally {
      client.release();
    }
  }

  async cancelBySeller(
    sellerId: string,
    auctionId: string,
    reason: string,
    meta: RequestMeta,
  ): Promise<CancelSellerAuctionResult> {
    const client = await this.pool.connect();
    try {
      const txOrm = createOrm(client);
      await client.query('BEGIN');
      await client.query("SET LOCAL TIME ZONE 'UTC'");
      await this.syncLifecycleBySeller(txOrm, sellerId);

      const lockRows = await txOrm
        .select({
          internal_auction_id: sql<string>`${auctions.auctionId}::text`,
          auction_id: sql<string>`${auctions.uuid}::text`,
          auction_code: auctions.auctionCode,
          status: auctions.status,
          winner_user_id: sql<string | null>`${auctions.winnerUserId}::text`,
        })
        .from(auctions)
        .innerJoin(
          products,
          and(eq(products.productId, auctions.productId), isNull(products.deletedAt)),
        )
        .where(
          and(
            eq(auctions.sellerId, sellerId),
            or(
              sql`${auctions.uuid}::text = ${auctionId}`,
              sql`${auctions.auctionId}::text = ${auctionId}`,
            ),
          ),
        )
        .for('update', { of: auctions });

      const locked = lockRows[0];
      if (!locked) {
        throw new AppError(
          404,
          'AUCTION_NOT_FOUND',
          'Không tìm thấy phiên đấu giá thuộc quyền quản lý của Seller.',
        );
      }

      if (locked.status === 'CANCELLED') {
        throw new AppError(
          409,
          'AUCTION_ALREADY_CANCELLED',
          'Phiên đấu giá này đã được hủy trước đó.',
        );
      }

      if (!CANCELLABLE_STATUSES.has(locked.status) || locked.winner_user_id !== null) {
        throw new AppError(
          409,
          'AUCTION_CANNOT_CANCEL',
          'Chỉ có thể hủy phiên đấu giá khi chưa kết thúc hoặc chưa xác định người thắng cuộc.',
        );
      }

      const updatedRows = await txOrm
        .update(auctions)
        .set({
          status: 'CANCELLED',
          cancelledBy: sellerId,
          cancellationReason: reason,
          updatedAt: sql`CURRENT_TIMESTAMP`,
          rowVersion: sql`${auctions.rowVersion} + 1`,
        })
        .where(eq(auctions.auctionId, locked.internal_auction_id))
        .returning({ updated_at: auctions.updatedAt });

      await txOrm.insert(auctionStatusHistory).values({
        auctionId: locked.internal_auction_id,
        oldStatus: locked.status,
        newStatus: 'CANCELLED',
        changedBy: sellerId,
        reason,
        createdAt: sql`CURRENT_TIMESTAMP`,
      });

      await txOrm.insert(auditLogs).values({
        actorUserId: sellerId,
        action: 'AUCTION_CANCELLED',
        entityType: 'AUCTION',
        entityId: locked.internal_auction_id,
        oldValues: JSON.stringify({ status: locked.status }),
        newValues: JSON.stringify({ status: 'CANCELLED', cancellation_reason: reason }),
        ipAddress: meta.ip,
        userAgent: meta.userAgent,
        createdAt: sql`CURRENT_TIMESTAMP`,
      });

      await this.syncStock(client, txOrm, locked.internal_auction_id, 'CANCELLED');
      await client.query('COMMIT');

      const cancelledAt = updatedRows[0]?.updated_at ?? new Date();
      return {
        auction_id: locked.auction_id,
        auction_code: locked.auction_code,
        old_status: locked.status,
        status: 'CANCELLED',
        cancellation_reason: reason,
        cancelled_at: toIso(cancelledAt),
      };
    } catch (error) {
      await client.query('ROLLBACK').catch(() => undefined);
      throw error;
    } finally {
      client.release();
    }
  }
}
