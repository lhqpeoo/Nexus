import type pg from 'pg';
import { utcTimestamp } from '../../shared/utc-timestamp.js';
import { buyerConfirmedAtSql } from '../checkout/buyer-order-receipt.js';
import { complaintNotificationCtes } from './order-complaint-notifications.js';
import { saveComplaintEvidence } from './order-complaint-evidence.js';
import type { RatingImage } from '../iam/profile-rating-images.js';
import { listSellerViolations, recordSellerViolation } from './seller-violation-repository.js';

export type ComplaintStatus = 'OPEN' | 'IN_PROGRESS' | 'WAITING_SELLER' | 'SELLER_RESPONDED' | 'RESOLVED';
export type ComplaintRole = 'BUYER' | 'SELLER' | 'SUPPORT' | 'ADMIN';
type Row = {
  uuid: string; request_code: string; order_code: string; subject: string; description: string;
  status: ComplaintStatus; created_at: string | Date; updated_at: string | Date;
  requester_name: string; seller_name: string; assignee_name: string | null; assigned_to_me: boolean;
  resolution: string | null;
  allow_receipt_confirmation: boolean | null;
  seller_agrees: boolean | null;
  seller_reply: string | null;
  seller_response_due_at: Date | string | null;
  seller_at_fault: boolean | null; buyer_image_ids: string[]; seller_image_ids: string[];
};

const projection = `SELECT r.uuid::text, r.request_code, o.order_code, r.subject, r.description,
  r.status, r.created_at, r.updated_at, buyer.full_name AS requester_name,
  seller.full_name AS seller_name, assignee.full_name AS assignee_name,
  COALESCE(r.assigned_to = $1::bigint, false) AS assigned_to_me, result.message AS resolution,
  r.allow_receipt_confirmation, r.seller_agrees, seller_reply.message AS seller_reply, r.seller_response_due_at,
  r.seller_at_fault,
  ARRAY(SELECT e.uuid::text FROM public.order_complaint_evidence e
    WHERE e.request_id = r.request_id AND e.party = 'BUYER' ORDER BY e.position) AS buyer_image_ids,
  ARRAY(SELECT e.uuid::text FROM public.order_complaint_evidence e
    WHERE e.request_id = r.request_id AND e.party = 'SELLER' ORDER BY e.position) AS seller_image_ids
 FROM public.support_requests r
 JOIN public.orders o ON o.order_id = r.order_id
 JOIN public.users buyer ON buyer.user_id = r.requester_id
 JOIN public.users seller ON seller.user_id = o.seller_id
 LEFT JOIN public.users assignee ON assignee.user_id = r.assigned_to
 LEFT JOIN LATERAL (
   SELECT m.message FROM public.support_request_messages m
   WHERE m.request_id = r.request_id AND m.sender_id = r.assigned_to AND NOT m.is_internal_note
   ORDER BY m.created_at DESC, m.support_message_id DESC LIMIT 1
 ) result ON r.status = 'RESOLVED'
 LEFT JOIN LATERAL (
   SELECT m.message FROM public.support_request_messages m
   WHERE m.request_id = r.request_id AND m.sender_id = o.seller_id AND NOT m.is_internal_note
   ORDER BY m.created_at DESC, m.support_message_id DESC LIMIT 1
 ) seller_reply ON r.seller_agrees IS NOT NULL`;

function mapComplaint(row: Row, includeSellerReply: boolean) {
  return {
    id: row.uuid, code: row.request_code, orderCode: row.order_code, subject: row.subject,
    description: row.description, status: row.status, createdAt: utcTimestamp(row.created_at),
    updatedAt: utcTimestamp(row.updated_at), requesterName: row.requester_name, sellerName: row.seller_name,
    assigneeName: row.assignee_name, assignedToMe: row.assigned_to_me, resolution: row.resolution ??
      (row.status === 'RESOLVED' && row.seller_agrees && row.seller_at_fault ? 'Người bán đã xác nhận có lỗi.' : null),
    sellerAtFault: row.seller_at_fault,
    buyerImageIds: row.buyer_image_ids,
    sellerImageIds: includeSellerReply ? row.seller_image_ids : [],
    allowReceiptConfirmation: row.allow_receipt_confirmation,
    sellerResponseDueAt: row.seller_response_due_at ? utcTimestamp(row.seller_response_due_at) : null,
    sellerReply: includeSellerReply && row.seller_agrees !== null && row.seller_reply !== null
      ? { agrees: row.seller_agrees, message: row.seller_reply } : null,
  };
}

export class OrderComplaintRepository {
  constructor(private readonly pool: pg.Pool) {}

  private async transact<T>(work: (client: pg.PoolClient) => Promise<T>): Promise<T> {
    const client = await this.pool.connect();
    try {
      await client.query('BEGIN');
      const result = await work(client);
      await client.query('COMMIT');
      return result;
    } catch (error) {
      await client.query('ROLLBACK').catch(() => undefined);
      throw error;
    } finally {
      client.release();
    }
  }

  async evidence(userId: string, role: ComplaintRole, imageId: string) {
    const { rows: [image] } = await this.pool.query<RatingImage>(`
      SELECT e.content_type AS "contentType", e.image_bytes AS bytes
      FROM public.order_complaint_evidence e JOIN public.support_requests r USING (request_id)
      JOIN public.orders o USING (order_id)
      WHERE e.uuid = $3::uuid AND (
        ($2 = 'BUYER' AND e.party = 'BUYER' AND r.requester_id = $1::bigint AND o.buyer_id = $1::bigint)
        OR ($2 = 'SELLER' AND o.seller_id = $1::bigint
          AND (r.seller_response_due_at IS NOT NULL OR r.seller_agrees IS NOT NULL))
        OR $2 = 'SUPPORT'
        OR ($2 = 'ADMIN' AND EXISTS (SELECT 1 FROM public.reputation_penalties v WHERE v.reference_id = r.request_id
          AND v.penalty_type = 'SELLER_ORDER_COMPLAINT' AND v.reference_type = 'SUPPORT_REQUEST'))
      )`, [userId, role, imageId]);
    return image;
  }

  violations(month: string, seller: string, page: number) {
    return listSellerViolations(this.pool, month, seller, page);
  }

  async forBuyer(userId: string) {
    const result = await this.pool.query<Row>(`${projection}
      WHERE r.requester_id = $1::bigint AND o.buyer_id = $1::bigint
      ORDER BY r.created_at DESC, r.request_id DESC`, [userId]);
    return result.rows.map(row => mapComplaint(row, false));
  }

  async forSupport(userId: string, page: number, status?: ComplaintStatus, id?: string) {
    const size = 10;
    const result = await this.pool.query<Row>(`${projection}
      WHERE ($2::text IS NULL OR r.status = $2) AND ($5::uuid IS NULL OR r.uuid = $5::uuid)
      ORDER BY r.created_at DESC, r.request_id DESC LIMIT $3::int OFFSET $4::int`,
      [userId, status ?? null, size + 1, (page - 1) * size, id ?? null]);
    return { items: result.rows.slice(0, size).map(row => mapComplaint(row, true)), hasNext: result.rows.length > size };
  }

  async forSeller(userId: string, page: number, id?: string) {
    const size = 10;
    const result = await this.pool.query<Row>(`${projection}
      WHERE o.seller_id = $1::bigint
        AND ($4::uuid IS NULL OR r.uuid = $4::uuid)
        AND (r.seller_response_due_at IS NOT NULL OR r.seller_agrees IS NOT NULL)
      ORDER BY (r.status = 'WAITING_SELLER' AND r.seller_response_due_at > CURRENT_TIMESTAMP) DESC,
        r.updated_at DESC, r.request_id DESC
      LIMIT $2::int OFFSET $3::int`, [userId, size + 1, (page - 1) * size, id ?? null]);
    return { items: result.rows.slice(0, size).map(row => mapComplaint(row, true)), hasNext: result.rows.length > size };
  }

  async create(userId: string, orderKey: string, code: string, subject: string, description: string, images: RatingImage[]) {
    return this.transact(async client => {
      const { rows: [order] } = await client.query<{ order_id: string; status: string }>(`
        SELECT o.order_id::text, o.status FROM public.orders o
        WHERE o.buyer_id = $1::bigint AND (o.uuid::text = $2 OR o.order_id::text = $2)
        FOR UPDATE`, [userId, orderKey]);
      if (!order) return undefined;
      // Check receipt history after acquiring the same order lock used by confirmation.
      const { rows: [result] } = await client.query<{ confirmed: boolean; id: string | null; request_id: string | null }>(`
        WITH eligible_order AS (
          SELECT o.order_id, o.status, ${buyerConfirmedAtSql} IS NOT NULL AS confirmed
          FROM public.orders o WHERE o.order_id = $2::bigint
        ), created AS (
          INSERT INTO public.support_requests (order_id, requester_id, request_code, subject, description)
          SELECT o.order_id, $1::bigint, $3, $4, $5 FROM eligible_order o
          WHERE o.status IN ('DELIVERED', 'COMPLETED') AND NOT o.confirmed
          ON CONFLICT (order_id, requester_id) WHERE order_id IS NOT NULL DO NOTHING
          RETURNING uuid::text AS id, request_id
        ), recorded AS (
          INSERT INTO public.audit_logs (actor_user_id, action, entity_type, entity_id, new_values)
          SELECT $1::bigint, 'ORDER.COMPLAINT.CREATE', 'SUPPORT_REQUEST', id, '{"status":"OPEN"}' FROM created
        )
        SELECT o.confirmed, created.id, created.request_id::text FROM eligible_order o LEFT JOIN created ON true`,
        [userId, order.order_id, code, subject, description]);
      if (!result) return undefined;
      if (result.request_id) await saveComplaintEvidence(client, result.request_id, 'BUYER', images);
      return { status: order.status, confirmed: result.confirmed, id: result.id };
    });
  }

  async forward(userId: string, id: string) {
    const result = await this.pool.query<{ recipient: string }>(`
      WITH available AS (
        SELECT r.request_id, r.status, o.seller_id FROM public.support_requests r
        JOIN public.orders o ON o.order_id = r.order_id
        WHERE r.uuid = $2::uuid AND $1::bigint NOT IN (r.requester_id, o.seller_id)
          AND ((r.status = 'OPEN' AND r.assigned_to IS NULL) OR (r.status = 'IN_PROGRESS' AND r.assigned_to = $1::bigint))
        FOR UPDATE OF r
      ), forwarded AS (
        UPDATE public.support_requests r SET status = 'WAITING_SELLER', updated_at = CURRENT_TIMESTAMP,
          assigned_to = $1::bigint,
          seller_response_due_at = clock_timestamp() + INTERVAL '24 hours'
        FROM available a WHERE r.request_id = a.request_id
        RETURNING r.request_id, r.uuid, a.status AS old_status, a.seller_id AS recipient_id
      )${complaintNotificationCtes('forwarded')}, audit AS (
        INSERT INTO public.audit_logs (actor_user_id, action, entity_type, entity_id, old_values, new_values)
        SELECT $1::bigint, 'ORDER.COMPLAINT.FORWARD', 'SUPPORT_REQUEST', uuid::text,
          jsonb_build_object('status', old_status)::text, '{"status":"WAITING_SELLER"}' FROM forwarded
      )
      SELECT recipient_id::text AS recipient FROM forwarded`, [userId, id]);
    return result.rows[0]?.recipient;
  }

  async respond(userId: string, id: string, agrees: boolean, message: string, images: RatingImage[]) {
    const stage = agrees ? 'resolved' : 'responded';
    return this.transact(async client => {
      const { rows: [result] } = await client.query<{ recipient: string; request_id: string }>(`
      WITH ${stage} AS (
        UPDATE public.support_requests r SET
          status = CASE WHEN $3::boolean THEN 'RESOLVED' ELSE 'SELLER_RESPONDED' END,
          seller_agrees = $3::boolean, seller_at_fault = CASE WHEN $3::boolean THEN true END,
          allow_receipt_confirmation = CASE WHEN $3::boolean THEN false END,
          updated_at = CURRENT_TIMESTAMP
        FROM public.orders o
        WHERE r.uuid = $2::uuid AND r.order_id = o.order_id AND o.seller_id = $1::bigint
          AND r.status = 'WAITING_SELLER'
          AND r.seller_response_due_at > clock_timestamp()
        RETURNING r.request_id, r.uuid, r.status,
          CASE WHEN $3::boolean THEN r.requester_id ELSE r.assigned_to END AS recipient_id
      ), reply AS (
        INSERT INTO public.support_request_messages (request_id, sender_id, message, is_internal_note)
        SELECT request_id, $1::bigint, $4, false FROM ${stage} RETURNING request_id
      )${complaintNotificationCtes(stage)}, audit AS (
      INSERT INTO public.audit_logs (actor_user_id, action, entity_type, entity_id, old_values, new_values)
      SELECT $1::bigint, 'ORDER.COMPLAINT.RESPOND', 'SUPPORT_REQUEST', r.uuid::text,
        '{"status":"WAITING_SELLER"}', jsonb_build_object('status', r.status, 'sellerAgrees', $3::boolean)::text
      FROM ${stage} r JOIN reply ON reply.request_id = r.request_id
      )
      SELECT recipient_id::text AS recipient, request_id::text FROM ${stage}`, [userId, id, agrees, message]);
      if (!result) return undefined;
      if (agrees) await recordSellerViolation(client, {
        requestId: result.request_id, complaintId: id, sellerId: userId, actorId: userId, source: 'SELLER_ACCEPTED',
      });
      else await saveComplaintEvidence(client, result.request_id, 'SELLER', images);
      return result.recipient;
    });
  }

  async resolve(userId: string, id: string, resolution: string, sellerAtFault: boolean, allowReceiptConfirmation: boolean, timeoutReason?: string) {
    return this.transact(async client => {
      const { rows: [result] } = await client.query<{ recipient: string; request_id: string; seller_id: string; timed_out: boolean }>(`
      WITH assigned AS (
        SELECT r.request_id, r.status, o.seller_id FROM public.support_requests r JOIN public.orders o USING (order_id)
        WHERE r.uuid = $2::uuid AND r.assigned_to = $1::bigint
          AND (r.status = 'SELLER_RESPONDED'
            OR (r.status = 'WAITING_SELLER' AND r.seller_response_due_at <= clock_timestamp() AND $5::text IS NOT NULL)
            OR (r.status = 'RESOLVED' AND r.allow_receipt_confirmation IS NULL AND r.seller_at_fault IS NULL))
        FOR UPDATE OF r
      ), resolved AS (
        UPDATE public.support_requests r SET status = 'RESOLVED', updated_at = CURRENT_TIMESTAMP,
          allow_receipt_confirmation = $4::boolean, seller_at_fault = $6::boolean
        FROM assigned a WHERE r.request_id = a.request_id
        RETURNING r.request_id, r.uuid, a.status AS old_status, r.requester_id AS recipient_id, a.seller_id
      ), reply AS (
        INSERT INTO public.support_request_messages (request_id, sender_id, message, is_internal_note)
        SELECT request_id, $1::bigint,
          CASE WHEN old_status = 'WAITING_SELLER' THEN concat($3::text, chr(10), chr(10), 'Lý do xử lý khi quá hạn: ', $5::text)
            ELSE $3::text END,
          false FROM resolved RETURNING request_id
      )${complaintNotificationCtes('resolved')}, audit AS (
      INSERT INTO public.audit_logs (actor_user_id, action, entity_type, entity_id, old_values, new_values)
      SELECT $1::bigint, 'ORDER.COMPLAINT.RESOLVE', 'SUPPORT_REQUEST', r.uuid::text,
        jsonb_build_object('status', r.old_status)::text,
        jsonb_build_object('status', 'RESOLVED', 'allowReceiptConfirmation', $4::boolean,
          'sellerAtFault', $6::boolean, 'sellerResponseTimedOut', r.old_status = 'WAITING_SELLER')::text
      FROM resolved r JOIN reply ON reply.request_id = r.request_id
      )
      SELECT recipient_id::text AS recipient, request_id::text, seller_id::text, old_status = 'WAITING_SELLER' AS timed_out
      FROM resolved`, [userId, id, resolution, allowReceiptConfirmation, timeoutReason ?? null, sellerAtFault]);
      if (!result) return undefined;
      if (sellerAtFault) await recordSellerViolation(client, {
        requestId: result.request_id, complaintId: id, sellerId: result.seller_id, actorId: userId,
        source: result.timed_out ? 'SUPPORT_TIMEOUT' : 'SUPPORT_REVIEW',
      });
      return result.recipient;
    });
  }
}
