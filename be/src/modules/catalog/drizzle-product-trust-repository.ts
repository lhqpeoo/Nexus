import { and, desc, eq, isNull, or, sql } from 'drizzle-orm';
import type { Pool } from 'pg';
import { createOrm, type OrmDatabase } from '../../db/orm.js';
import {
  auditLogs,
  productReviews,
  products,
  productVerifications,
  users,
} from '../../db/schema.js';
import { AppError } from '../../shared/errors.js';
import type {
  ProductReview,
  ProductReviewInput,
  ProductReviewSummary,
  ProductTrustRepository as ProductTrustRepositoryContract,
  ProductVerification,
  ProductVerificationInput,
  VerificationResult,
} from './product-trust-types.js';

interface ReviewRow {
  review_id: string;
  reviewer_name: string;
  rating: number;
  review_text: string | null;
  created_at: Date | string;
}

interface VerificationRow {
  verification_id: string;
  issuing_organization: string;
  certificate_number: string;
  result: VerificationResult;
  inspected_at: Date | string;
  document_url: string;
  created_at: Date | string;
  updated_at: Date | string;
}

import { utcTimestamp } from '../../shared/utc-timestamp.js';
const asIso = (value: Date | string): string => utcTimestamp(value);

function mapReview(row: ReviewRow): ProductReview {
  return {
    reviewId: row.review_id,
    reviewerName: row.reviewer_name,
    rating: row.rating,
    reviewText: row.review_text,
    createdAt: asIso(row.created_at),
  };
}

function mapVerification(row: VerificationRow): ProductVerification {
  return {
    verificationId: row.verification_id,
    issuingOrganization: row.issuing_organization,
    certificateNumber: row.certificate_number,
    result: row.result,
    inspectedAt: asIso(row.inspected_at),
    documentUrl: row.document_url,
    createdAt: asIso(row.created_at),
    updatedAt: asIso(row.updated_at),
  };
}

const PRODUCT_TRUST_BOOTSTRAP_STATEMENTS = [
  `CREATE TABLE IF NOT EXISTS public.product_reviews (
    review_id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    product_id bigint NOT NULL REFERENCES public.products(product_id),
    buyer_id bigint NOT NULL REFERENCES public.users(user_id),
    order_id bigint NOT NULL REFERENCES public.orders(order_id),
    rating integer NOT NULL CHECK (rating BETWEEN 1 AND 5),
    review_text text NULL,
    created_at timestamptz NOT NULL DEFAULT NOW(),
    CONSTRAINT uq_product_reviews_order_product_buyer UNIQUE (order_id, product_id, buyer_id)
  )`,
  `CREATE INDEX IF NOT EXISTS idx_product_reviews_product_created
    ON public.product_reviews (product_id, created_at DESC, review_id DESC)`,
  `CREATE TABLE IF NOT EXISTS public.product_verifications (
    verification_id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    product_id bigint NOT NULL REFERENCES public.products(product_id),
    issuing_organization varchar(255) NOT NULL,
    certificate_number varchar(120) NOT NULL,
    result varchar(40) NOT NULL CHECK (result IN ('AUTHENTIC', 'NOT_AUTHENTIC', 'INCONCLUSIVE')),
    inspected_at timestamptz NOT NULL,
    document_url varchar(1000) NOT NULL,
    created_by bigint NULL REFERENCES public.users(user_id),
    updated_by bigint NULL REFERENCES public.users(user_id),
    created_at timestamptz NOT NULL DEFAULT NOW(),
    updated_at timestamptz NOT NULL DEFAULT NOW()
  )`,
  `CREATE INDEX IF NOT EXISTS idx_product_verifications_product_inspected
    ON public.product_verifications (product_id, inspected_at DESC, verification_id DESC)`,
];

export class DrizzleProductTrustRepository implements ProductTrustRepositoryContract {
  private readonly orm: OrmDatabase;
  private schemaReadyPromise: Promise<void> | null = null;

  constructor(private readonly pool: Pool) {
    this.orm = createOrm(pool);
  }

  private async ensureSchema(): Promise<void> {
    if (!this.schemaReadyPromise) {
      this.schemaReadyPromise = (async () => {
        for (const stmt of PRODUCT_TRUST_BOOTSTRAP_STATEMENTS) {
          try {
            await this.pool.query(stmt);
          } catch {
            // Ignore DDL permission/existing object notices
          }
        }
      })();
    }
    return this.schemaReadyPromise;
  }

  private matchProduct(productId: string) {
    return and(
      or(
        sql`${products.uuid}::text = ${productId}`,
        sql`${products.productId}::text = ${productId}`,
        sql`${products.slug} = ${productId}`,
      ),
      eq(products.status, 'ACTIVE'),
      isNull(products.deletedAt),
    );
  }

  async productExists(productId: string): Promise<boolean> {
    const rows = await this.orm
      .select({ id: products.productId })
      .from(products)
      .where(this.matchProduct(productId))
      .limit(1);
    return rows.length > 0;
  }

  async listReviews(
    productId: string,
    page: number,
    pageSize: number,
  ): Promise<ProductReviewSummary> {
    await this.ensureSchema();
    try {
      const aggregateRows = await this.orm
        .select({
          total_items: sql<number>`COUNT(*)::int`,
          average_rating: sql<string>`COALESCE(AVG(${productReviews.rating}), 0)::numeric(4, 2)::text`,
        })
        .from(productReviews)
        .innerJoin(products, eq(products.productId, productReviews.productId))
        .where(this.matchProduct(productId));

      const totalItems = aggregateRows[0]?.total_items ?? 0;
      const offset = (page - 1) * pageSize;

      const reviewRows = await this.orm
        .select({
          review_id: sql<string>`${productReviews.reviewId}::text`,
          reviewer_name: sql<string>`CASE WHEN NULLIF(btrim(${users.fullName}), '') IS NULL THEN 'Người mua' ELSE LEFT(btrim(${users.fullName}), 1) || '***' END`,
          rating: productReviews.rating,
          review_text: productReviews.reviewText,
          created_at: productReviews.createdAt,
        })
        .from(productReviews)
        .innerJoin(products, eq(products.productId, productReviews.productId))
        .innerJoin(users, eq(users.userId, productReviews.buyerId))
        .where(this.matchProduct(productId))
        .orderBy(desc(productReviews.createdAt), desc(productReviews.reviewId))
        .limit(pageSize)
        .offset(offset);

      return {
        items: reviewRows.map(mapReview),
        totalItems,
        averageRating: Number(aggregateRows[0]?.average_rating ?? 0),
        page,
        pageSize,
        totalPages: totalItems ? Math.ceil(totalItems / pageSize) : 0,
      };
    } catch {
      try {
        const offset = (page - 1) * pageSize;
        const agg = await this.pool.query<{ total_items: number; average_rating: string }>(
          `SELECT COUNT(DISTINCT r.rating_id)::int AS total_items,
                  COALESCE(AVG(r.score), 0)::numeric(4, 2)::text AS average_rating
           FROM public.ratings r
           JOIN public.order_items oi ON oi.order_id = r.order_id
           JOIN public.products p ON p.product_id = oi.product_id
           WHERE (p.uuid::text = $1 OR p.product_id::text = $1 OR p.slug = $1)
             AND p.status = 'ACTIVE' AND p.deleted_at IS NULL`,
          [productId],
        );
        const totalItems = agg.rows[0]?.total_items ?? 0;
        const rows = await this.pool.query<ReviewRow>(
          `SELECT DISTINCT ON (r.submitted_at, r.rating_id)
                  r.rating_id::text AS review_id,
                  CASE WHEN NULLIF(btrim(u.full_name), '') IS NULL THEN 'Người mua'
                       ELSE LEFT(btrim(u.full_name), 1) || '***' END AS reviewer_name,
                  r.score::int AS rating,
                  r.comment AS review_text,
                  r.submitted_at AS created_at
           FROM public.ratings r
           JOIN public.order_items oi ON oi.order_id = r.order_id
           JOIN public.products p ON p.product_id = oi.product_id
           JOIN public.users u ON u.user_id = r.rater_id
           WHERE (p.uuid::text = $1 OR p.product_id::text = $1 OR p.slug = $1)
             AND p.status = 'ACTIVE' AND p.deleted_at IS NULL
           ORDER BY r.submitted_at DESC, r.rating_id DESC
           LIMIT $2 OFFSET $3`,
          [productId, pageSize, offset],
        );
        return {
          items: rows.rows.map(mapReview),
          totalItems,
          averageRating: Number(agg.rows[0]?.average_rating ?? 0),
          page,
          pageSize,
          totalPages: totalItems ? Math.ceil(totalItems / pageSize) : 0,
        };
      } catch {
        return {
          items: [],
          totalItems: 0,
          averageRating: 0,
          page,
          pageSize,
          totalPages: 0,
        };
      }
    }
  }

  async createReview(input: ProductReviewInput): Promise<ProductReview> {
    await this.ensureSchema();
    const client = await this.pool.connect();
    try {
      const txOrm = createOrm(client);
      await client.query('BEGIN');
      const productRows = await txOrm
        .select({ productId: products.productId })
        .from(products)
        .where(this.matchProduct(input.productId))
        .limit(1);

      const targetProduct = productRows[0];
      if (!targetProduct) {
        throw new AppError(404, 'PRODUCT_NOT_FOUND', 'Không tìm thấy sản phẩm đang hoạt động.');
      }

      const inserted = await txOrm
        .insert(productReviews)
        .values({
          productId: targetProduct.productId,
          buyerId: input.buyerId,
          orderId: input.orderId,
          rating: input.rating,
          reviewText: input.reviewText ?? null,
        })
        .returning({
          review_id: sql<string>`${productReviews.reviewId}::text`,
          rating: productReviews.rating,
          review_text: productReviews.reviewText,
          created_at: productReviews.createdAt,
        });

      const row = inserted[0]!;
      await this.audit(
        txOrm,
        input.buyerId,
        'PRODUCT_REVIEW_CREATED',
        'PRODUCT_REVIEW',
        row.review_id,
        input.meta,
      );
      await client.query('COMMIT');
      return mapReview({ ...row, reviewer_name: 'Bạn' });
    } catch (error) {
      await client.query('ROLLBACK');
      if ((error as { code?: string }).code === '23505') {
        throw new AppError(
          409,
          'PRODUCT_REVIEW_ALREADY_EXISTS',
          'Bạn đã đánh giá sản phẩm này trong đơn hàng.',
        );
      }
      throw error;
    } finally {
      client.release();
    }
  }

  async listVerifications(productId: string): Promise<ProductVerification[]> {
    await this.ensureSchema();
    try {
      const rows = await this.orm
        .select({
          verification_id: sql<string>`${productVerifications.verificationId}::text`,
          issuing_organization: productVerifications.issuingOrganization,
          certificate_number: productVerifications.certificateNumber,
          result: sql<VerificationResult>`${productVerifications.result}`,
          inspected_at: productVerifications.inspectedAt,
          document_url: productVerifications.documentUrl,
          created_at: productVerifications.createdAt,
          updated_at: productVerifications.updatedAt,
        })
        .from(productVerifications)
        .innerJoin(products, eq(products.productId, productVerifications.productId))
        .where(this.matchProduct(productId))
        .orderBy(desc(productVerifications.inspectedAt), desc(productVerifications.verificationId));
      return rows.map(mapVerification);
    } catch {
      return [];
    }
  }

  async createVerification(input: ProductVerificationInput): Promise<ProductVerification> {
    const client = await this.pool.connect();
    try {
      const txOrm = createOrm(client);
      await client.query('BEGIN');
      const productRows = await txOrm
        .select({ productId: products.productId })
        .from(products)
        .where(this.matchProduct(input.productId))
        .limit(1);

      const targetProduct = productRows[0];
      if (!targetProduct) {
        throw new AppError(404, 'PRODUCT_NOT_FOUND', 'Không tìm thấy sản phẩm đang hoạt động.');
      }

      const inserted = await txOrm
        .insert(productVerifications)
        .values({
          productId: targetProduct.productId,
          issuingOrganization: input.issuingOrganization,
          certificateNumber: input.certificateNumber,
          result: input.result,
          inspectedAt: sql`${input.inspectedAt}::timestamptz`,
          documentUrl: input.documentUrl,
          createdBy: input.actorId,
          updatedBy: input.actorId,
        })
        .returning({
          verification_id: sql<string>`${productVerifications.verificationId}::text`,
          issuing_organization: productVerifications.issuingOrganization,
          certificate_number: productVerifications.certificateNumber,
          result: sql<VerificationResult>`${productVerifications.result}`,
          inspected_at: productVerifications.inspectedAt,
          document_url: productVerifications.documentUrl,
          created_at: productVerifications.createdAt,
          updated_at: productVerifications.updatedAt,
        });

      const row = inserted[0]!;
      await this.audit(
        txOrm,
        input.actorId,
        'PRODUCT_VERIFICATION_CREATED',
        'PRODUCT_VERIFICATION',
        row.verification_id,
        input.meta,
      );
      await client.query('COMMIT');
      return mapVerification(row);
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally {
      client.release();
    }
  }

  async updateVerification(
    verificationId: string,
    input: ProductVerificationInput,
  ): Promise<ProductVerification | null> {
    const client = await this.pool.connect();
    try {
      const txOrm = createOrm(client);
      await client.query('BEGIN');
      const res = await txOrm.execute<VerificationRow & Record<string, unknown>>(sql`
        UPDATE public.product_verifications v
        SET issuing_organization = ${input.issuingOrganization},
            certificate_number = ${input.certificateNumber},
            result = ${input.result},
            inspected_at = ${input.inspectedAt}::timestamptz,
            document_url = ${input.documentUrl},
            updated_by = ${input.actorId}::bigint,
            updated_at = NOW()
        FROM public.products p
        WHERE v.verification_id = ${verificationId}::bigint
          AND v.product_id = p.product_id
          AND (p.uuid::text = ${input.productId} OR p.product_id::text = ${input.productId})
          AND p.status = 'ACTIVE'
          AND p.deleted_at IS NULL
        RETURNING v.verification_id::text, v.issuing_organization, v.certificate_number,
                  v.result, v.inspected_at, v.document_url, v.created_at, v.updated_at
      `);
      const row = res.rows[0];
      if (!row) {
        await client.query('ROLLBACK');
        return null;
      }
      await this.audit(
        txOrm,
        input.actorId,
        'PRODUCT_VERIFICATION_UPDATED',
        'PRODUCT_VERIFICATION',
        row.verification_id,
        input.meta,
      );
      await client.query('COMMIT');
      return mapVerification(row);
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally {
      client.release();
    }
  }

  private async audit(
    txOrm: OrmDatabase,
    actorId: string,
    action: string,
    entityType: string,
    entityId: string,
    meta: ProductReviewInput['meta'],
  ): Promise<void> {
    await txOrm.insert(auditLogs).values({
      actorUserId: actorId,
      action,
      entityType,
      entityId,
      ipAddress: meta.ip,
      userAgent: meta.userAgent,
      createdAt: sql`NOW()`,
    });
  }
}
