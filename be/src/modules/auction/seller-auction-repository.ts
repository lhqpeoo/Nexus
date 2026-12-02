import { StockReservationService } from '../fulfillment/stock-reservation-service.js';
import { StockReservationRepository } from '../fulfillment/stock-reservation-repository.js';
import type pg from 'pg';
import { randomUUID } from 'node:crypto';
import { AppError } from '../../shared/errors.js';
import { wholeVnd } from '../../shared/utils/numeric-parser.js';
import type { RequestMeta } from '../user/types/auth.js';
import type {
  CancelSellerAuctionResult,
  CreateSellerAuctionInput,
  SellerAuctionCardItem,
  SellerAuctionDetail,
  SellerAuctionListResult,
  SellerAuctionQuery,
  SellerAuctionRepository,
  UpdateSellerAuctionInput,
  AuctionCreateContext,
  AuctionCreateOptions,
  AuctionCreateProduct,
} from './seller-auction-types.js';

type CardRow = {
  auction_id: string;
  auction_code: string;
  product_name: string;
  starting_price: string;
  current_price: string;
  start_at: Date | string;
  end_at: Date | string;
  status: string;
};

type DetailRow = {
  internal_auction_id: string;
  auction_id: string;
  auction_code: string;
  product_id: string;
  product_name: string;
  sku_id: string;
  sku_code: string;
  image_url: string | null;
  starting_price: string;
  current_price: string;
  bid_increment: string;
  reserve_price: string | null;
  final_price: string | null;
  start_at: Date | string;
  end_at: Date | string;
  original_end_at: Date | string;
  visibility: string;
  status: string;
  cancellation_reason: string | null;
  settled_at: Date | string | null;
  extension_count: number;
  max_extension_count: number;
  bid_count: number;
  created_at: Date | string;
  updated_at: Date | string;
};

type BidRow = {
  bid_id: string;
  bid_amount: string;
  status: string;
  placed_at: Date | string;
};

type StatusHistoryRow = {
  old_status: string | null;
  new_status: string;
  reason: string | null;
  created_at: Date | string;
};

type LockedAuctionRow = {
  internal_auction_id: string;
  auction_id: string;
  auction_code: string;
  status: string;
  winner_user_id: string | null;
};

const toIso = (value: Date | string): string =>
  value instanceof Date ? value.toISOString() : new Date(value).toISOString();

const formatVnd = (value: string): string => wholeVnd(value).toString();
const formatNullableVnd = (value: string | null): string | null =>
  value !== null ? wholeVnd(value).toString() : null;

const EDITABLE_STATUSES = new Set(['DRAFT', 'SCHEDULED']);
const CANCELLABLE_STATUSES = new Set(['DRAFT', 'SCHEDULED', 'PENDING', 'ACTIVE']);

export class PgSellerAuctionRepository implements SellerAuctionRepository {
  constructor(private readonly pool: pg.Pool) {}
  private async syncStock(client: pg.PoolClient, auctionId: string, status: string, endAt?: Date) {
    const stock = new StockReservationService(new StockReservationRepository(client));
    if (status === 'DRAFT' || status === 'CANCELLED') return stock.release({ type: 'AUCTION', id: auctionId });
    if (endAt) {
      const row = await client.query<{ id: string }>('SELECT sku_id::text AS id FROM auctions WHERE auction_id=$1::bigint', [auctionId]);
      await stock.holdAuction(auctionId, row.rows[0]!.id, endAt);
    }
  }

  /**
   * SRS Section 3.5.1 Lifecycle Management:
   * Tự động chuyển SCHEDULED -> ACTIVE khi đến start_at, và SCHEDULED/ACTIVE -> ENDED khi đến end_at.
   */
  private async syncLifecycleBySeller(
    queryable: pg.Pool | pg.PoolClient,
    sellerId: string
  ): Promise<void> {
    await queryable.query(
      `UPDATE public.auctions
       SET auction_code = 'AUC-' || UPPER(SUBSTRING(REPLACE(SUBSTRING(auction_code FROM 5), '-', '') FROM 1 FOR 8))
       WHERE seller_id = $1::bigint
         AND LENGTH(auction_code) > 20
         AND auction_code LIKE 'AUC-%'`,
      [sellerId]
    );

    await queryable.query(
      `WITH activated AS (
         UPDATE public.auctions
         SET status = 'ACTIVE',
             updated_at = CURRENT_TIMESTAMP,
             row_version = row_version + 1
         WHERE seller_id = $1::bigint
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
         $1::bigint,
         'Tự động mở phiên đấu giá khi đến thời gian bắt đầu (SRS 3.5.1)',
         CURRENT_TIMESTAMP
       FROM activated`,
      [sellerId]
    );

    await queryable.query(
      `WITH ended AS (
         UPDATE public.auctions
         SET status = 'ENDED',
             updated_at = CURRENT_TIMESTAMP,
             row_version = row_version + 1
         WHERE seller_id = $1::bigint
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
         $1::bigint,
         'Tự động kết thúc phiên đấu giá khi đến thời gian kết thúc (SRS 3.5.1)',
         CURRENT_TIMESTAMP
       FROM ended`,
      [sellerId]
    );
  }

  private async createContext(client: pg.PoolClient, sellerId: string): Promise<AuctionCreateContext> {
    await this.syncLifecycleBySeller(client, sellerId);
    const user = await client.query<{ now: Date; reputation: string; active: boolean; activeCount: number }>(
      `SELECT clock_timestamp() AS now,COALESCE(r.reputation_score,u.reputation_score)::text AS reputation,
        (u.deleted_at IS NULL AND u.status='ACTIVE' AND (u.locked_until IS NULL OR u.locked_until<=clock_timestamp())
         AND EXISTS(SELECT 1 FROM public.user_roles ur JOIN public.roles role ON role.role_id=ur.role_id
           JOIN public.role_permissions rp ON rp.role_id=role.role_id JOIN public.permissions p ON p.permission_id=rp.permission_id
           WHERE ur.user_id=u.user_id AND role.role_code='SELLER' AND role.deleted_at IS NULL AND p.permission_code='AUCTION.CREATE')) AS active,
        (SELECT count(*)::int FROM public.auctions a WHERE a.seller_id=u.user_id AND a.status IN ('ACTIVE','SCHEDULED')) AS "activeCount"
       FROM public.users u LEFT JOIN public.reputation_summaries r ON r.user_id=u.user_id WHERE u.user_id=$1::bigint`, [sellerId]);
    const row = user.rows[0];
    if (!row) throw new AppError(403,'SELLER_UNAVAILABLE','Không tìm thấy tài khoản Seller hợp lệ.');
    const configs = await client.query<{ key: string; value: string }>(`SELECT config_key AS key,config_value AS value FROM public.system_configs
      WHERE is_secret=false AND config_key IN ('FEATURE_AUCTION_ENABLED','PRODUCT_AUCTION_ENABLED','FEATURE_REPUTATION_ENFORCEMENT',
        'MIN_REPUTATION_TO_SELL','MAX_ACTIVE_AUCTIONS_PER_SELLER','AUCTION_MIN_DURATION_MINUTES','AUCTION_MAX_DURATION_HOURS','DEFAULT_BID_INCREMENT')`);
    return { ...row, now: row.now.toISOString(), config: Object.fromEntries(configs.rows.map(item=>[item.key,item.value])) };
  }

  async createOptions(sellerId: string, query: SellerAuctionQuery): Promise<AuctionCreateOptions> {
    const client = await this.pool.connect();
    try {
      const context = await this.createContext(client,sellerId);
      const where = `p.seller_id=$1::bigint AND p.deleted_at IS NULL AND p.status='ACTIVE'
        AND (p.product_name ILIKE $2 OR p.uuid::text ILIKE $2)
        AND NOT EXISTS(SELECT 1 FROM public.auctions a WHERE a.product_id=p.product_id AND a.status IN ('ACTIVE','SCHEDULED'))
        AND EXISTS(SELECT 1 FROM public.product_skus s JOIN public.inventory i ON i.sku_id=s.sku_id
          WHERE s.product_id=p.product_id AND s.status='ACTIVE' AND i.available_quantity>0)`;
      const values = [sellerId,`%${query.q ?? ''}%`];
      const count = await client.query<{ count: number }>(`SELECT count(*)::int AS count FROM public.products p WHERE ${where}`, values);
      const products = await client.query<AuctionCreateProduct>(`SELECT p.uuid::text AS "productId",p.product_name AS "productName",
        (SELECT jsonb_agg(jsonb_build_object('skuId',s.uuid::text,'skuCode',s.sku_code,'label',COALESCE(s.variant_name,s.sku_code),
          'price',s.price::text,'availableQuantity',(SELECT COALESCE(sum(GREATEST(i.available_quantity,0)),0) FROM public.inventory i WHERE i.sku_id=s.sku_id)) ORDER BY s.sku_id)
         FROM public.product_skus s WHERE s.product_id=p.product_id AND s.status='ACTIVE'
          AND EXISTS(SELECT 1 FROM public.inventory i WHERE i.sku_id=s.sku_id AND i.available_quantity>0)) AS skus
        FROM public.products p WHERE ${where} ORDER BY p.created_at DESC,p.product_id DESC LIMIT $3 OFFSET $4`,
        [...values,query.pageSize,(query.page-1)*query.pageSize]);
      return {context,items:products.rows,page:query.page,totalPages:Math.ceil((count.rows[0]?.count ?? 0)/query.pageSize)};
    } finally {client.release();}
  }

  async listBySeller(
    sellerId: string,
    query: SellerAuctionQuery
  ): Promise<SellerAuctionListResult> {
    await this.syncLifecycleBySeller(this.pool, sellerId);

    const params: unknown[] = [sellerId];
    const conditions: string[] = ['a.seller_id = $1::bigint'];

    if (query.status) {
      params.push(query.status);
      conditions.push(`a.status = $${params.length}`);
    }

    if (query.q) {
      const escaped = query.q.replace(/[\\%_]/g, '\\$&');
      params.push(`%${escaped}%`);
      conditions.push(
        `(a.auction_code ILIKE $${params.length} ESCAPE '\\' OR p.product_name ILIKE $${params.length} ESCAPE '\\')`
      );
    }

    const whereClause = conditions.join(' AND ');

    const countResult = await this.pool.query<{ total: number }>(
      `SELECT COUNT(*)::int AS total
       FROM public.auctions a
       INNER JOIN public.products p
         ON p.product_id = a.product_id
        AND p.deleted_at IS NULL
       WHERE ${whereClause}`,
      params
    );

    const totalItems = countResult.rows[0]?.total ?? 0;
    const totalPages = totalItems === 0 ? 0 : Math.ceil(totalItems / query.pageSize);
    const offset = (query.page - 1) * query.pageSize;

    const listParams = [...params, query.pageSize, offset];
    const limitIdx = params.length + 1;
    const offsetIdx = params.length + 2;

    const rowsResult = await this.pool.query<CardRow>(
      `SELECT
         a.uuid::text AS auction_id,
         a.auction_code,
         p.product_name,
         a.starting_price::text AS starting_price,
         a.current_price::text AS current_price,
         a.start_at,
         a.end_at,
         a.status
       FROM public.auctions a
       INNER JOIN public.products p
         ON p.product_id = a.product_id
        AND p.deleted_at IS NULL
       WHERE ${whereClause}
       ORDER BY a.created_at DESC, a.auction_id DESC
       LIMIT $${limitIdx} OFFSET $${offsetIdx}`,
      listParams
    );

    return {
      items: rowsResult.rows.map((row) => ({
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
    auctionId: string
  ): Promise<SellerAuctionDetail | null> {
    await this.syncLifecycleBySeller(this.pool, sellerId);

    const detailResult = await this.pool.query<DetailRow>(
      `SELECT
         a.auction_id::text AS internal_auction_id,
         a.uuid::text AS auction_id,
         a.auction_code,
         p.uuid::text AS product_id,
         p.product_name,
         ps.uuid::text AS sku_id,
         ps.sku_code,
         (
           SELECT pi.image_url
           FROM public.product_images pi
           WHERE pi.product_id = p.product_id
           ORDER BY pi.is_primary DESC, pi.sort_order ASC, pi.image_id ASC
           LIMIT 1
         ) AS image_url,
         a.starting_price::text AS starting_price,
         a.current_price::text AS current_price,
         a.bid_increment::text AS bid_increment,
         a.reserve_price::text AS reserve_price,
         a.final_price::text AS final_price,
         a.start_at,
         a.end_at,
         a.original_end_at,
         a.visibility,
         a.status,
         a.cancellation_reason,
         a.settled_at,
         a.extension_count,
         a.max_extension_count,
         (
           SELECT COUNT(*)::int
           FROM public.auction_bids ab
           WHERE ab.auction_id = a.auction_id
             AND ab.status = 'VALID'
         ) AS bid_count,
         a.created_at,
         a.updated_at
       FROM public.auctions a
       INNER JOIN public.products p
         ON p.product_id = a.product_id
        AND p.deleted_at IS NULL
       INNER JOIN public.product_skus ps
         ON ps.sku_id = a.sku_id
       WHERE a.seller_id = $1::bigint
         AND (a.uuid::text = $2 OR a.auction_id::text = $2)
       LIMIT 1`,
      [sellerId, auctionId]
    );

    const row = detailResult.rows[0];
    if (!row) {
      return null;
    }

    const [bidsResult, historyResult] = await Promise.all([
      this.pool.query<BidRow>(
        `SELECT
           ab.uuid::text AS bid_id,
           ab.bid_amount::text AS bid_amount,
           ab.status,
           ab.placed_at
         FROM public.auction_bids ab
         WHERE ab.auction_id = $1::bigint
         ORDER BY ab.placed_at DESC, ab.bid_id DESC
         LIMIT 20`,
        [row.internal_auction_id]
      ),
      this.pool.query<StatusHistoryRow>(
        `SELECT
           ash.old_status,
           ash.new_status,
           ash.reason,
           ash.created_at
         FROM public.auction_status_history ash
         WHERE ash.auction_id = $1::bigint
         ORDER BY ash.created_at DESC, ash.auction_status_history_id DESC
         LIMIT 20`,
        [row.internal_auction_id]
      ),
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
      recent_bids: bidsResult.rows.map((bid) => ({
        bid_id: bid.bid_id,
        bid_amount: formatVnd(bid.bid_amount),
        status: bid.status,
        placed_at: toIso(bid.placed_at),
      })),
      status_history: historyResult.rows.map((item) => ({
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
    validate: (context: AuctionCreateContext) => void
  ): Promise<SellerAuctionCardItem> {
    const client = await this.pool.connect();
    try {
      await client.query('BEGIN');
      await client.query("SET LOCAL TIME ZONE 'UTC'");
      await client.query("SET LOCAL lock_timeout='3s'");
      await client.query("SET LOCAL statement_timeout='10s'");
      // Serialize creation per seller before checking the active limit and locking products.
      await client.query("SELECT pg_advisory_xact_lock(hashtextextended('auction-create:' || $1,0))", [sellerId]);
      validate(await this.createContext(client,sellerId));

      const productLookup = await client.query<{
        product_id: string;
        product_name: string;
        sku_id: string;
        status: string;
      }>(
        `SELECT
           p.product_id::text AS product_id,
           p.product_name,
           p.status,
           ps.sku_id::text AS sku_id
         FROM public.products p
         INNER JOIN public.product_skus ps
           ON ps.product_id = p.product_id
         WHERE p.seller_id = $1::bigint
           AND p.deleted_at IS NULL
           AND (p.uuid::text = $2 OR p.product_id::text = $2)
           AND ps.status='ACTIVE'
           AND ($3::text IS NULL OR ps.uuid::text=$3 OR ps.sku_id::text=$3)
         ORDER BY ps.sku_id ASC
         LIMIT 2
         FOR UPDATE OF p`,
        [sellerId, input.product_id, input.sku_id ?? null]
      );

      const product = productLookup.rows[0];
      if (!product) {
        throw new AppError(
          404,
          'PRODUCT_NOT_FOUND',
          'Không tìm thấy sản phẩm hợp lệ thuộc quyền sở hữu của Seller.'
        );
      }

      if (product.status !== 'ACTIVE') throw new AppError(409,'PRODUCT_UNAVAILABLE','Chỉ sản phẩm đang hoạt động mới được đưa lên đấu giá.');
      if (productLookup.rows.length > 1) throw new AppError(400,'AUCTION_SKU_REQUIRED','Vui lòng chọn SKU cụ thể để đấu giá.');
      const duplicate = await client.query(`SELECT auction_id FROM public.auctions WHERE product_id=$1::bigint AND status IN ('ACTIVE','SCHEDULED') LIMIT 1`, [product.product_id]);
      if (duplicate.rows.length) throw new AppError(409,'PRODUCT_AUCTION_EXISTS','Sản phẩm đã có phiên đấu giá đang hoạt động hoặc lên lịch.');
      const stock = await client.query<{ available: string }>('SELECT COALESCE(sum(GREATEST(available_quantity,0)),0)::text AS available FROM public.inventory WHERE sku_id=$1::bigint', [product.sku_id]);
      if (Number(stock.rows[0]?.available ?? 0) < 1) throw new AppError(409,'AUCTION_OUT_OF_STOCK','SKU đã hết tồn kho khả dụng. Vui lòng chọn SKU khác.');

      const auctionCode = `AUC-${randomUUID().slice(0, 8).toUpperCase()}`;

      const insertRes = await client.query<{
        internal_id: string;
        auction_id: string;
        auction_code: string;
        starting_price: string;
        current_price: string;
        start_at: Date | string;
        end_at: Date | string;
        status: string;
      }>(
        `INSERT INTO public.auctions (
           auction_code,
           product_id,
           sku_id,
           seller_id,
           starting_price,
           current_price,
           bid_increment,
           reserve_price,
           start_at,
           end_at,
           original_end_at,
           visibility,
           status
         ) VALUES (
           $1,
           $2::bigint,
           $3::bigint,
           $4::bigint,
           $5::numeric,
           $5::numeric,
           $6::numeric,
           $7::numeric,
           $8::timestamp,
           $9::timestamp,
           $9::timestamp,
           'PUBLIC',
           $10
         )
         RETURNING
           auction_id::text AS internal_id,
           uuid::text AS auction_id,
           auction_code,
           starting_price::text AS starting_price,
           current_price::text AS current_price,
           start_at,
           end_at,
           status`,
        [
          auctionCode,
          product.product_id,
          product.sku_id,
          sellerId,
          input.starting_price,
          input.bid_increment,
          input.reserve_price ?? null,
          input.start_at,
          input.end_at,
          input.status,
        ]
      );

      const created = insertRes.rows[0]!;
      await this.syncStock(client, created.internal_id, created.status, new Date(input.end_at));

      await client.query(
        `INSERT INTO public.auction_status_history (
           auction_id,
           old_status,
           new_status,
           changed_by,
           reason,
           created_at
         ) VALUES ($1::bigint, NULL, $2, $3::bigint, 'Tạo mới phiên đấu giá', CURRENT_TIMESTAMP)`,
        [created.internal_id, created.status, sellerId]
      );

      await client.query(
        `INSERT INTO public.audit_logs (
           actor_user_id,
           action,
           entity_type,
           entity_id,
           new_values,
           ip_address,
           user_agent,
           created_at
         ) VALUES ($1::bigint, 'AUCTION.CREATE', 'AUCTION', $2, $3, $4, $5, CURRENT_TIMESTAMP)`,
        [
          sellerId,
          created.internal_id,
          JSON.stringify({ auction_code: created.auction_code, status: created.status }),
          meta.ip,
          meta.userAgent,
        ]
      );

      for (const event of created.status === 'SCHEDULED' ? ['AuctionCreated','AuctionScheduled'] : ['AuctionCreated']) {
        await client.query(`INSERT INTO public.integration_outbox(event_id,event_type,aggregate_type,aggregate_id,payload,correlation_id)
          VALUES($1::uuid,$2,'AUCTION',$3,$4,$5)`,
          [randomUUID(),event,created.auction_id,JSON.stringify({auctionId:created.auction_id,status:created.status}),meta.traceId]);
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
    meta: RequestMeta
  ): Promise<SellerAuctionCardItem> {
    const client = await this.pool.connect();
    try {
      await client.query('BEGIN');
      await client.query("SET LOCAL TIME ZONE 'UTC'");
      await this.syncLifecycleBySeller(client, sellerId);

      const lockRes = await client.query<{
        internal_id: string;
        auction_id: string;
        auction_code: string;
        product_name: string;
        status: string;
      }>(
        `SELECT
           a.auction_id::text AS internal_id,
           a.uuid::text AS auction_id,
           a.auction_code,
           p.product_name,
           a.status
         FROM public.auctions a
         INNER JOIN public.products p
           ON p.product_id = a.product_id
          AND p.deleted_at IS NULL
         WHERE a.seller_id = $1::bigint
           AND (a.uuid::text = $2 OR a.auction_id::text = $2)
         FOR UPDATE OF a`,
        [sellerId, auctionId]
      );

      const locked = lockRes.rows[0];
      if (!locked) {
        throw new AppError(
          404,
          'AUCTION_NOT_FOUND',
          'Không tìm thấy phiên đấu giá thuộc quyền quản lý của Seller.'
        );
      }

      // Quy tắc SRS Section 3.5.1: Cho phép chỉnh sửa cấu hình trước khi phiên đấu giá bắt đầu (DRAFT hoặc SCHEDULED).
      // Khi phiên đã chuyển sang ACTIVE, ENDED, SETTLED, CANCELLED thì khóa cấu hình.
      if (!EDITABLE_STATUSES.has(locked.status)) {
        throw new AppError(
          409,
          'AUCTION_EDIT_LOCKED',
          'Chỉ có thể chỉnh sửa cấu hình trước khi phiên đấu giá bắt đầu (trạng thái DRAFT hoặc SCHEDULED).'
        );
      }

      const requestedStatus = input.status ?? locked.status;
      const startMs = new Date(input.start_at).getTime();
      const nowMs = Date.now();
      const nextStatus =
        requestedStatus === 'SCHEDULED' && startMs <= nowMs
          ? 'ACTIVE'
          : requestedStatus;

      const updateRes = await client.query<{
        starting_price: string;
        current_price: string;
        start_at: Date | string;
        end_at: Date | string;
        status: string;
      }>(
        `UPDATE public.auctions
         SET starting_price = $1::numeric,
             current_price = $1::numeric,
             bid_increment = $2::numeric,
             reserve_price = $3::numeric,
             start_at = $4::timestamp,
             end_at = $5::timestamp,
             original_end_at = $5::timestamp,
             status = $6,
             updated_at = CURRENT_TIMESTAMP,
             row_version = row_version + 1
         WHERE auction_id = $7::bigint
         RETURNING
           starting_price::text AS starting_price,
           current_price::text AS current_price,
           start_at,
           end_at,
           status`,
        [
          input.starting_price,
          input.bid_increment,
          input.reserve_price ?? null,
          input.start_at,
          input.end_at,
          nextStatus,
          locked.internal_id,
        ]
      );

      await this.syncStock(client, locked.internal_id, nextStatus, new Date(input.end_at));
      if (nextStatus !== locked.status) {
        await client.query(
          `INSERT INTO public.auction_status_history (
             auction_id,
             old_status,
             new_status,
             changed_by,
             reason,
             created_at
           ) VALUES ($1::bigint, $2, $3, $4::bigint, 'Cập nhật trạng thái cấu hình phiên đấu giá trước khi mở phiên', CURRENT_TIMESTAMP)`,
          [locked.internal_id, locked.status, nextStatus, sellerId]
        );
      }

      await client.query(
        `INSERT INTO public.audit_logs (
           actor_user_id,
           action,
           entity_type,
           entity_id,
           new_values,
           ip_address,
           user_agent,
           created_at
         ) VALUES ($1::bigint, 'AUCTION_UPDATED', 'AUCTION', $2, $3, $4, $5, CURRENT_TIMESTAMP)`,
        [
          sellerId,
          locked.internal_id,
          JSON.stringify(input),
          meta.ip,
          meta.userAgent,
        ]
      );

      await client.query('COMMIT');

      const updated = updateRes.rows[0]!;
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
    meta: RequestMeta
  ): Promise<CancelSellerAuctionResult> {
    const client = await this.pool.connect();
    try {
      await client.query('BEGIN');
      await client.query("SET LOCAL TIME ZONE 'UTC'");
      await this.syncLifecycleBySeller(client, sellerId);

      const lockResult = await client.query<LockedAuctionRow>(
        `SELECT
           a.auction_id::text AS internal_auction_id,
           a.uuid::text AS auction_id,
           a.auction_code,
           a.status,
           a.winner_user_id::text AS winner_user_id
         FROM public.auctions a
         INNER JOIN public.products p
           ON p.product_id = a.product_id
          AND p.deleted_at IS NULL
         WHERE a.seller_id = $1::bigint
           AND (a.uuid::text = $2 OR a.auction_id::text = $2)
         FOR UPDATE OF a`,
        [sellerId, auctionId]
      );

      const locked = lockResult.rows[0];
      if (!locked) {
        throw new AppError(
          404,
          'AUCTION_NOT_FOUND',
          'Không tìm thấy phiên đấu giá thuộc quyền quản lý của Seller.'
        );
      }

      if (locked.status === 'CANCELLED') {
        throw new AppError(
          409,
          'AUCTION_ALREADY_CANCELLED',
          'Phiên đấu giá này đã được hủy trước đó.'
        );
      }

      if (!CANCELLABLE_STATUSES.has(locked.status) || locked.winner_user_id !== null) {
        throw new AppError(
          409,
          'AUCTION_CANNOT_CANCEL',
          'Chỉ có thể hủy phiên đấu giá khi chưa kết thúc hoặc chưa xác định người thắng cuộc.'
        );
      }

      const updateResult = await client.query<{ updated_at: Date | string }>(
        `UPDATE public.auctions
         SET status = 'CANCELLED',
             cancelled_by = $1::bigint,
             cancellation_reason = $2,
             updated_at = CURRENT_TIMESTAMP,
             row_version = row_version + 1
         WHERE auction_id = $3::bigint
         RETURNING updated_at`,
        [sellerId, reason, locked.internal_auction_id]
      );

      await client.query(
        `INSERT INTO public.auction_status_history (
           auction_id,
           old_status,
           new_status,
           changed_by,
           reason,
           created_at
         ) VALUES ($1::bigint, $2, 'CANCELLED', $3::bigint, $4, CURRENT_TIMESTAMP)`,
        [locked.internal_auction_id, locked.status, sellerId, reason]
      );

      await client.query(
        `INSERT INTO public.audit_logs (
           actor_user_id,
           action,
           entity_type,
           entity_id,
           old_values,
           new_values,
           ip_address,
           user_agent,
           created_at
         ) VALUES ($1::bigint, 'AUCTION_CANCELLED', 'AUCTION', $2, $3, $4, $5, $6, CURRENT_TIMESTAMP)`,
        [
          sellerId,
          locked.internal_auction_id,
          JSON.stringify({ status: locked.status }),
          JSON.stringify({ status: 'CANCELLED', cancellation_reason: reason }),
          meta.ip,
          meta.userAgent,
        ]
      );

      await this.syncStock(client, locked.internal_auction_id, 'CANCELLED');
      await client.query('COMMIT');

      const cancelledAt = updateResult.rows[0]?.updated_at ?? new Date();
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
