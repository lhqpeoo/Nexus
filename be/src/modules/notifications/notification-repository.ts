import type pg from 'pg';
import type { Notification, NotificationStore } from './notification-types.js';

type NotificationRow = {
  notificationId: string;
  title: string;
  content: string;
  notificationType: string;
  relatedEntityType: string | null;
  relatedEntityId: string | null;
  readAt: Date | string | null;
  createdAt: Date | string;
};

const columns = `notification_id::text AS "notificationId", title, content,
  notification_type AS "notificationType",
  related_entity_type AS "relatedEntityType",
  CASE WHEN related_entity_type = 'ORDER_COMPLAINT' THEN (
    SELECT r.uuid::text FROM public.support_requests r WHERE r.request_id = notifications.related_entity_id
  ) ELSE related_entity_id::text END AS "relatedEntityId",
  read_at AS "readAt", created_at AS "createdAt"`;

function toIso(value: Date | string): string {
  const date = value instanceof Date ? value : new Date(value);
  if (!Number.isFinite(date.getTime())) throw new Error('Invalid notification timestamp from database');
  return date.toISOString();
}

function mapRow(row: NotificationRow): Notification {
  return {
    notificationId: row.notificationId,
    title: row.title,
    content: row.content,
    notificationType: row.notificationType,
    relatedEntityType: row.relatedEntityType,
    relatedEntityId: row.relatedEntityId,
    readAt: row.readAt === null ? null : toIso(row.readAt),
    createdAt: toIso(row.createdAt),
  };
}

export class PgNotificationStore implements NotificationStore {
  constructor(private readonly pool: pg.Pool) {}

  async list(userId: string): Promise<Notification[]> {
    const result = await this.pool.query<NotificationRow>(
      `SELECT ${columns} FROM public.notifications
       WHERE user_id = $1::bigint
       ORDER BY created_at DESC, notification_id DESC`,
      [userId],
    );
    return result.rows.map(mapRow);
  }

  async markRead(userId: string, notificationId: string): Promise<Notification | null> {
    const result = await this.pool.query<NotificationRow>(
      `UPDATE public.notifications
       SET read_at = COALESCE(read_at, NOW())
       WHERE notification_id = $1::bigint AND user_id = $2::bigint
       RETURNING ${columns}`,
      [notificationId, userId],
    );
    return result.rows[0] ? mapRow(result.rows[0]) : null;
  }

  async markAllRead(userId: string): Promise<number> {
    const result = await this.pool.query(
      `UPDATE public.notifications SET read_at = NOW()
       WHERE user_id = $1::bigint AND read_at IS NULL`,
      [userId],
    );
    return result.rowCount ?? 0;
  }
}
