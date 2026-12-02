import type pg from 'pg';
import { randomUUID } from 'node:crypto';
import { wholeVnd } from '../../shared/utils/numeric-parser.js';
import { InitialStockService } from '../fulfillment/initial-stock-service.js';
import { InitialStockRepository } from '../fulfillment/initial-stock-repository.js';
import { requireDirectSaleEligibility } from '../reputation/seller-selling-policy.js';
import type { RequestMeta } from '../user/types/auth.js';
import { AppError } from '../../shared/errors.js';
import type { CreateSellerProductInput, SellerProductQuery, UpdateSellerProductInput } from './seller-product-dto.js';
import type { CreatedSellerProduct, SellerProduct, SellerProductDetail, SellerProductImage, SellerProductPage, SellerProductStore, SellerProductTx } from './seller-product-types.js';

export class PgSellerProductTx implements SellerProductTx {
  constructor(private db: pg.PoolClient, private stock: InitialStockService) {}
  async lock(key: string) { await this.db.query('SELECT pg_advisory_xact_lock(hashtextextended($1,0))', [key]); }
  async priorRequest(sellerId: string, key: string) {
    const result = await this.db.query<{ requestHash: string; body: string }>(`SELECT request_hash AS "requestHash",response_body AS body FROM public.idempotency_records
      WHERE operation=$1 AND idempotency_key=$2 AND status='COMPLETED' ORDER BY idempotency_record_id DESC LIMIT 1`, [`PRODUCT.CREATE:${sellerId}`, key]);
    const row = result.rows[0];
    return row ? { requestHash: row.requestHash, response: JSON.parse(row.body) as CreatedSellerProduct } : null;
  }
  async saveRequest(sellerId: string, key: string, requestHash: string, response: CreatedSellerProduct) {
    await this.db.query(`INSERT INTO public.idempotency_records(idempotency_key,operation,request_hash,resource_type,resource_id,response_code,response_body,status,completed_at)
      VALUES($1,$2,$3,'PRODUCT',$4,201,$5,'COMPLETED',CURRENT_TIMESTAMP)`, [key, `PRODUCT.CREATE:${sellerId}`, requestHash, response.productId, JSON.stringify(response)]);
  }
  async category(categoryId: string) {
    const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(categoryId);
    const sql = isUuid
      ? `SELECT category_id::text AS "categoryId", category_name AS "categoryName", uuid::text AS "uuid" FROM public.categories
         WHERE uuid=$1::uuid AND status='ACTIVE' AND deleted_at IS NULL FOR SHARE`
      : `SELECT category_id::text AS "categoryId", category_name AS "categoryName", uuid::text AS "uuid" FROM public.categories
         WHERE category_id=$1::bigint AND status='ACTIVE' AND deleted_at IS NULL FOR SHARE`;
    const result = await this.db.query<{ categoryId: string; categoryName: string; uuid: string }>(sql, [categoryId]);
    return result.rows[0] ?? null;
  }
  async maxImages() {
    const result = await this.db.query<{ value: string }>("SELECT config_value AS value FROM public.system_configs WHERE config_key='MAX_PRODUCT_IMAGES' AND is_secret=false");
    const value = result.rows[0] ? Number(JSON.parse(result.rows[0].value)) : 5;
    if (!Number.isSafeInteger(value) || value < 0) throw new Error('Invalid image policy');
    return Math.min(value, 5);
  }
  async skuExists(skuCode: string) {
    return (await this.db.query('SELECT sku_id FROM public.product_skus WHERE lower(sku_code)=lower($1) LIMIT 1', [skuCode])).rows.length > 0;
  }
  async insertProduct(sellerId: string, input: CreateSellerProductInput, slug: string, internalCategoryId: string) {
    if (input.status === 'ACTIVE') await requireDirectSaleEligibility(this.db, [sellerId], 'publish', true);
    const result = await this.db.query<{ productId: string; internalId: string; createdAt: Date }>(`INSERT INTO public.products
      (seller_id,category_id,product_name,slug,description,condition_type,status,listing_type,base_price,currency,brand,weight_grams,published_at)
      VALUES($1::bigint,$2::bigint,$3,$4,$5,$6,$7::varchar,'FIXED_PRICE',$8::numeric,'VND',NULLIF($9,''),$10,CASE WHEN $7::varchar='ACTIVE' THEN CURRENT_TIMESTAMP ELSE NULL END)
      RETURNING uuid::text AS "productId", product_id::text AS "internalId", created_at AS "createdAt"`,
    [sellerId,internalCategoryId,input.productName,slug,input.description,input.conditionType,input.status,input.basePrice,input.brand,input.weightGrams]);
    const row = result.rows[0]!;
    return { productId: row.productId, internalId: row.internalId, createdAt: row.createdAt.toISOString() };
  }
  async insertSku(productId: string, skuCode: string, input: CreateSellerProductInput) {
    const result = await this.db.query<{ skuId: string }>(`INSERT INTO public.product_skus(product_id,sku_code,variant_name,attributes,price,weight_grams,status)
      VALUES($1::bigint,$2,'Tiêu chuẩn','{}',$3::numeric,$4,'ACTIVE') RETURNING sku_id::text AS "skuId"`, [productId,skuCode,input.basePrice,input.weightGrams]);
    return result.rows[0]!.skuId;
  }
  async insertImages(productId: string, images: CreateSellerProductInput['images']) {
    for (const [index,image] of images.entries()) await this.db.query(`INSERT INTO public.product_images(product_id,image_url,alt_text,sort_order,is_primary)
      VALUES($1::bigint,$2,$3,$4,$5)`, [productId,image.imageUrl,image.altText,index,index === 0]);
  }
  initializeStock(skuId: string, productId: string, sellerId: string, input: CreateSellerProductInput, key: string) {
    return this.stock.initialize(skuId,productId,sellerId,input.warehouseId,input.quantity,key);
  }
  async record(sellerId: string, productId: string, meta: RequestMeta, action = 'PRODUCT.CREATE') {
    const eventId = randomUUID();
    const eventType = action === 'PRODUCT.UPDATE' ? 'ProductUpdated' : action === 'PRODUCT.DELETE' ? 'ProductDeleted' : 'ProductCreated';
    const payload = JSON.stringify({ productId, sellerId, action });
    await this.db.query(`INSERT INTO public.audit_logs(actor_user_id,action,entity_type,entity_id,ip_address,user_agent)
      VALUES($1::bigint,$2,'PRODUCT',$3,$4,$5)`, [sellerId,action,productId,meta.ip,meta.userAgent]);
    await this.db.query(`INSERT INTO public.event_logs(event_id,event_type,aggregate_type,aggregate_id,operator_user_id,message,payload,trace_id,occurred_at)
      VALUES($1,$2,'PRODUCT',$3,$4::bigint,$5,$6,$7,CURRENT_TIMESTAMP)`, [eventId,eventType,productId,sellerId,`Product action ${action}`,payload,meta.traceId]);
    await this.db.query(`INSERT INTO public.integration_outbox(event_id,event_type,aggregate_type,aggregate_id,payload,correlation_id)
      VALUES($1::uuid,$2,'PRODUCT',$3,$4,$5)`, [eventId,eventType,productId,payload,meta.traceId]);
  }
  async list(sellerId: string, query: SellerProductQuery): Promise<SellerProductPage> {
    const values = [sellerId,query.status,`%${query.q}%`];
    const where = `p.seller_id=$1::bigint AND p.deleted_at IS NULL AND ($2='ALL' OR p.status=$2)
      AND (p.product_name ILIKE $3 OR p.product_id::text ILIKE $3 OR p.uuid::text ILIKE $3)`;
    const count = await this.db.query<{ total: string }>(`SELECT count(p.product_id)::text AS total FROM public.products p WHERE ${where}`, values);
    const result = await this.db.query<Omit<SellerProduct,'createdAt'> & { createdAt: Date }>(`SELECT p.uuid::text AS "productId",p.product_name AS "productName",
      c.uuid::text AS "categoryId",c.category_name AS "categoryName",p.base_price::text AS "basePrice",p.status,p.created_at AS "createdAt",
      COALESCE((SELECT sum(i.available_quantity) FROM public.product_skus s JOIN public.inventory i ON i.sku_id=s.sku_id WHERE s.product_id=p.product_id),0)::float8 AS quantity,
      (SELECT image_url FROM public.product_images pi WHERE pi.product_id=p.product_id ORDER BY pi.is_primary DESC,pi.sort_order,pi.image_id LIMIT 1) AS "imageUrl"
      FROM public.products p JOIN public.categories c ON c.category_id=p.category_id WHERE ${where}
      ORDER BY p.created_at DESC,p.product_id DESC LIMIT $4 OFFSET $5`, [...values,query.pageSize,(query.page-1)*query.pageSize]);
    const totalItems = Number(count.rows[0]!.total);
    return { items:result.rows.map(row=>({...row,basePrice:wholeVnd(row.basePrice).toString(),createdAt:row.createdAt.toISOString()})),
      totalItems,page:query.page,pageSize:query.pageSize,totalPages:Math.ceil(totalItems/query.pageSize) };
  }
  async options() {
    const result = await this.db.query<{ warehouseId:string; warehouseName:string; warehouseCode:string }>(`SELECT uuid::text AS "warehouseId",
      warehouse_name AS "warehouseName",warehouse_code AS "warehouseCode" FROM public.warehouses WHERE status='ACTIVE' ORDER BY warehouse_name,warehouse_id`);
    return { warehouses:result.rows,maxImages:await this.maxImages() };
  }
  async getById(sellerId: string, productId: string): Promise<SellerProductDetail | null> {
    const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(productId);
    const where = isUuid ? 'p.uuid = $2::uuid' : 'p.product_id = $2::bigint';
    const res = await this.db.query<{
      productId: string; internalId: string; productName: string; slug: string;
      categoryId: string; categoryName: string; description: string | null; conditionType: string;
      status: string; basePrice: string; brand: string | null; weightGrams: number | null;
      createdAt: Date; updatedAt: Date | null; quantity: number; imageUrl: string | null;
    }>(`
      SELECT p.uuid::text AS "productId", p.product_id::text AS "internalId", p.product_name AS "productName", p.slug,
        c.uuid::text AS "categoryId", c.category_name AS "categoryName", p.description, p.condition_type AS "conditionType",
        p.status, p.base_price::text AS "basePrice", p.brand, p.weight_grams AS "weightGrams",
        p.created_at AS "createdAt", p.updated_at AS "updatedAt",
        COALESCE((SELECT sum(i.available_quantity) FROM public.product_skus s JOIN public.inventory i ON i.sku_id=s.sku_id WHERE s.product_id=p.product_id),0)::float8 AS quantity,
        (SELECT image_url FROM public.product_images pi WHERE pi.product_id=p.product_id ORDER BY pi.is_primary DESC,pi.sort_order,pi.image_id LIMIT 1) AS "imageUrl"
      FROM public.products p
      JOIN public.categories c ON c.category_id=p.category_id
      WHERE p.seller_id=$1::bigint AND p.deleted_at IS NULL AND ${where}
      LIMIT 1
    `, [sellerId, productId]);

    const row = res.rows[0];
    if (!row) return null;

    const imagesRes = await this.db.query<SellerProductImage>(`
      SELECT pi.image_id::text AS "imageId", pi.image_url AS "imageUrl", pi.alt_text AS "altText",
        pi.is_primary AS "isPrimary", pi.sort_order AS "sortOrder"
      FROM public.product_images pi
      WHERE pi.product_id=$1::bigint
      ORDER BY pi.is_primary DESC, pi.sort_order ASC, pi.image_id ASC
    `, [row.internalId]);

    const skusRes = await this.db.query<{
      skuId: string; skuCode: string; variantName: string | null; price: string;
      weightGrams: number | null; status: string; quantity: number;
      warehouseId: string | null; warehouseName: string | null;
    }>(`
      SELECT s.sku_id::text AS "skuId", s.sku_code AS "skuCode", s.variant_name AS "variantName",
        s.price::text AS price, s.weight_grams AS "weightGrams", s.status,
        COALESCE((SELECT sum(i.available_quantity) FROM public.inventory i WHERE i.sku_id=s.sku_id), 0)::float8 AS quantity,
        (SELECT w.uuid::text FROM public.inventory i JOIN public.warehouses w ON w.warehouse_id=i.warehouse_id WHERE i.sku_id=s.sku_id LIMIT 1) AS "warehouseId",
        (SELECT w.warehouse_name FROM public.inventory i JOIN public.warehouses w ON w.warehouse_id=i.warehouse_id WHERE i.sku_id=s.sku_id LIMIT 1) AS "warehouseName"
      FROM public.product_skus s
      WHERE s.product_id=$1::bigint
      ORDER BY s.sku_id ASC
    `, [row.internalId]);

    const primarySku = skusRes.rows[0];
    return {
      ...row,
      basePrice: wholeVnd(row.basePrice).toString(),
      createdAt: row.createdAt ? new Date(row.createdAt).toISOString() : new Date().toISOString(),
      updatedAt: row.updatedAt ? new Date(row.updatedAt).toISOString() : undefined,
      images: imagesRes.rows,
      skus: skusRes.rows.map(s => ({ ...s, price: wholeVnd(s.price).toString() })),
      skuId: primarySku?.skuId,
      skuCode: primarySku?.skuCode,
      warehouseId: primarySku?.warehouseId ?? null,
      warehouseName: primarySku?.warehouseName ?? null,
    };
  }
  async updateProduct(sellerId: string, productId: string, input: UpdateSellerProductInput, meta: RequestMeta): Promise<SellerProductDetail> {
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

    await this.db.query(`
      UPDATE public.products
      SET product_name = COALESCE($1, product_name),
          category_id = COALESCE($2::bigint, category_id),
          description = COALESCE($3, description),
          condition_type = COALESCE($4, condition_type),
          base_price = COALESCE($5::numeric, base_price),
          brand = COALESCE($6, brand),
          weight_grams = COALESCE($7, weight_grams),
          status = COALESCE($8, status),
          updated_at = CURRENT_TIMESTAMP
      WHERE product_id = $9::bigint
    `, [
      input.productName ?? null,
      internalCategoryId,
      input.description ?? null,
      input.conditionType ?? null,
      input.basePrice ?? null,
      input.brand !== undefined ? input.brand : null,
      input.weightGrams ?? null,
      input.status ?? null,
      existing.internalId
    ]);

    if (input.basePrice !== undefined || input.weightGrams !== undefined) {
      await this.db.query(`
        UPDATE public.product_skus
        SET price = COALESCE($1::numeric, price),
            weight_grams = COALESCE($2, weight_grams),
            updated_at = CURRENT_TIMESTAMP
        WHERE product_id = $3::bigint
      `, [input.basePrice ?? null, input.weightGrams ?? null, existing.internalId]);
    }

    if (input.images !== undefined) {
      await this.db.query('DELETE FROM public.product_images WHERE product_id = $1::bigint', [existing.internalId]);
      await this.insertImages(existing.internalId, input.images);
    }

    await this.record(sellerId, existing.productId, meta, 'PRODUCT.UPDATE');
    const updated = await this.getById(sellerId, existing.productId);
    if (!updated) throw new AppError(500, 'UPDATE_FAILED', 'Không thể đọc lại dữ liệu sản phẩm sau khi sửa.');
    return updated;
  }
  async updateStatus(sellerId: string, productId: string, status: 'ACTIVE' | 'INACTIVE' | 'DRAFT', meta: RequestMeta): Promise<{ productId: string; status: string }> {
    const existing = await this.getById(sellerId, productId);
    if (!existing) throw new AppError(404, 'PRODUCT_NOT_FOUND', 'Không tìm thấy sản phẩm.');
    if (status === 'ACTIVE') await requireDirectSaleEligibility(this.db, [sellerId], 'publish', true);

    await this.db.query(`
      UPDATE public.products
      SET status = $1, updated_at = CURRENT_TIMESTAMP
      WHERE product_id = $2::bigint
    `, [status, existing.internalId]);

    await this.record(sellerId, existing.productId, meta, 'PRODUCT.UPDATE_STATUS');
    return { productId: existing.productId, status };
  }
  async deleteProduct(sellerId: string, productId: string, meta: RequestMeta): Promise<{ productId: string; deleted: boolean }> {
    await this.db.query('SELECT product_id FROM products WHERE seller_id=$1::bigint AND (uuid::text=$2 OR product_id::text=$2) FOR UPDATE', [sellerId,productId]);
    const existing = await this.getById(sellerId, productId);
    if (!existing) throw new AppError(404, 'PRODUCT_NOT_FOUND', 'Không tìm thấy sản phẩm.');
    const held = await this.db.query('SELECT i.inventory_id FROM inventory i JOIN product_skus s ON s.sku_id=i.sku_id WHERE s.product_id=$1::bigint AND i.reserved_quantity>0 LIMIT 1', [existing.internalId]);
    if (held.rowCount) throw new AppError(409, 'PRODUCT_HAS_RESERVED_STOCK', 'Sản phẩm đang được giữ hàng cho đơn hoặc đấu giá, không thể xóa.');

    await this.db.query(`
      UPDATE public.products
      SET deleted_at = CURRENT_TIMESTAMP, status = 'INACTIVE', updated_at = CURRENT_TIMESTAMP
      WHERE product_id = $1::bigint
    `, [existing.internalId]);

    await this.record(sellerId, existing.productId, meta, 'PRODUCT.DELETE');
    return { productId: existing.productId, deleted: true };
  }
}
export class PgSellerProductStore implements SellerProductStore {
  constructor(private pool: pg.Pool) {}
  async transaction<T>(work: (tx: SellerProductTx) => Promise<T>): Promise<T> {
    const db = await this.pool.connect();
    try {
      await db.query('BEGIN');
      await db.query("SET LOCAL TIME ZONE 'UTC'");
      await db.query("SET LOCAL lock_timeout='5s'");
      await db.query("SET LOCAL statement_timeout='15s'");
      const result = await work(new PgSellerProductTx(db,new InitialStockService(new InitialStockRepository(db))));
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
