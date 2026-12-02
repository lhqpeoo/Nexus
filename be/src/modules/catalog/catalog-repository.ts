import type { DbPool } from '../../db/pool.js';
import { normalizeBigIntId, parseNumericToNumber } from '../../shared/utils/numeric-parser.js';
import type { ListProductsQueryInput } from './catalog-dto.js';
import type {
  CatalogCategoryNode,
  CatalogProductDetail,
  CatalogProductImage,
  CatalogProductSku,
  CatalogProductSummary,
} from './catalog-types.js';

interface CategoryRow {
  category_id: string;
  parent_category_id: string | null;
  category_name: string;
  category_slug: string;
  description: string | null;
  sort_order: number | string | null;
  status: string;
  product_count: number | string;
}

interface ProductSummaryRow {
  product_id: string;
  seller_id: string;
  seller_name: string | null;
  seller_reputation_score: number | string | null;
  seller_trust_level: string | null;
  category_id: string;
  category_name: string | null;
  category_slug: string | null;
  product_name: string;
  slug: string;
  description: string | null;
  condition_type: string | null;
  status: string;
  listing_type: string | null;
  base_price: string | number;
  currency: string | null;
  brand: string | null;
  weight_grams: number | string | null;
  view_count: number | string | null;
  sold_count: number | string | null;
  primary_image_url: string | null;
  primary_sku_code: string | null;
  primary_variant_name: string | null;
  available_quantity: number | string | null;
  warehouse_name: string | null;
  created_at: Date | string;
  total_items?: number | string;
}

interface ProductImageRow {
  image_id: string;
  product_id: string;
  image_url: string;
  alt_text: string | null;
  sort_order: number | string | null;
  is_primary: boolean | null;
}

interface ProductSkuRow {
  sku_id: string;
  product_id: string;
  sku_code: string;
  variant_name: string | null;
  attributes: string | Record<string, unknown> | null;
  price: string | number;
  weight_grams: number | string | null;
  status: string;
  available_quantity: number | string | null;
  warehouse_code: string | null;
  warehouse_name: string | null;
}

function parseSkuAttributes(raw: string | Record<string, unknown> | null): Record<string, unknown> | null {
  if (!raw) return null;
  if (typeof raw === 'object') return raw;
  try {
    const parsed: unknown = JSON.parse(raw);
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed)
      ? (parsed as Record<string, unknown>)
      : { value: raw };
  } catch {
    return { raw };
  }
}

function mapProductSummaryRow(row: ProductSummaryRow): CatalogProductSummary {
  const createdAt =
    row.created_at instanceof Date ? row.created_at.toISOString() : String(row.created_at);
  return {
    productId: normalizeBigIntId(row.product_id),
    sellerId: normalizeBigIntId(row.seller_id),
    sellerName: row.seller_name ?? 'Nexus Verified Seller',
    sellerReputationScore: parseNumericToNumber(row.seller_reputation_score, 85),
    sellerTrustLevel: row.seller_trust_level ?? 'HIGH',
    categoryId: normalizeBigIntId(row.category_id),
    categoryName: row.category_name ?? 'Uncategorized',
    categorySlug: row.category_slug ?? 'uncategorized',
    productName: row.product_name,
    slug: row.slug,
    description: row.description,
    conditionType: row.condition_type ?? 'NEW',
    status: row.status,
    listingType: row.listing_type ?? 'FIXED_PRICE',
    basePrice: parseNumericToNumber(row.base_price, 0),
    currency: (row.currency ?? 'VND').trim(),
    brand: row.brand,
    weightGrams: row.weight_grams !== null ? parseNumericToNumber(row.weight_grams, 0) : null,
    viewCount: parseNumericToNumber(row.view_count, 0),
    soldCount: parseNumericToNumber(row.sold_count, 0),
    primaryImageUrl: row.primary_image_url,
    primarySkuCode: row.primary_sku_code,
    primaryVariantName: row.primary_variant_name,
    availableQuantity: parseNumericToNumber(row.available_quantity, 0),
    warehouseName: row.warehouse_name,
    createdAt,
  };
}

export class CatalogRepository {
  constructor(private readonly pool: DbPool) {}

  /**
   * GET /api/v1/categories
   * Queries active categories from public.categories with active product counts.
   */
  async listActiveCategories(): Promise<CatalogCategoryNode[]> {
    const sql = `
      SELECT
        c.uuid::text AS category_id,
        p_cat.uuid::text AS parent_category_id,
        c.category_name,
        c.category_slug,
        c.description,
        COALESCE(c.sort_order, 0) AS sort_order,
        c.status,
        COUNT(p.product_id)::int AS product_count
      FROM public.categories c
      LEFT JOIN public.categories p_cat
        ON p_cat.category_id = c.parent_category_id
      LEFT JOIN public.products p
        ON p.category_id = c.category_id
       AND p.deleted_at IS NULL
       AND p.status = 'ACTIVE'
      WHERE c.deleted_at IS NULL
        AND c.status = 'ACTIVE'
      GROUP BY
        c.category_id,
        c.uuid,
        p_cat.uuid,
        c.category_name,
        c.category_slug,
        c.description,
        c.sort_order,
        c.status
      ORDER BY COALESCE(c.sort_order, 0) ASC, c.category_name ASC
    `;
    const result = await this.pool.query<CategoryRow>(sql);
    return result.rows.map(row => ({
      categoryId: normalizeBigIntId(row.category_id),
      parentCategoryId: row.parent_category_id ? normalizeBigIntId(row.parent_category_id) : null,
      categoryName: row.category_name,
      categorySlug: row.category_slug,
      description: row.description,
      sortOrder: parseNumericToNumber(row.sort_order, 0),
      status: row.status,
      level: 1,
      productCount: parseNumericToNumber(row.product_count, 0),
      children: [],
    }));
  }

  /**
   * GET /api/v1/products
   * Joins public.products with public.product_skus (price) and public.product_images (is_primary = true)
   * with SQL-level pagination (page & limit).
   */
  async listProductsPaginated(
    filters: ListProductsQueryInput,
    page: number,
    limit: number,
  ): Promise<{ items: CatalogProductSummary[]; totalItems: number }> {
    const params: unknown[] = [];
    const conditions: string[] = ["p.deleted_at IS NULL", "p.status = 'ACTIVE'"];

    if (filters.search) {
      params.push(`%${filters.search}%`);
      const idx = params.length;
      conditions.push(
        `(p.product_name ILIKE $${idx} OR COALESCE(p.brand, '') ILIKE $${idx} OR COALESCE(p.description, '') ILIKE $${idx} OR COALESCE(c.category_name, '') ILIKE $${idx} OR COALESCE(u.full_name, '') ILIKE $${idx} OR COALESCE(sku_info.primary_sku_code, '') ILIKE $${idx})`
      );
    }

    if (filters.categoryId) {
      params.push(filters.categoryId);
      const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(filters.categoryId);
      if (isUuid) {
        conditions.push(`p.category_id = (SELECT category_id FROM public.categories WHERE uuid = $${params.length}::uuid)`);
      } else {
        conditions.push(`p.category_id = $${params.length}::bigint`);
      }
    }

    if (filters.categorySlug) {
      params.push(filters.categorySlug);
      conditions.push(`c.category_slug = $${params.length}`);
    }

    if (filters.conditionType) {
      params.push(filters.conditionType);
      conditions.push(`UPPER(COALESCE(p.condition_type, 'NEW')) = UPPER($${params.length})`);
    }

    if (filters.minPrice !== undefined) {
      params.push(filters.minPrice);
      conditions.push(`COALESCE(sku_info.primary_sku_price, p.base_price) >= $${params.length}::numeric`);
    }

    if (filters.maxPrice !== undefined) {
      params.push(filters.maxPrice);
      conditions.push(`COALESCE(sku_info.primary_sku_price, p.base_price) <= $${params.length}::numeric`);
    }

    if (filters.minReputation !== undefined) {
      params.push(filters.minReputation);
      conditions.push(`COALESCE(rs.reputation_score, (to_jsonb(u)->>'reputation_score')::numeric, 85) >= $${params.length}`);
    }

    if (filters.trustLevel) {
      params.push(filters.trustLevel);
      conditions.push(`UPPER(COALESCE(rs.trust_level, to_jsonb(u)->>'trust_level', 'HIGH')) = UPPER($${params.length})`);
    }

    if (filters.inStockOnly === true) {
      conditions.push(`COALESCE(inv_info.available_quantity, 0) > 0`);
    }

    let orderByClause = 'p.created_at DESC, p.product_id DESC';
    if (filters.sortBy === 'PRICE_ASC') {
      orderByClause = 'COALESCE(sku_info.primary_sku_price, p.base_price) ASC, p.product_id ASC';
    } else if (filters.sortBy === 'PRICE_DESC') {
      orderByClause = 'COALESCE(sku_info.primary_sku_price, p.base_price) DESC, p.product_id DESC';
    } else if (filters.sortBy === 'NAME_ASC') {
      orderByClause = 'p.product_name ASC, p.product_id ASC';
    } else if (filters.sortBy === 'REPUTATION_DESC') {
      orderByClause = "COALESCE(rs.reputation_score, (to_jsonb(u)->>'reputation_score')::numeric, 85) DESC, p.product_id DESC";
    }

    const offset = (page - 1) * limit;
    params.push(limit);
    const limitParamIdx = params.length;
    params.push(offset);
    const offsetParamIdx = params.length;

    const sql = `
      SELECT
        p.uuid::text AS product_id,
        p.seller_id::text AS seller_id,
        u.full_name AS seller_name,
        COALESCE(rs.reputation_score, (to_jsonb(u)->>'reputation_score')::numeric, 85) AS seller_reputation_score,
        COALESCE(rs.trust_level, to_jsonb(u)->>'trust_level', 'HIGH') AS seller_trust_level,
        c.uuid::text AS category_id,
        c.category_name,
        c.category_slug,
        p.product_name,
        p.slug,
        p.description,
        p.condition_type,
        p.status,
        p.listing_type,
        COALESCE(sku_info.primary_sku_price, p.base_price)::text AS base_price,
        p.currency,
        p.brand,
        p.weight_grams,
        COALESCE(p.view_count, 0) AS view_count,
        COALESCE(p.sold_count, 0) AS sold_count,
        img_info.primary_image_url,
        sku_info.primary_sku_code,
        sku_info.primary_variant_name,
        COALESCE(inv_info.available_quantity, 0) AS available_quantity,
        inv_info.warehouse_name,
        p.created_at,
        COUNT(*) OVER()::int AS total_items
      FROM public.products p
      LEFT JOIN public.categories c
        ON c.category_id = p.category_id
       AND c.deleted_at IS NULL
      LEFT JOIN public.users u
        ON u.user_id = p.seller_id
       AND u.deleted_at IS NULL
      LEFT JOIN public.reputation_summaries rs
        ON rs.user_id = p.seller_id
      LEFT JOIN LATERAL (
        SELECT pi.image_url AS primary_image_url
        FROM public.product_images pi
        WHERE pi.product_id = p.product_id
        ORDER BY (pi.is_primary IS TRUE) DESC, COALESCE(pi.sort_order, 0) ASC, pi.image_id ASC
        LIMIT 1
      ) img_info ON true
      LEFT JOIN LATERAL (
        SELECT
          ps.sku_code AS primary_sku_code,
          ps.variant_name AS primary_variant_name,
          ps.price AS primary_sku_price
        FROM public.product_skus ps
        WHERE ps.product_id = p.product_id
          AND ps.status = 'ACTIVE'
        ORDER BY ps.sku_id ASC
        LIMIT 1
      ) sku_info ON true
      LEFT JOIN LATERAL (
        SELECT
          SUM(COALESCE(i.available_quantity, 0))::int AS available_quantity,
          MAX(w.warehouse_name) AS warehouse_name
        FROM public.product_skus ps2
        INNER JOIN public.inventory i
          ON i.sku_id = ps2.sku_id
        LEFT JOIN public.warehouses w
          ON w.warehouse_id = i.warehouse_id
        WHERE ps2.product_id = p.product_id
          AND ps2.status = 'ACTIVE'
      ) inv_info ON true
      WHERE ${conditions.join(' AND ')}
      ORDER BY ${orderByClause}
      LIMIT $${limitParamIdx} OFFSET $${offsetParamIdx}
    `;

    const result = await this.pool.query<ProductSummaryRow>(sql, params);
    const totalItems = result.rows.length > 0
      ? parseNumericToNumber(result.rows[0]?.total_items, 0)
      : 0;

    return {
      items: result.rows.map(mapProductSummaryRow),
      totalItems,
    };
  }

  /**
   * GET /api/v1/products/:id
   * Queries product detail along with all rows in public.product_images and public.product_skus.
   */
  async findProductByIdOrSlug(identifier: string): Promise<CatalogProductDetail | null> {
    const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(identifier);
    const isNumeric = /^\d+$/.test(identifier);
    const whereCondition = isUuid ? 'p.uuid = $1::uuid' : isNumeric ? 'p.product_id = $1::bigint' : 'p.slug = $1';

    const productSql = `
      SELECT
        p.uuid::text AS product_id,
        p.seller_id::text AS seller_id,
        u.full_name AS seller_name,
        COALESCE(rs.reputation_score, (to_jsonb(u)->>'reputation_score')::numeric, 85) AS seller_reputation_score,
        COALESCE(rs.trust_level, to_jsonb(u)->>'trust_level', 'HIGH') AS seller_trust_level,
        c.uuid::text AS category_id,
        c.category_name,
        c.category_slug,
        p.product_name,
        p.slug,
        p.description,
        p.condition_type,
        p.status,
        p.listing_type,
        p.base_price::text AS base_price,
        p.currency,
        p.brand,
        p.weight_grams,
        COALESCE(p.view_count, 0) AS view_count,
        COALESCE(p.sold_count, 0) AS sold_count,
        NULL::text AS primary_image_url,
        NULL::text AS primary_sku_code,
        NULL::text AS primary_variant_name,
        0 AS available_quantity,
        NULL::text AS warehouse_name,
        p.created_at
      FROM public.products p
      LEFT JOIN public.categories c
        ON c.category_id = p.category_id
       AND c.deleted_at IS NULL
      LEFT JOIN public.users u
        ON u.user_id = p.seller_id
       AND u.deleted_at IS NULL
      LEFT JOIN public.reputation_summaries rs
        ON rs.user_id = p.seller_id
      WHERE ${whereCondition}
        AND p.deleted_at IS NULL
        AND p.status = 'ACTIVE'
      LIMIT 1
    `;

    const productRes = await this.pool.query<ProductSummaryRow>(productSql, [identifier]);
    const productRow = productRes.rows[0];
    if (!productRow) {
      return null;
    }

    const summary = mapProductSummaryRow(productRow);
    const [images, skus] = await Promise.all([
      this.listProductImages(summary.productId),
      this.listProductSkus(summary.productId),
    ]);

    const totalStock = skus.reduce((acc, item) => acc + item.availableQuantity, 0);
    const primaryImage = images.find(img => img.isPrimary) ?? images[0];
    const primarySku = skus[0];

    return {
      ...summary,
      basePrice: primarySku ? primarySku.price : summary.basePrice,
      primaryImageUrl: primaryImage?.imageUrl ?? null,
      primarySkuCode: primarySku?.skuCode ?? null,
      primaryVariantName: primarySku?.variantName ?? null,
      availableQuantity: totalStock,
      warehouseName: primarySku?.warehouseName ?? null,
      images,
      skus,
    };
  }

  private async listProductImages(productId: string): Promise<CatalogProductImage[]> {
    const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(productId);
    const sql = `
      SELECT
        pi.image_id::text AS image_id,
        p.uuid::text AS product_id,
        pi.image_url,
        pi.alt_text,
        COALESCE(pi.sort_order, 0) AS sort_order,
        COALESCE(pi.is_primary, false) AS is_primary
      FROM public.product_images pi
      JOIN public.products p ON p.product_id = pi.product_id
      WHERE ${isUuid ? 'p.uuid = $1::uuid' : 'p.product_id = $1::bigint'}
      ORDER BY (pi.is_primary IS TRUE) DESC, COALESCE(pi.sort_order, 0) ASC, pi.image_id ASC
    `;
    const result = await this.pool.query<ProductImageRow>(sql, [productId]);
    return result.rows.map(row => ({
      imageId: normalizeBigIntId(row.image_id),
      productId: normalizeBigIntId(row.product_id),
      imageUrl: row.image_url,
      altText: row.alt_text,
      sortOrder: parseNumericToNumber(row.sort_order, 0),
      isPrimary: Boolean(row.is_primary),
    }));
  }

  private async listProductSkus(productId: string): Promise<CatalogProductSku[]> {
    const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(productId);
    const sql = `
      SELECT
        ps.sku_id::text AS sku_id,
        p.uuid::text AS product_id,
        ps.sku_code,
        ps.variant_name,
        ps.attributes,
        ps.price::text AS price,
        ps.weight_grams,
        ps.status,
        COALESCE(SUM(i.available_quantity), 0)::int AS available_quantity,
        MAX(w.warehouse_code) AS warehouse_code,
        MAX(w.warehouse_name) AS warehouse_name
      FROM public.product_skus ps
      JOIN public.products p ON p.product_id = ps.product_id
      LEFT JOIN public.inventory i
        ON i.sku_id = ps.sku_id
      LEFT JOIN public.warehouses w
        ON w.warehouse_id = i.warehouse_id
      WHERE ${isUuid ? 'p.uuid = $1::uuid' : 'p.product_id = $1::bigint'}
        AND ps.status = 'ACTIVE'
      GROUP BY
        ps.sku_id,
        p.uuid,
        ps.sku_code,
        ps.variant_name,
        ps.attributes,
        ps.price,
        ps.weight_grams,
        ps.status
      ORDER BY ps.sku_id ASC
    `;
    const result = await this.pool.query<ProductSkuRow>(sql, [productId]);
    return result.rows.map(row => ({
      skuId: normalizeBigIntId(row.sku_id),
      productId: normalizeBigIntId(row.product_id),
      skuCode: row.sku_code,
      variantName: row.variant_name ?? row.sku_code,
      attributes: parseSkuAttributes(row.attributes),
      price: parseNumericToNumber(row.price, 0),
      weightGrams: row.weight_grams !== null ? parseNumericToNumber(row.weight_grams, 0) : null,
      status: row.status,
      availableQuantity: parseNumericToNumber(row.available_quantity, 0),
      warehouseCode: row.warehouse_code,
      warehouseName: row.warehouse_name,
    }));
  }
}
