import { and, asc, desc, eq, gt, isNull, or, sql } from 'drizzle-orm';
import { randomUUID } from 'node:crypto';
import type pg from 'pg';
import { createOrm, type OrmDatabase } from '../../db/orm.js';
import {
  auditLogs,
  categories,
  eventLogs,
  idempotencyRecords,
  integrationOutbox,
  inventory,
  productImages,
  products,
  productSkus,
  systemConfigs,
  warehouses,
} from '../../db/schema.js';
import { AppError } from '../../shared/errors.js';
import { wholeVnd } from '../../shared/utils/numeric-parser.js';
import { DrizzleInitialStockRepository } from '../fulfillment/drizzle-initial-stock-repository.js';
import { InitialStockService } from '../fulfillment/initial-stock-service.js';
import { requireDirectSaleEligibility } from '../reputation/seller-selling-policy.js';
import type { RequestMeta } from '../user/types/auth.js';
import type {
  CreateSellerProductInput,
  SellerProductQuery,
  UpdateSellerProductInput,
} from './seller-product-dto.js';
import type {
  CreatedSellerProduct,
  SellerProduct,
  SellerProductDetail,
  SellerProductImage,
  SellerProductPage,
  SellerProductStore,
  SellerProductTx,
} from './seller-product-types.js';

export class DrizzleSellerProductTx implements SellerProductTx {
  private readonly orm: OrmDatabase;

  constructor(
    private readonly db: pg.PoolClient,
    private readonly stock: InitialStockService,
  ) {
    this.orm = createOrm(db);
  }

  async lock(key: string) {
    await this.orm.execute(sql`SELECT pg_advisory_xact_lock(hashtextextended(${key}, 0))`);
  }

  async priorRequest(sellerId: string, key: string) {
    const rows = await this.orm
      .select({
        requestHash: idempotencyRecords.requestHash,
        body: idempotencyRecords.responseBody,
      })
      .from(idempotencyRecords)
      .where(
        and(
          eq(idempotencyRecords.operation, `PRODUCT.CREATE:${sellerId}`),
          eq(idempotencyRecords.idempotencyKey, key),
          eq(idempotencyRecords.status, 'COMPLETED'),
        ),
      )
      .orderBy(desc(idempotencyRecords.idempotencyRecordId))
      .limit(1);
    const row = rows[0];
    return row && row.body
      ? { requestHash: row.requestHash, response: JSON.parse(row.body) as CreatedSellerProduct }
      : null;
  }

  async saveRequest(
    sellerId: string,
    key: string,
    requestHash: string,
    response: CreatedSellerProduct,
  ) {
    await this.orm.insert(idempotencyRecords).values({
      idempotencyKey: key,
      operation: `PRODUCT.CREATE:${sellerId}`,
      requestHash,
      resourceType: 'PRODUCT',
      resourceId: response.productId,
      responseCode: 201,
      responseBody: JSON.stringify(response),
      status: 'COMPLETED',
      completedAt: sql`CURRENT_TIMESTAMP`,
    });
  }

  async category(categoryId: string) {
    const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
      categoryId,
    );
    const rows = await this.orm
      .select({
        categoryId: sql<string>`${categories.categoryId}::text`,
        categoryName: categories.categoryName,
        uuid: sql<string>`${categories.uuid}::text`,
      })
      .from(categories)
      .where(
        and(
          isUuid ? eq(categories.uuid, categoryId) : eq(categories.categoryId, categoryId),
          eq(categories.status, 'ACTIVE'),
          isNull(categories.deletedAt),
        ),
      )
      .for('share');
    return rows[0] ?? null;
  }

  async maxImages() {
    const rows = await this.orm
      .select({ value: systemConfigs.configValue })
      .from(systemConfigs)
      .where(
        and(eq(systemConfigs.configKey, 'MAX_PRODUCT_IMAGES'), eq(systemConfigs.isSecret, false)),
      );
    const value = rows[0] ? Number(JSON.parse(rows[0].value)) : 5;
    if (!Number.isSafeInteger(value) || value < 0) throw new Error('Invalid image policy');
    return Math.min(value, 5);
  }

  async skuExists(skuCode: string) {
    const rows = await this.orm
      .select({ skuId: productSkus.skuId })
      .from(productSkus)
      .where(sql`lower(${productSkus.skuCode}) = lower(${skuCode})`)
      .limit(1);
    return rows.length > 0;
  }

  async insertProduct(
    sellerId: string,
    input: CreateSellerProductInput,
    slug: string,
    internalCategoryId: string,
  ) {
    if (input.status === 'ACTIVE') await requireDirectSaleEligibility(this.db, [sellerId], 'publish', true);
    const inserted = await this.orm
      .insert(products)
      .values({
        sellerId,
        categoryId: internalCategoryId,
        productName: input.productName,
        slug,
        description: input.description,
        conditionType: input.conditionType,
        status: input.status,
        listingType: 'FIXED_PRICE',
        basePrice: input.basePrice,
        currency: 'VND',
        brand: input.brand ? input.brand : null,
        weightGrams: input.weightGrams,
        publishedAt: input.status === 'ACTIVE' ? sql`CURRENT_TIMESTAMP` : null,
      })
      .returning({
        productId: sql<string>`${products.uuid}::text`,
        internalId: sql<string>`${products.productId}::text`,
        createdAt: products.createdAt,
      });
    const row = inserted[0]!;
    return {
      productId: row.productId,
      internalId: row.internalId,
      createdAt: row.createdAt.toISOString(),
    };
  }

  async insertSku(productId: string, skuCode: string, input: CreateSellerProductInput) {
    const inserted = await this.orm
      .insert(productSkus)
      .values({
        productId,
        skuCode,
        variantName: 'Tiêu chuẩn',
        attributes: {},
        price: input.basePrice,
        weightGrams: input.weightGrams,
        status: 'ACTIVE',
      })
      .returning({ skuId: sql<string>`${productSkus.skuId}::text` });
    return inserted[0]!.skuId;
  }

  async insertImages(productId: string, images: CreateSellerProductInput['images']) {
    for (const [index, image] of images.entries()) {
      await this.orm.insert(productImages).values({
        productId,
        imageUrl: image.imageUrl,
        altText: image.altText,
        sortOrder: index,
        isPrimary: index === 0,
      });
    }
  }

  initializeStock(
    skuId: string,
    productId: string,
    sellerId: string,
    input: CreateSellerProductInput,
    key: string,
  ) {
    return this.stock.initialize(
      skuId,
      productId,
      sellerId,
      input.warehouseId,
      input.quantity,
      key,
    );
  }

  async record(
    sellerId: string,
    productId: string,
    meta: RequestMeta,
    action = 'PRODUCT.CREATE',
  ) {
    const eventId = randomUUID();
    const eventType =
      action === 'PRODUCT.UPDATE'
        ? 'ProductUpdated'
        : action === 'PRODUCT.DELETE'
          ? 'ProductDeleted'
          : 'ProductCreated';
    const payload = JSON.stringify({ productId, sellerId, action });
    await this.orm.insert(auditLogs).values({
      actorUserId: sellerId,
      action,
      entityType: 'PRODUCT',
      entityId: productId,
      ipAddress: meta.ip,
      userAgent: meta.userAgent,
    });
    await this.orm.insert(eventLogs).values({
      eventId,
      eventType,
      aggregateType: 'PRODUCT',
      aggregateId: productId,
      operatorUserId: sellerId,
      message: `Product action ${action}`,
      payload,
      traceId: meta.traceId,
      occurredAt: sql`CURRENT_TIMESTAMP`,
    });
    await this.orm.insert(integrationOutbox).values({
      eventId,
      eventType,
      aggregateType: 'PRODUCT',
      aggregateId: productId,
      payload,
      correlationId: meta.traceId,
    });
  }

  async list(sellerId: string, query: SellerProductQuery): Promise<SellerProductPage> {
    const searchPattern = `%${query.q}%`;
    const conditions = [
      eq(products.sellerId, sellerId),
      isNull(products.deletedAt),
      sql`(${products.productName} ILIKE ${searchPattern} OR ${products.productId}::text ILIKE ${searchPattern} OR ${products.uuid}::text ILIKE ${searchPattern})`,
    ];
    if (query.status !== 'ALL') {
      conditions.push(eq(products.status, query.status));
    }
    const whereExpr = and(...conditions);

    const countRows = await this.orm
      .select({ total: sql<string>`count(${products.productId})::text` })
      .from(products)
      .where(whereExpr);

    const rows = await this.orm
      .select({
        productId: sql<string>`${products.uuid}::text`,
        productName: products.productName,
        categoryId: sql<string>`${categories.uuid}::text`,
        categoryName: categories.categoryName,
        basePrice: sql<string>`${products.basePrice}::text`,
        status: sql<SellerProduct['status']>`${products.status}`,
        createdAt: products.createdAt,
        quantity: sql<number>`COALESCE((
          SELECT sum(i.available_quantity)
          FROM public.product_skus s
          JOIN public.inventory i ON i.sku_id = s.sku_id
          WHERE s.product_id = ${products.productId}
        ), 0)::float8`,
        imageUrl: sql<string | null>`(
          SELECT image_url
          FROM public.product_images pi
          WHERE pi.product_id = ${products.productId}
          ORDER BY pi.is_primary DESC, pi.sort_order, pi.image_id
          LIMIT 1
        )`,
      })
      .from(products)
      .innerJoin(categories, eq(categories.categoryId, products.categoryId))
      .where(whereExpr)
      .orderBy(desc(products.createdAt), desc(products.productId))
      .limit(query.pageSize)
      .offset((query.page - 1) * query.pageSize);

    const totalItems = Number(countRows[0]!.total);
    return {
      items: rows.map((row) => ({
        ...row,
        basePrice: wholeVnd(row.basePrice).toString(),
        createdAt: row.createdAt.toISOString(),
      })),
      totalItems,
      page: query.page,
      pageSize: query.pageSize,
      totalPages: Math.ceil(totalItems / query.pageSize),
    };
  }

  async options() {
    const rows = await this.orm
      .select({
        warehouseId: sql<string>`${warehouses.uuid}::text`,
        warehouseName: warehouses.warehouseName,
        warehouseCode: warehouses.warehouseCode,
      })
      .from(warehouses)
      .where(eq(warehouses.status, 'ACTIVE'))
      .orderBy(asc(warehouses.warehouseName), asc(warehouses.warehouseId));
    return { warehouses: rows, maxImages: await this.maxImages() };
  }

  async getById(sellerId: string, productId: string): Promise<SellerProductDetail | null> {
    const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
      productId,
    );
    const rows = await this.orm
      .select({
        productId: sql<string>`${products.uuid}::text`,
        internalId: sql<string>`${products.productId}::text`,
        productName: products.productName,
        slug: products.slug,
        categoryId: sql<string>`${categories.uuid}::text`,
        categoryName: categories.categoryName,
        description: products.description,
        conditionType: sql<SellerProductDetail['conditionType']>`${products.conditionType}`,
        status: sql<SellerProductDetail['status']>`${products.status}`,
        basePrice: sql<string>`${products.basePrice}::text`,
        brand: products.brand,
        weightGrams: products.weightGrams,
        createdAt: products.createdAt,
        updatedAt: products.updatedAt,
        quantity: sql<number>`COALESCE((
          SELECT sum(i.available_quantity)
          FROM public.product_skus s
          JOIN public.inventory i ON i.sku_id = s.sku_id
          WHERE s.product_id = ${products.productId}
        ), 0)::float8`,
        imageUrl: sql<string | null>`(
          SELECT image_url
          FROM public.product_images pi
          WHERE pi.product_id = ${products.productId}
          ORDER BY pi.is_primary DESC, pi.sort_order, pi.image_id
          LIMIT 1
        )`,
      })
      .from(products)
      .innerJoin(categories, eq(categories.categoryId, products.categoryId))
      .where(
        and(
          eq(products.sellerId, sellerId),
          isNull(products.deletedAt),
          isUuid ? eq(products.uuid, productId) : eq(products.productId, productId),
        ),
      )
      .limit(1);

    const row = rows[0];
    if (!row) return null;

    const imageRows = await this.orm
      .select({
        imageId: sql<string>`${productImages.imageId}::text`,
        imageUrl: productImages.imageUrl,
        altText: productImages.altText,
        isPrimary: sql<boolean>`${productImages.isPrimary}`,
        sortOrder: sql<number>`${productImages.sortOrder}`,
      })
      .from(productImages)
      .where(eq(productImages.productId, row.internalId))
      .orderBy(
        desc(productImages.isPrimary),
        asc(productImages.sortOrder),
        asc(productImages.imageId),
      );

    const skuRows = await this.orm
      .select({
        skuId: sql<string>`${productSkus.skuId}::text`,
        skuCode: productSkus.skuCode,
        variantName: productSkus.variantName,
        price: sql<string>`${productSkus.price}::text`,
        weightGrams: productSkus.weightGrams,
        status: productSkus.status,
        quantity: sql<number>`COALESCE((
          SELECT sum(i.available_quantity)
          FROM public.inventory i
          WHERE i.sku_id = ${productSkus.skuId}
        ), 0)::float8`,
        warehouseId: sql<string | null>`(
          SELECT w.uuid::text
          FROM public.inventory i
          JOIN public.warehouses w ON w.warehouse_id = i.warehouse_id
          WHERE i.sku_id = ${productSkus.skuId}
          LIMIT 1
        )`,
        warehouseName: sql<string | null>`(
          SELECT w.warehouse_name
          FROM public.inventory i
          JOIN public.warehouses w ON w.warehouse_id = i.warehouse_id
          WHERE i.sku_id = ${productSkus.skuId}
          LIMIT 1
        )`,
      })
      .from(productSkus)
      .where(eq(productSkus.productId, row.internalId))
      .orderBy(asc(productSkus.skuId));

    const primarySku = skuRows[0];
    return {
      ...row,
      basePrice: wholeVnd(row.basePrice).toString(),
      createdAt: row.createdAt ? new Date(row.createdAt).toISOString() : new Date().toISOString(),
      updatedAt: row.updatedAt ? new Date(row.updatedAt).toISOString() : undefined,
      images: imageRows as SellerProductImage[],
      skus: skuRows.map((s) => ({ ...s, price: wholeVnd(s.price).toString() })),
      skuId: primarySku?.skuId,
      skuCode: primarySku?.skuCode,
      warehouseId: primarySku?.warehouseId ?? null,
      warehouseName: primarySku?.warehouseName ?? null,
    };
  }

  async updateProduct(
    sellerId: string,
    productId: string,
    input: UpdateSellerProductInput,
    meta: RequestMeta,
  ): Promise<SellerProductDetail> {
    const existing = await this.getById(sellerId, productId);
    if (!existing) throw new AppError(404, 'PRODUCT_NOT_FOUND', 'Không tìm thấy sản phẩm.');
    if (input.status === 'ACTIVE') await requireDirectSaleEligibility(this.db, [sellerId], 'publish', true);

    let internalCategoryId: string | null = null;
    if (input.categoryId) {
      const cat = await this.category(input.categoryId);
      if (!cat) throw new AppError(409, 'CATEGORY_UNAVAILABLE', 'Danh mục không hợp lệ.');
      internalCategoryId = cat.categoryId;
    }

    if (input.basePrice !== undefined) {
      wholeVnd(input.basePrice);
    }

    await this.orm.execute(sql`
      UPDATE public.products
      SET product_name = COALESCE(${input.productName ?? null}, product_name),
          category_id = COALESCE(${internalCategoryId}::bigint, category_id),
          description = COALESCE(${input.description ?? null}, description),
          condition_type = COALESCE(${input.conditionType ?? null}, condition_type),
          base_price = COALESCE(${input.basePrice ?? null}::numeric, base_price),
          brand = COALESCE(${input.brand !== undefined ? input.brand : null}, brand),
          weight_grams = COALESCE(${input.weightGrams ?? null}, weight_grams),
          status = COALESCE(${input.status ?? null}, status),
          updated_at = CURRENT_TIMESTAMP
      WHERE product_id = ${existing.internalId}::bigint
    `);

    if (input.basePrice !== undefined || input.weightGrams !== undefined) {
      await this.orm.execute(sql`
        UPDATE public.product_skus
        SET price = COALESCE(${input.basePrice ?? null}::numeric, price),
            weight_grams = COALESCE(${input.weightGrams ?? null}, weight_grams),
            updated_at = CURRENT_TIMESTAMP
        WHERE product_id = ${existing.internalId}::bigint
      `);
    }

    if (input.images !== undefined) {
      await this.orm
        .delete(productImages)
        .where(eq(productImages.productId, existing.internalId));
      await this.insertImages(existing.internalId, input.images);
    }

    await this.record(sellerId, existing.productId, meta, 'PRODUCT.UPDATE');
    const updated = await this.getById(sellerId, existing.productId);
    if (!updated) {
      throw new AppError(500, 'UPDATE_FAILED', 'Không thể đọc lại dữ liệu sản phẩm sau khi sửa.');
    }
    return updated;
  }

  async updateStatus(
    sellerId: string,
    productId: string,
    status: 'ACTIVE' | 'INACTIVE' | 'DRAFT',
    meta: RequestMeta,
  ): Promise<{ productId: string; status: string }> {
    const existing = await this.getById(sellerId, productId);
    if (!existing) throw new AppError(404, 'PRODUCT_NOT_FOUND', 'Không tìm thấy sản phẩm.');
    if (status === 'ACTIVE') await requireDirectSaleEligibility(this.db, [sellerId], 'publish', true);

    await this.orm
      .update(products)
      .set({ status, updatedAt: sql`CURRENT_TIMESTAMP` })
      .where(eq(products.productId, existing.internalId));

    await this.record(sellerId, existing.productId, meta, 'PRODUCT.UPDATE_STATUS');
    return { productId: existing.productId, status };
  }

  async deleteProduct(
    sellerId: string,
    productId: string,
    meta: RequestMeta,
  ): Promise<{ productId: string; deleted: boolean }> {
    await this.orm
      .select({ productId: products.productId })
      .from(products)
      .where(
        and(
          eq(products.sellerId, sellerId),
          or(
            sql`${products.uuid}::text = ${productId}`,
            sql`${products.productId}::text = ${productId}`,
          ),
        ),
      )
      .for('update');

    const existing = await this.getById(sellerId, productId);
    if (!existing) throw new AppError(404, 'PRODUCT_NOT_FOUND', 'Không tìm thấy sản phẩm.');

    const held = await this.orm
      .select({ inventoryId: inventory.inventoryId })
      .from(inventory)
      .innerJoin(productSkus, eq(productSkus.skuId, inventory.skuId))
      .where(
        and(
          eq(productSkus.productId, existing.internalId),
          gt(inventory.reservedQuantity, 0),
        ),
      )
      .limit(1);

    if (held.length > 0) {
      throw new AppError(
        409,
        'PRODUCT_HAS_RESERVED_STOCK',
        'Sản phẩm đang được giữ hàng cho đơn hoặc đấu giá, không thể xóa.',
      );
    }

    await this.orm
      .update(products)
      .set({
        deletedAt: sql`CURRENT_TIMESTAMP`,
        status: 'INACTIVE',
        updatedAt: sql`CURRENT_TIMESTAMP`,
      })
      .where(eq(products.productId, existing.internalId));

    await this.record(sellerId, existing.productId, meta, 'PRODUCT.DELETE');
    return { productId: existing.productId, deleted: true };
  }
}

export class DrizzleSellerProductStore implements SellerProductStore {
  constructor(private readonly pool: pg.Pool) {}

  async transaction<T>(work: (tx: SellerProductTx) => Promise<T>): Promise<T> {
    const db = await this.pool.connect();
    try {
      await db.query('BEGIN');
      await db.query("SET LOCAL TIME ZONE 'UTC'");
      await db.query("SET LOCAL lock_timeout='5s'");
      await db.query("SET LOCAL statement_timeout='15s'");
      const result = await work(
        new DrizzleSellerProductTx(db, new InitialStockService(new DrizzleInitialStockRepository(db))),
      );
      await db.query('COMMIT');
      return result;
    } catch (error) {
      await db.query('ROLLBACK').catch(() => {});
      throw error;
    } finally {
      db.release();
    }
  }
}
