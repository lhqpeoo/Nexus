import { and, desc, eq, inArray, isNotNull, isNull, like, or, sql } from 'drizzle-orm';
import type { Pool, PoolClient } from 'pg';
import { createOrm, type OrmDatabase } from '../../db/orm.js';
import {
  notificationPreferences,
  notifications,
  systemConfigs,
} from '../../db/schema.js';
import { eventGroup, sellerNotificationEvents } from './seller-notification-events.js';
import type {
  InventoryAdjustmentEventContext,
  NotificationChannel,
  NotificationGroup,
  NotificationPage,
  NotificationPreference,
  NotificationQuery,
  SellerNotification,
  SellerNotificationStore,
} from './seller-notification-types.js';

type Db = Pool | PoolClient;

export class DrizzleSellerNotificationStore implements SellerNotificationStore {
  private readonly orm: OrmDatabase;

  constructor(private readonly db: Db) {
    this.orm = createOrm(db);
  }

  private selectColumns() {
    return {
      notificationId: sql<string>`${notifications.uuid}::text`,
      notificationType: notifications.notificationType,
      channel: sql<NotificationChannel>`${notifications.channel}`,
      title: notifications.title,
      content: notifications.content,
      status: sql<SellerNotification['status']>`${notifications.status}`,
      mandatory: sql<boolean>`${notifications.mandatory}`,
      createdAt: sql<string>`to_char(${notifications.createdAt} AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')`,
      sentAt: sql<string | null>`to_char(${notifications.sentAt} AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')`,
      readAt: sql<string | null>`to_char(${notifications.readAt} AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')`,
      retryCount: sql<number>`${notifications.retryCount}`,
      relatedUrl: sql<string | null>`CASE
        WHEN ${notifications.relatedEntityType} = 'PRODUCT' THEN (
          SELECT '#/seller/products/' || p.uuid::text
          FROM products p
          WHERE p.product_id = ${notifications.relatedEntityId}
            AND p.seller_id = ${notifications.userId}
            AND p.deleted_at IS NULL
        )
        WHEN ${notifications.relatedEntityType} = 'AUCTION' THEN (
          SELECT '#/seller/auctions/' || a.uuid::text
          FROM auctions a
          WHERE a.auction_id = ${notifications.relatedEntityId}
            AND a.seller_id = ${notifications.userId}
        )
        WHEN ${notifications.notificationType} = 'OrderComplaintForwarded' AND ${notifications.relatedEntityType} = 'ORDER_COMPLAINT' THEN (
          SELECT '/seller/complaints?id=' || r.uuid::text FROM public.support_requests r
          JOIN public.orders o ON o.order_id = r.order_id
          WHERE r.request_id = ${notifications.relatedEntityId} AND o.seller_id = ${notifications.userId}
        )
        ELSE NULL
      END`,
    };
  }

  async summary(sellerId: string) {
    const eventKeys = Object.keys(sellerNotificationEvents);
    const rows = await this.orm
      .select({
        unreadCount: sql<number>`count(*) FILTER (WHERE ${notifications.readAt} IS NULL)::int`,
        totalItems: sql<number>`count(*)::int`,
        version: sql<string>`md5(COALESCE(string_agg(${notifications.uuid}::text || ':' || ${notifications.status} || ':' || COALESCE(${notifications.readAt}::text, '') || ':' || ${notifications.createdAt}::text || ':' || ${notifications.retryCount}::text, ',' ORDER BY ${notifications.notificationId}), ''))`,
      })
      .from(notifications)
      .where(
        and(eq(notifications.userId, sellerId), inArray(notifications.notificationType, eventKeys)),
      );
    return rows[0]!;
  }

  async list(sellerId: string, query: NotificationQuery): Promise<NotificationPage> {
    const events = Object.keys(sellerNotificationEvents).filter(
      (type) => query.group === 'ALL' || eventGroup(type) === query.group,
    );
    if (events.length === 0) {
      return {
        ...(await this.summary(sellerId)),
        items: [],
        page: 1,
        pageSize: query.pageSize,
        totalPages: 1,
        filteredItems: 0,
      };
    }

    const searchPattern = `%${query.q.replace(/[\\%_]/g, '\\$&')}%`;
    const conditions = [
      eq(notifications.userId, sellerId),
      inArray(notifications.notificationType, events),
      sql`(${notifications.title} ILIKE ${searchPattern} OR ${notifications.content} ILIKE ${searchPattern})`,
    ];
    if (query.read === 'READ') {
      conditions.push(isNotNull(notifications.readAt));
    } else if (query.read === 'UNREAD') {
      conditions.push(isNull(notifications.readAt));
    }
    const whereExpr = and(...conditions);

    const countRows = await this.orm
      .select({ count: sql<number>`count(*)::int` })
      .from(notifications)
      .where(whereExpr);

    const filteredItems = countRows[0]!.count;
    const totalPages = Math.max(1, Math.ceil(filteredItems / query.pageSize));
    const page = Math.min(query.page, totalPages);

    const rows = await this.orm
      .select(this.selectColumns())
      .from(notifications)
      .where(whereExpr)
      .orderBy(desc(notifications.createdAt), desc(notifications.notificationId))
      .limit(query.pageSize)
      .offset((page - 1) * query.pageSize);

    return {
      ...(await this.summary(sellerId)),
      items: rows.map((n) => ({ ...n, group: eventGroup(n.notificationType) })),
      page,
      pageSize: query.pageSize,
      totalPages,
      filteredItems,
    };
  }

  async detail(sellerId: string, id: string) {
    const rows = await this.orm
      .select(this.selectColumns())
      .from(notifications)
      .where(
        and(
          eq(notifications.userId, sellerId),
          eq(notifications.uuid, id),
          inArray(notifications.notificationType, Object.keys(sellerNotificationEvents)),
        ),
      );
    return rows[0] ? { ...rows[0], group: eventGroup(rows[0].notificationType) } : null;
  }

  async markRead(sellerId: string, id?: string) {
    const conditions = [
      eq(notifications.userId, sellerId),
      inArray(notifications.notificationType, Object.keys(sellerNotificationEvents)),
    ];
    if (id) {
      conditions.push(eq(notifications.uuid, id));
    }
    const updated = await this.orm
      .update(notifications)
      .set({
        readAt: sql`COALESCE(${notifications.readAt}, CURRENT_TIMESTAMP AT TIME ZONE 'UTC')`,
      })
      .where(and(...conditions))
      .returning({ id: notifications.notificationId });
    return updated.length > 0;
  }

  async adjustmentContext(
    sellerId: string,
    id: string,
  ): Promise<InventoryAdjustmentEventContext | null> {
    const res = await this.orm.execute<
      InventoryAdjustmentEventContext & Record<string, unknown>
    >(sql`
      SELECT e.payload, e.message
      FROM notifications n
      JOIN product_skus s ON s.sku_id = n.related_entity_id
      JOIN event_logs e ON e.event_id = n.event_id::text
        AND e.event_type = 'InventoryAdjusted'
        AND e.aggregate_type = 'SKU'
        AND e.aggregate_id IN (s.uuid::text, s.sku_id::text)
        AND e.operator_user_id = n.user_id
        AND e.deleted_at IS NULL
      WHERE n.user_id = ${sellerId}::bigint
        AND n.uuid = ${id}::uuid
        AND n.notification_type = 'InventoryAdjusted'
        AND n.related_entity_type = 'SKU'
      ORDER BY e.created_at, e.event_log_id
      LIMIT 1
    `);
    return res.rows[0] ?? null;
  }

  async preferences(sellerId: string): Promise<NotificationPreference[]> {
    const rows = await this.orm
      .select({
        type: notificationPreferences.notificationType,
        channel: sql<NotificationChannel>`${notificationPreferences.channel}`,
        enabled: notificationPreferences.enabled,
      })
      .from(notificationPreferences)
      .where(
        and(
          eq(notificationPreferences.userId, sellerId),
          like(notificationPreferences.notificationType, 'SELLER_%'),
          inArray(notificationPreferences.channel, ['PUSH', 'EMAIL']),
        ),
      );
    return rows.map((p) => ({
      group: p.type.slice(7) as NotificationGroup,
      channel: p.channel,
      enabled: p.enabled,
    }));
  }

  async savePreferences(sellerId: string, preferences: NotificationPreference[]) {
    await this.orm.execute(sql`
      INSERT INTO notification_preferences(user_id, notification_type, channel, enabled)
      SELECT ${sellerId}::bigint, 'SELLER_' || x.group, x.channel, x.enabled
      FROM jsonb_to_recordset(${JSON.stringify(preferences)}::jsonb) AS x("group" text, channel text, enabled boolean)
      ON CONFLICT(user_id, notification_type, channel)
      DO UPDATE SET enabled = EXCLUDED.enabled, updated_at = CURRENT_TIMESTAMP AT TIME ZONE 'UTC'
    `);
  }

  async policy() {
    const rows = await this.orm
      .select({ key: systemConfigs.configKey, value: systemConfigs.configValue })
      .from(systemConfigs)
      .where(
        inArray(systemConfigs.configKey, [
          'EMAIL_NOTIFICATION_ENABLED',
          'PUSH_NOTIFICATION_ENABLED',
          'NOTIFICATION_RETRY_LIMIT',
        ]),
      );
    const config = new Map(rows.map((r) => [r.key, r.value]));
    const retry = Number(config.get('NOTIFICATION_RETRY_LIMIT') ?? 3);
    return {
      emailEnabled: config.get('EMAIL_NOTIFICATION_ENABLED') !== 'false',
      pushEnabled: config.get('PUSH_NOTIFICATION_ENABLED') !== 'false',
      retryLimit: Number.isInteger(retry) && retry >= 0 && retry <= 10 ? retry : 3,
    };
  }
}
