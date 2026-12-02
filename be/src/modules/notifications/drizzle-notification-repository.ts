import { and, desc, eq, isNull, sql } from 'drizzle-orm';
import type pg from 'pg';
import { createOrm, type OrmDatabase } from '../../db/orm.js';
import { notifications } from '../../db/schema.js';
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

import { utcTimestamp } from '../../shared/utc-timestamp.js';

const relatedEntityId = sql<string | null>`CASE WHEN ${notifications.relatedEntityType} = 'ORDER_COMPLAINT' THEN (
  SELECT r.uuid::text FROM public.support_requests r WHERE r.request_id = notifications.related_entity_id
) ELSE ${notifications.relatedEntityId}::text END`;

function toIso(value: Date | string): string {
  return utcTimestamp(value);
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

export class DrizzleNotificationStore implements NotificationStore {
  private readonly orm: OrmDatabase;

  constructor(private readonly pool: pg.Pool) {
    this.orm = createOrm(pool);
  }

  async list(userId: string): Promise<Notification[]> {
    const rows = await this.orm
      .select({
        notificationId: sql<string>`${notifications.notificationId}::text`,
        title: notifications.title,
        content: notifications.content,
        notificationType: notifications.notificationType,
        relatedEntityType: notifications.relatedEntityType,
        relatedEntityId,
        readAt: notifications.readAt,
        createdAt: notifications.createdAt,
      })
      .from(notifications)
      .where(eq(notifications.userId, userId))
      .orderBy(desc(notifications.createdAt), desc(notifications.notificationId));
    return rows.map(mapRow);
  }

  async markRead(userId: string, notificationId: string): Promise<Notification | null> {
    const rows = await this.orm
      .update(notifications)
      .set({
        readAt: sql`COALESCE(${notifications.readAt}, NOW())`,
      })
      .where(
        and(eq(notifications.notificationId, notificationId), eq(notifications.userId, userId)),
      )
      .returning({
        notificationId: sql<string>`${notifications.notificationId}::text`,
        title: notifications.title,
        content: notifications.content,
        notificationType: notifications.notificationType,
        relatedEntityType: notifications.relatedEntityType,
        relatedEntityId,
        readAt: notifications.readAt,
        createdAt: notifications.createdAt,
      });
    return rows[0] ? mapRow(rows[0]) : null;
  }

  async markAllRead(userId: string): Promise<number> {
    const rows = await this.orm
      .update(notifications)
      .set({ readAt: sql`NOW()` })
      .where(and(eq(notifications.userId, userId), isNull(notifications.readAt)))
      .returning({ id: notifications.notificationId });
    return rows.length;
  }
}
