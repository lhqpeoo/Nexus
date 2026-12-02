import type { Pool, PoolClient } from 'pg';
import { eventGroup, sellerNotificationEvents } from './seller-notification-events.js';
import type { InventoryAdjustmentEventContext, NotificationChannel, NotificationGroup, NotificationPage, NotificationPreference, NotificationQuery, SellerNotification, SellerNotificationStore } from './seller-notification-types.js';

type Db = Pool | PoolClient;
const columns = `n.uuid::text AS "notificationId",n.notification_type AS "notificationType",n.channel,n.title,n.content,n.status,
  n.mandatory,to_char(n.created_at AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') AS "createdAt",
  to_char(n.sent_at AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') AS "sentAt",
  to_char(n.read_at AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') AS "readAt",n.retry_count AS "retryCount",
  CASE WHEN n.related_entity_type='PRODUCT' THEN
    (SELECT '#/seller/products/'||p.uuid::text FROM products p WHERE p.product_id=n.related_entity_id AND p.seller_id=n.user_id AND p.deleted_at IS NULL)
  WHEN n.related_entity_type='AUCTION' THEN
    (SELECT '#/seller/auctions/'||a.uuid::text FROM auctions a WHERE a.auction_id=n.related_entity_id AND a.seller_id=n.user_id)
  WHEN n.notification_type='OrderComplaintForwarded' AND n.related_entity_type='ORDER_COMPLAINT' THEN
    (SELECT '/seller/complaints?id='||r.uuid::text FROM public.support_requests r
     JOIN public.orders o ON o.order_id=r.order_id WHERE r.request_id=n.related_entity_id AND o.seller_id=n.user_id)
  ELSE NULL END AS "relatedUrl"`;

export class PgSellerNotificationStore implements SellerNotificationStore {
  constructor(private db: Db) {}
  async summary(sellerId: string) {
    const { rows } = await this.db.query<{ unreadCount: number; totalItems: number; version: string }>(`SELECT
      count(*) FILTER (WHERE read_at IS NULL)::int AS "unreadCount",count(*)::int AS "totalItems",
      md5(COALESCE(string_agg(uuid::text||':'||status||':'||COALESCE(read_at::text,'')||':'||created_at::text||':'||retry_count::text,',' ORDER BY notification_id),'')) AS version
      FROM notifications WHERE user_id=$1::bigint AND notification_type=ANY($2::text[])`, [sellerId, Object.keys(sellerNotificationEvents)]);
    return rows[0]!;
  }
  async list(sellerId: string, query: NotificationQuery): Promise<NotificationPage> {
    const events = Object.keys(sellerNotificationEvents).filter(type => query.group === 'ALL' || eventGroup(type) === query.group);
    const values = [sellerId, events, `%${query.q.replace(/[\\%_]/g, '\\$&')}%`, query.read];
    const where = `n.user_id=$1::bigint AND n.notification_type=ANY($2::text[]) AND (n.title ILIKE $3 OR n.content ILIKE $3)
      AND ($4='ALL' OR ($4='READ' AND n.read_at IS NOT NULL) OR ($4='UNREAD' AND n.read_at IS NULL))`;
    const count = await this.db.query<{ count: number }>(`SELECT count(*)::int AS count FROM notifications n WHERE ${where}`, values);
    const filteredItems = count.rows[0]!.count;
    const totalPages = Math.max(1, Math.ceil(filteredItems / query.pageSize));
    const page = Math.min(query.page, totalPages);
    const { rows } = await this.db.query<Omit<SellerNotification, 'group'>>(`SELECT ${columns} FROM notifications n WHERE ${where}
      ORDER BY n.created_at DESC,n.notification_id DESC LIMIT $5 OFFSET $6`, [...values, query.pageSize, (page - 1) * query.pageSize]);
    return { ...await this.summary(sellerId), items: rows.map(n => ({ ...n, group: eventGroup(n.notificationType) })),
      page, pageSize: query.pageSize, totalPages, filteredItems };
  }
  async detail(sellerId: string, id: string) {
    const { rows } = await this.db.query<Omit<SellerNotification, 'group'>>(`SELECT ${columns} FROM notifications n
      WHERE n.user_id=$1::bigint AND n.uuid=$2::uuid AND n.notification_type=ANY($3::text[])`, [sellerId, id, Object.keys(sellerNotificationEvents)]);
    return rows[0] ? { ...rows[0], group: eventGroup(rows[0].notificationType) } : null;
  }
  async markRead(sellerId: string, id?: string) {
    const { rowCount } = await this.db.query(`UPDATE notifications SET read_at=COALESCE(read_at,CURRENT_TIMESTAMP AT TIME ZONE 'UTC')
      WHERE user_id=$1::bigint AND ($2::uuid IS NULL OR uuid=$2::uuid) AND notification_type=ANY($3::text[])`, [sellerId, id ?? null, Object.keys(sellerNotificationEvents)]);
    return (rowCount ?? 0) > 0;
  }
  async adjustmentContext(sellerId: string, id: string): Promise<InventoryAdjustmentEventContext | null> {
    const { rows } = await this.db.query<InventoryAdjustmentEventContext>(`SELECT e.payload,e.message
      FROM notifications n JOIN product_skus s ON s.sku_id=n.related_entity_id
      JOIN event_logs e ON e.event_id=n.event_id::text AND e.event_type='InventoryAdjusted' AND e.aggregate_type='SKU'
        AND e.aggregate_id IN(s.uuid::text,s.sku_id::text) AND e.operator_user_id=n.user_id AND e.deleted_at IS NULL
      WHERE n.user_id=$1::bigint AND n.uuid=$2::uuid AND n.notification_type='InventoryAdjusted' AND n.related_entity_type='SKU'
      ORDER BY e.created_at,e.event_log_id LIMIT 1`, [sellerId,id]);
    return rows[0] ?? null;
  }
  async preferences(sellerId: string): Promise<NotificationPreference[]> {
    const { rows } = await this.db.query<{ type: string; channel: NotificationChannel; enabled: boolean }>(`SELECT notification_type AS type,channel,enabled
      FROM notification_preferences WHERE user_id=$1::bigint AND notification_type LIKE 'SELLER_%' AND channel IN ('PUSH','EMAIL')`, [sellerId]);
    return rows.map(p => ({ group: p.type.slice(7) as NotificationGroup, channel: p.channel, enabled: p.enabled }));
  }
  async savePreferences(sellerId: string, preferences: NotificationPreference[]) {
    await this.db.query(`INSERT INTO notification_preferences(user_id,notification_type,channel,enabled)
      SELECT $1::bigint,'SELLER_'||x.group,x.channel,x.enabled FROM jsonb_to_recordset($2::jsonb) AS x("group" text,channel text,enabled boolean)
      ON CONFLICT(user_id,notification_type,channel) DO UPDATE SET enabled=EXCLUDED.enabled,updated_at=CURRENT_TIMESTAMP AT TIME ZONE 'UTC'`, [sellerId, JSON.stringify(preferences)]);
  }
  async policy() {
    const { rows } = await this.db.query<{ key: string; value: string }>(`SELECT config_key AS key,config_value AS value FROM system_configs
      WHERE config_key=ANY($1::text[])`, [['EMAIL_NOTIFICATION_ENABLED', 'PUSH_NOTIFICATION_ENABLED', 'NOTIFICATION_RETRY_LIMIT']]);
    const config = new Map(rows.map(r => [r.key, r.value]));
    const retry = Number(config.get('NOTIFICATION_RETRY_LIMIT') ?? 3);
    return { emailEnabled: config.get('EMAIL_NOTIFICATION_ENABLED') !== 'false', pushEnabled: config.get('PUSH_NOTIFICATION_ENABLED') !== 'false',
      retryLimit: Number.isInteger(retry) && retry >= 0 && retry <= 10 ? retry : 3 };
  }
}
