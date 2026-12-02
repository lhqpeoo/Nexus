import type { Pool, PoolClient } from 'pg';
import { AppError } from '../../shared/errors.js';

export interface AdminNotificationQuery {
  search: string;
  channel: string;
  status: string;
  page: number;
}

export type AdminAnnouncementInput = {
  requestId: string;
  title: string;
  content: string;
} & ({ audience: 'USER'; recipientId: string } | { audience: 'ALL' | 'SELLERS'; recipientId?: never });

const columns = `n.uuid::text AS id, n.title, n.channel, n.status, u.full_name AS "recipientName",
  n.created_at AT TIME ZONE 'UTC' AS "createdAt",
  n.sent_at AT TIME ZONE 'UTC' AS "sentAt",
  ((n.channel = 'IN_APP' OR n.channel = 'PUSH') AND u.deleted_at IS NULL AND u.status = 'ACTIVE') AS "canResend"`;

const from = 'FROM public.notifications n JOIN public.users u ON u.user_id = n.user_id';
const inboxReceipt = 'Stored in authenticated in-app inbox';

export class PgAdminNotificationStore {
  constructor(private readonly pool: Pool) {}

  async recipients(search: string) {
    const { rows } = await this.pool.query<{ id: string; name: string; username: string }>(
      `SELECT uuid::text AS id, full_name AS name, username
       FROM public.users
       WHERE deleted_at IS NULL AND status = 'ACTIVE'
         AND (strpos(lower(full_name), lower($1)) > 0 OR strpos(lower(username), lower($1)) > 0)
       ORDER BY full_name, username LIMIT 12`,
      [search],
    );
    return rows;
  }

  async list(query: AdminNotificationQuery) {
    const pageSize = 10;
    const params = [query.search, query.channel, query.status];
    const where = `WHERE ($1 = '' OR strpos(lower(n.title), lower($1)) > 0
        OR strpos(lower(u.full_name), lower($1)) > 0 OR n.uuid::text = lower($1))
      AND ($2 = '' OR n.channel = $2) AND ($3 = '' OR n.status = $3)`;
    return this.transaction(async db => {
      await db.query('SET TRANSACTION ISOLATION LEVEL REPEATABLE READ, READ ONLY');
      const count = await db.query<{ count: number }>(`SELECT count(*)::int AS count ${from} ${where}`, params);
      const totalItems = count.rows[0]!.count;
      const page = Math.min(query.page, Math.max(1, Math.ceil(totalItems / pageSize)));
      const { rows: items } = await db.query(`SELECT ${columns} ${from} ${where}
        ORDER BY n.created_at DESC, n.notification_id DESC LIMIT $4 OFFSET $5`,
      [...params, pageSize, (page - 1) * pageSize]);
      return { items, totalItems, page, pageSize };
    });
  }

  async detail(id: string) {
    const { rows } = await this.pool.query(`SELECT ${columns}, n.content, u.email AS "recipientEmail",
      COALESCE((SELECT json_agg(json_build_object(
        'number', a.attempt_number, 'status', a.status,
        'at', a.attempted_at AT TIME ZONE 'UTC'
      ) ORDER BY a.attempt_number DESC)
      FROM public.notification_delivery_attempts a WHERE a.notification_id = n.notification_id), '[]'::json) AS attempts
      ${from} WHERE n.uuid = $1::uuid`, [id]);
    if (!rows[0]) throw new AppError(404, 'NOTIFICATION_NOT_FOUND', 'Không tìm thấy thông báo.');
    return rows[0];
  }

  async broadcast(actorId: string, input: AdminAnnouncementInput): Promise<{ count: number }> {
    return this.transaction(async db => {
      // A repeated request with the same ID returns the first committed result.
      const eventId = `admin-notification:${actorId}:${input.requestId}`;
      await db.query('SELECT pg_advisory_xact_lock(hashtextextended($1, 0))', [eventId]);
      const prior = await db.query<{ payload: string }>(
        `SELECT payload FROM public.event_logs WHERE event_id = $1 AND event_type = 'AdminNotificationBroadcast'`, [eventId],
      );
      if (prior.rows[0]) return { count: Number(JSON.parse(prior.rows[0].payload).count) };

      const { rows } = await db.query<{ count: number }>(`WITH delivered AS (
        INSERT INTO public.notifications (user_id, event_id, notification_type, channel, title, content, status, sent_at)
        SELECT u.user_id, $1, 'AdminAnnouncement',
          CASE WHEN recipient.is_seller THEN 'PUSH' ELSE 'IN_APP' END, $3, $4, 'SENT', CURRENT_TIMESTAMP
        FROM public.users u
        CROSS JOIN LATERAL (SELECT EXISTS (
          SELECT 1 FROM public.user_roles ur JOIN public.roles r ON r.role_id = ur.role_id
          WHERE ur.user_id = u.user_id AND r.role_code = 'SELLER' AND r.deleted_at IS NULL
        ) AS is_seller) recipient
        WHERE u.deleted_at IS NULL AND u.status = 'ACTIVE'
          AND CASE $2::text
            WHEN 'ALL' THEN true
            WHEN 'SELLERS' THEN recipient.is_seller
            WHEN 'USER' THEN u.uuid = $6::uuid
            ELSE false
          END
        RETURNING notification_id
      ), attempts AS (
        INSERT INTO public.notification_delivery_attempts (notification_id, attempt_number, status, provider_response)
        SELECT notification_id, 1, 'SENT', $5 FROM delivered RETURNING notification_id
      ) SELECT count(*)::int AS count FROM attempts`,
      [eventId, input.audience, input.title, input.content, inboxReceipt, input.recipientId ?? null]);
      const count = rows[0]!.count;
      if (input.audience === 'USER' && count !== 1) {
        throw new AppError(409, 'NOTIFICATION_RECIPIENT_UNAVAILABLE', 'Tài khoản được chọn hiện không nhận được thông báo.');
      }
      await this.record(db, actorId, eventId, 'AdminNotificationBroadcast', 'NOTIFICATION_BATCH', null,
        'Admin đã phát thông báo trong ứng dụng', { audience: input.audience, recipientId: input.recipientId, count });
      return { count };
    });
  }

  async resend(actorId: string, id: string, requestId: string) {
    await this.transaction(async db => {
      const { rows } = await db.query<{ notification_id: string; channel: string; active: boolean }>(
        `SELECT n.notification_id::text, n.channel, (u.deleted_at IS NULL AND u.status = 'ACTIVE') AS active
        ${from} WHERE n.uuid = $1::uuid FOR UPDATE OF n`, [id],
      );
      const row = rows[0];
      if (!row) throw new AppError(404, 'NOTIFICATION_NOT_FOUND', 'Không tìm thấy thông báo.');
      const eventId = `admin-notification:${actorId}:${requestId}`;
      const prior = await db.query(`SELECT 1 FROM public.event_logs
        WHERE event_id = $1 AND event_type = 'AdminNotificationResent' AND aggregate_id = $2`, [eventId, id]);
      if (prior.rowCount) return;
      if (!row.active || !['IN_APP', 'PUSH'].includes(row.channel)) {
        throw new AppError(409, 'NOTIFICATION_RESEND_UNAVAILABLE', 'Chỉ gửi lại được thông báo trong ứng dụng cho tài khoản đang hoạt động.');
      }
      await db.query(`UPDATE public.notifications SET status = 'SENT', read_at = NULL, sent_at = CURRENT_TIMESTAMP,
        retry_count = COALESCE(retry_count, 0) + 1 WHERE notification_id = $1::bigint`, [row.notification_id]);
      await db.query(`INSERT INTO public.notification_delivery_attempts
        (notification_id, attempt_number, status, provider_response)
        SELECT $1::bigint, COALESCE(MAX(attempt_number), 0) + 1, 'SENT', $2
        FROM public.notification_delivery_attempts WHERE notification_id = $1::bigint`, [row.notification_id, inboxReceipt]);
      await this.record(db, actorId, eventId, 'AdminNotificationResent', 'NOTIFICATION', id,
        'Admin đã gửi lại thông báo trong ứng dụng', {});
    });
    return this.detail(id);
  }

  private async record(db: PoolClient, actorId: string, eventId: string, type: string, entity: string,
    id: string | null, message: string, payload: object) {
    const json = JSON.stringify(payload);
    await db.query(`INSERT INTO public.event_logs
      (event_id, event_type, aggregate_type, aggregate_id, operator_user_id, message, payload, occurred_at)
      VALUES ($1, $2, $3, $4, $5::bigint, $6, $7, CURRENT_TIMESTAMP)`,
    [eventId, type, entity, id ?? eventId, actorId, message, json]);
    await db.query(`INSERT INTO public.audit_logs (actor_user_id, action, entity_type, entity_id, new_values)
      VALUES ($1::bigint, $2, $3, $4, $5)`,
    [actorId, type === 'AdminNotificationBroadcast' ? 'NOTIFICATION.BROADCAST' : 'NOTIFICATION.RESEND', entity, id ?? eventId, json]);
  }

  private async transaction<T>(work: (db: PoolClient) => Promise<T>): Promise<T> {
    const db = await this.pool.connect();
    try {
      await db.query('BEGIN');
      await db.query("SET LOCAL TIME ZONE 'UTC'");
      const result = await work(db);
      await db.query('COMMIT');
      return result;
    } catch (error) {
      await db.query('ROLLBACK');
      throw error;
    } finally {
      db.release();
    }
  }
}
