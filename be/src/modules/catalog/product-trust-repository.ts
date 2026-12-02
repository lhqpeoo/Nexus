import type { Pool, PoolClient } from 'pg';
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

interface ReviewAggregateRow {
  total_items: number;
  average_rating: string | number;
}

const asIso = (value: Date | string): string =>
  value instanceof Date ? value.toISOString() : new Date(value).toISOString();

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

const productMatch = `(p.uuid::text = $1 OR p.product_id::text = $1 OR p.slug = $1)`;

export class ProductTrustRepository implements ProductTrustRepositoryContract {
  constructor(private readonly pool: Pool) {}

  async productExists(productId: string): Promise<boolean> {
    const result = await this.pool.query<{ exists: boolean }>(
      `SELECT EXISTS (
         SELECT 1 FROM public.products p
         WHERE ${productMatch} AND p.status = 'ACTIVE' AND p.deleted_at IS NULL
       ) AS exists`,
      [productId],
    );
    return result.rows[0]?.exists === true;
  }

  async listReviews(productId: string, page: number, pageSize: number): Promise<ProductReviewSummary> {
    try {
      const aggregate = await this.pool.query<ReviewAggregateRow>(
        `SELECT COUNT(*)::int AS total_items,
                COALESCE(AVG(r.rating), 0)::numeric(4, 2)::text AS average_rating
         FROM public.product_reviews r
         JOIN public.products p ON p.product_id = r.product_id
         WHERE ${productMatch} AND p.status = 'ACTIVE' AND p.deleted_at IS NULL`,
        [productId],
      );
      const totalItems = aggregate.rows[0]?.total_items ?? 0;
      const offset = (page - 1) * pageSize;
      const reviews = await this.pool.query<ReviewRow>(
        `SELECT r.review_id::text,
                CASE WHEN NULLIF(btrim(u.full_name), '') IS NULL THEN 'Người mua'
                     ELSE LEFT(btrim(u.full_name), 1) || '***' END AS reviewer_name,
                r.rating, r.review_text, r.created_at
         FROM public.product_reviews r
         JOIN public.products p ON p.product_id = r.product_id
         JOIN public.users u ON u.user_id = r.buyer_id
         WHERE ${productMatch} AND p.status = 'ACTIVE' AND p.deleted_at IS NULL
         ORDER BY r.created_at DESC, r.review_id DESC
         LIMIT $2 OFFSET $3`,
        [productId, pageSize, offset],
      );
      return {
        items: reviews.rows.map(mapReview),
        totalItems,
        averageRating: Number(aggregate.rows[0]?.average_rating ?? 0),
        page,
        pageSize,
        totalPages: totalItems ? Math.ceil(totalItems / pageSize) : 0,
      };
    } catch {
      try {
        const offset = (page - 1) * pageSize;
        const agg = await this.pool.query<ReviewAggregateRow>(
          `SELECT COUNT(DISTINCT r.rating_id)::int AS total_items,
                  COALESCE(AVG(r.score), 0)::numeric(4, 2)::text AS average_rating
           FROM public.ratings r
           JOIN public.order_items oi ON oi.order_id = r.order_id
           JOIN public.products p ON p.product_id = oi.product_id
           WHERE ${productMatch} AND p.status = 'ACTIVE' AND p.deleted_at IS NULL`,
          [productId],
        );
        const totalItems = agg.rows[0]?.total_items ?? 0;
        const reviews = await this.pool.query<ReviewRow>(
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
           WHERE ${productMatch} AND p.status = 'ACTIVE' AND p.deleted_at IS NULL
           ORDER BY r.submitted_at DESC, r.rating_id DESC
           LIMIT $2 OFFSET $3`,
          [productId, pageSize, offset],
        );
        return {
          items: reviews.rows.map(mapReview),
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
    const client = await this.pool.connect();
    try {
      await client.query('BEGIN');
      const inserted = await client.query<ReviewRow>(
        `INSERT INTO public.product_reviews
           (product_id, buyer_id, order_id, rating, review_text)
         SELECT p.product_id, $2::bigint, $3::bigint, $4, $5
         FROM public.products p
         WHERE ${productMatch} AND p.status = 'ACTIVE' AND p.deleted_at IS NULL
         RETURNING review_id::text, rating, review_text, created_at`,
        [input.productId, input.buyerId, input.orderId, input.rating, input.reviewText ?? null],
      );
      if (!inserted.rows[0]) {
        throw new AppError(404, 'PRODUCT_NOT_FOUND', 'Không tìm thấy sản phẩm đang hoạt động.');
      }
      const row = inserted.rows[0];
      await this.audit(client, input.buyerId, 'PRODUCT_REVIEW_CREATED', 'PRODUCT_REVIEW', row.review_id, input.meta);
      await client.query('COMMIT');
      return mapReview({ ...row, reviewer_name: 'Bạn' });
    } catch (error) {
      await client.query('ROLLBACK');
      if ((error as { code?: string }).code === '23505') {
        throw new AppError(409, 'PRODUCT_REVIEW_ALREADY_EXISTS', 'Bạn đã đánh giá sản phẩm này trong đơn hàng.');
      }
      throw error;
    } finally {
      client.release();
    }
  }

  async listVerifications(productId: string): Promise<ProductVerification[]> {
    try {
      const result = await this.pool.query<VerificationRow>(
        `SELECT v.verification_id::text, v.issuing_organization, v.certificate_number,
                v.result, v.inspected_at, v.document_url, v.created_at, v.updated_at
         FROM public.product_verifications v
         JOIN public.products p ON p.product_id = v.product_id
         WHERE ${productMatch} AND p.status = 'ACTIVE' AND p.deleted_at IS NULL
         ORDER BY v.inspected_at DESC, v.verification_id DESC`,
        [productId],
      );
      return result.rows.map(mapVerification);
    } catch {
      return [];
    }
  }

  async createVerification(input: ProductVerificationInput): Promise<ProductVerification> {
    const client = await this.pool.connect();
    try {
      await client.query('BEGIN');
      const result = await client.query<VerificationRow>(
        `INSERT INTO public.product_verifications
           (product_id, issuing_organization, certificate_number, result, inspected_at,
            document_url, created_by, updated_by)
         SELECT p.product_id, $2, $3, $4, $5::timestamptz, $6, $7::bigint, $7::bigint
         FROM public.products p
         WHERE ${productMatch} AND p.status = 'ACTIVE' AND p.deleted_at IS NULL
         RETURNING verification_id::text, issuing_organization, certificate_number, result,
                   inspected_at, document_url, created_at, updated_at`,
        [input.productId, input.issuingOrganization, input.certificateNumber, input.result,
          input.inspectedAt, input.documentUrl, input.actorId],
      );
      const row = result.rows[0];
      if (!row) throw new AppError(404, 'PRODUCT_NOT_FOUND', 'Không tìm thấy sản phẩm đang hoạt động.');
      await this.audit(client, input.actorId, 'PRODUCT_VERIFICATION_CREATED', 'PRODUCT_VERIFICATION', row.verification_id, input.meta);
      await client.query('COMMIT');
      return mapVerification(row);
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally {
      client.release();
    }
  }

  async updateVerification(verificationId: string, input: ProductVerificationInput): Promise<ProductVerification | null> {
    const client = await this.pool.connect();
    try {
      await client.query('BEGIN');
      const result = await client.query<VerificationRow>(
        `UPDATE public.product_verifications v
         SET issuing_organization = $3, certificate_number = $4, result = $5,
             inspected_at = $6::timestamptz, document_url = $7,
             updated_by = $8::bigint, updated_at = NOW()
         FROM public.products p
         WHERE v.verification_id = $1::bigint AND v.product_id = p.product_id
           AND (p.uuid::text = $2 OR p.product_id::text = $2)
           AND p.status = 'ACTIVE' AND p.deleted_at IS NULL
         RETURNING v.verification_id::text, v.issuing_organization, v.certificate_number,
                   v.result, v.inspected_at, v.document_url, v.created_at, v.updated_at`,
        [verificationId, input.productId, input.issuingOrganization, input.certificateNumber,
          input.result, input.inspectedAt, input.documentUrl, input.actorId],
      );
      const row = result.rows[0];
      if (!row) {
        await client.query('ROLLBACK');
        return null;
      }
      await this.audit(client, input.actorId, 'PRODUCT_VERIFICATION_UPDATED', 'PRODUCT_VERIFICATION', row.verification_id, input.meta);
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
    client: PoolClient,
    actorId: string,
    action: string,
    entityType: string,
    entityId: string,
    meta: ProductReviewInput['meta'],
  ): Promise<void> {
    await client.query(
      `INSERT INTO public.audit_logs
         (actor_user_id, action, entity_type, entity_id, ip_address, user_agent, created_at)
       VALUES ($1::bigint, $2, $3, $4, $5, $6, NOW())`,
      [actorId, action, entityType, entityId, meta.ip, meta.userAgent],
    );
  }
}
