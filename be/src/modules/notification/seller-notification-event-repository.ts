import type { Pool, PoolClient } from 'pg';
import { sellerNotificationEvents } from './seller-notification-events.js';
export interface NotificationEvent { eventId: string; eventType: string; aggregateType: string | null; aggregateId: string | null; payload: string; createdAt: Date }
export interface NotificationRecipient { sellerId: string; entityId: string; label: string }
const consumer = 'seller-notifications-v1';

export class SellerNotificationEventRepository {
  constructor(private pool: Pool) {}
  async transaction<T>(work: (db: PoolClient) => Promise<T>): Promise<T> {
    const db = await this.pool.connect();
    try {
      await db.query('BEGIN');
      await db.query("SET LOCAL TIME ZONE 'UTC'");
      await db.query("SET LOCAL statement_timeout='10000ms'");
      const result = await work(db);
      await db.query('COMMIT');
      return result;
    } catch (e) { await db.query('ROLLBACK'); throw e; } finally { db.release(); }
  }
  async lock(db: PoolClient) { return (await db.query<{ locked: boolean }>(`SELECT pg_try_advisory_xact_lock(hashtext($1)) AS locked`, [consumer])).rows[0]!.locked; }
  async pending(db: PoolClient): Promise<NotificationEvent[]> {
    const { rows } = await db.query<NotificationEvent>(`WITH published AS (
      SELECT event_id::text,event_type,aggregate_type,aggregate_id,payload,created_at FROM integration_outbox WHERE event_type=ANY($1::text[])
      UNION ALL
      SELECT event_id,event_type,aggregate_type,aggregate_id,COALESCE(payload,'{}'),created_at FROM event_logs
        WHERE deleted_at IS NULL AND event_type=ANY($1::text[])
    ), order_changes AS (
      SELECT md5('seller-order-history:'||h.history_id::text)::uuid::text AS event_id,
      CASE WHEN h.old_status IS NULL THEN 'OrderCreated' WHEN h.new_status='PAID' THEN 'OrderPaid'
        WHEN h.new_status='PAYMENT_FAILED' THEN 'OrderPaymentFailed' WHEN h.new_status='CANCELLED' THEN 'OrderCancelled'
        WHEN h.new_status='COMPLETED' THEN 'OrderCompleted' END AS event_type,
      'ORDER'::varchar AS aggregate_type,o.uuid::text AS aggregate_id,json_build_object('orderId',o.uuid::text)::text AS payload,h.created_at
      FROM order_status_history h JOIN orders o ON o.order_id=h.order_id
      WHERE h.old_status IS NULL OR h.new_status IN ('PAID','PAYMENT_FAILED','CANCELLED','COMPLETED')
    ), source AS (
      SELECT event_id,event_type,aggregate_type,aggregate_id,payload,created_at FROM published
      UNION ALL
      SELECT c.event_id,c.event_type,c.aggregate_type,c.aggregate_id,c.payload,c.created_at FROM order_changes c
      WHERE NOT EXISTS(SELECT 1 FROM published p WHERE p.event_type=c.event_type AND p.aggregate_type='ORDER'
        AND p.aggregate_id IN(c.aggregate_id,(SELECT order_id::text FROM orders WHERE uuid::text=c.aggregate_id)))
    ), events AS (SELECT DISTINCT ON(event_id) event_id,event_type,aggregate_type,aggregate_id,payload,created_at FROM source ORDER BY event_id,created_at)
    SELECT event_id AS "eventId",event_type AS "eventType",aggregate_type AS "aggregateType",aggregate_id AS "aggregateId",payload,created_at AT TIME ZONE 'UTC' AS "createdAt"
    FROM events e WHERE e.event_id ~* '^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$'
    AND NOT EXISTS(SELECT 1 FROM integration_inbox i WHERE i.event_id::text=e.event_id AND i.consumer=$2)
    ORDER BY created_at,event_id LIMIT 30`, [Object.keys(sellerNotificationEvents), consumer]);
    return rows;
  }
  async recipient(db: PoolClient, event: NotificationEvent): Promise<NotificationRecipient | null> {
    const rule = sellerNotificationEvents[event.eventType];
    if (!rule) return null;
    let payload: Record<string, unknown> = {};
    try { const parsed: unknown = JSON.parse(event.payload); if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) payload = parsed as Record<string, unknown>; } catch { return null; }
    const field = { ORDER: 'orderId', AUCTION: 'auctionId', PRODUCT: 'productId', SHIPMENT: 'shipmentId', SKU: 'skuId', USER: 'userId', RATING: 'ratingId' }[rule.entity];
    const raw = payload[field] ?? (rule.entity === 'USER' ? payload.rateeId : undefined) ?? event.aggregateId;
    if (typeof raw !== 'string' && typeof raw !== 'number') return null;
    const id = String(raw);
    if (!/^(?:\d{1,19}|[a-f\d]{8}-[a-f\d]{4}-[a-f\d]{4}-[a-f\d]{4}-[a-f\d]{12})$/i.test(id)) return null;
    // All destinations are resolved from owned business records, never from payload.sellerId.
    const selectors: Record<typeof rule.entity, string> = {
      PRODUCT: `SELECT seller_id::text AS "sellerId",product_id::text AS "entityId",product_name AS label FROM products WHERE product_id::text=$1 OR uuid::text=$1`,
      AUCTION: `SELECT seller_id::text AS "sellerId",auction_id::text AS "entityId",auction_code AS label FROM auctions WHERE auction_id::text=$1 OR uuid::text=$1`,
      ORDER: `SELECT seller_id::text AS "sellerId",order_id::text AS "entityId",order_code AS label FROM orders WHERE order_id::text=$1 OR uuid::text=$1`,
      SHIPMENT: `SELECT o.seller_id::text AS "sellerId",s.shipment_id::text AS "entityId",s.shipment_code AS label FROM shipments s JOIN orders o ON o.order_id=s.order_id WHERE s.shipment_id::text=$1 OR s.uuid::text=$1`,
      SKU: `SELECT p.seller_id::text AS "sellerId",s.sku_id::text AS "entityId",s.sku_code AS label FROM product_skus s JOIN products p ON p.product_id=s.product_id WHERE s.sku_id::text=$1 OR s.uuid::text=$1`,
      USER: `SELECT user_id::text AS "sellerId",user_id::text AS "entityId",'Tài khoản của bạn' AS label FROM users WHERE user_id::text=$1 OR uuid::text=$1`,
      RATING: `SELECT ratee_id::text AS "sellerId",rating_id::text AS "entityId",'Đánh giá giao dịch' AS label FROM ratings WHERE rating_id::text=$1 OR uuid::text=$1`,
    };
    const { rows } = await db.query<NotificationRecipient>(selectors[rule.entity], [id]);
    const recipient = rows[0];
    if (!recipient) return null;
    const allowed = await db.query(`SELECT u.user_id FROM users u JOIN user_roles ur ON ur.user_id=u.user_id JOIN roles r ON r.role_id=ur.role_id
      WHERE u.user_id=$1::bigint AND u.deleted_at IS NULL AND u.status='ACTIVE' AND r.deleted_at IS NULL AND r.role_code='SELLER' LIMIT 1`, [recipient.sellerId]);
    return allowed.rowCount ? recipient : null;
  }
  async insert(db: PoolClient, event: NotificationEvent, recipient: NotificationRecipient, channel: 'PUSH' | 'EMAIL', status: 'SENT' | 'PENDING') {
    const rule = sellerNotificationEvents[event.eventType]!;
    const { rows } = await db.query<{ id: string; uuid: string }>(`INSERT INTO notifications(user_id,event_id,notification_type,channel,title,content,status,mandatory,
      related_entity_type,related_entity_id,created_at,sent_at)
      VALUES($1::bigint,$2,$3,$4,$5,$6,$7::varchar,$8,$9,$10::bigint,$11::timestamptz AT TIME ZONE 'UTC',CASE WHEN $7::varchar='SENT' THEN CURRENT_TIMESTAMP AT TIME ZONE 'UTC' END)
      RETURNING notification_id::text AS id,uuid::text`, [recipient.sellerId, event.eventId, event.eventType, channel, rule.title,
      `${rule.title}. ${recipient.label.slice(0, 255)}.`, status, rule.group === 'ORDER', rule.entity, recipient.entityId, event.createdAt.toISOString()]);
    if (status === 'SENT') await db.query(`INSERT INTO notification_delivery_attempts(notification_id,attempt_number,status,provider_response)
      VALUES($1::bigint,1,'SENT','Stored in authenticated in-app inbox')`, [rows[0]!.id]);
    await db.query(`INSERT INTO event_logs(event_id,event_type,aggregate_type,aggregate_id,message,payload,occurred_at)
      SELECT gen_random_uuid()::text,x.type,'NOTIFICATION',$1::text,'Seller notification lifecycle',
      json_build_object('notificationId',$1::text,'channel',$2::text)::text,CURRENT_TIMESTAMP AT TIME ZONE 'UTC'
      FROM unnest($3::text[]) AS x(type)`, [rows[0]!.uuid, channel, status === 'SENT' ? ['NotificationCreated', 'NotificationSent'] : ['NotificationCreated']]);
  }
  async complete(db: PoolClient, event: NotificationEvent) {
    await db.query(`INSERT INTO integration_inbox(event_id,event_type,consumer,processing_status,processed_at)
      VALUES($1::uuid,$2,$3,'PROCESSED',CURRENT_TIMESTAMP AT TIME ZONE 'UTC')`, [event.eventId, event.eventType, consumer]);
  }
}
