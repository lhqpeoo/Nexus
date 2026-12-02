import type { Pool, PoolClient } from 'pg';
import { randomUUID } from 'node:crypto';
import { utcTimestamp } from '../../shared/utc-timestamp.js';
import type { ReceiptRow, ReceiptSnapshot } from './order-receipt-types.js';
const columns = `i.invoice_id::text AS id,i.uuid::text AS "receiptId",i.invoice_number AS number,
  to_jsonb(i)->>'issued_at' AS "issuedAt",i.document_hash AS hash,o.uuid::text AS "orderId",
  o.buyer_id::text AS "buyerId",o.seller_id::text AS "sellerId"`;
export class OrderReceiptRepository {
    constructor(private readonly pool: Pool) { }
    async transaction<T>(work: (db: PoolClient) => Promise<T>) {
        const db = await this.pool.connect();
        try {
            await db.query('BEGIN');
            await db.query("SET LOCAL TIME ZONE 'UTC'");
            const result = await work(db);
            await db.query('COMMIT');
            return result;
        }
        catch (error) {
            await db.query('ROLLBACK').catch(() => undefined);
            throw error;
        }
        finally {
            db.release();
        }
    }
    async find(id: string, db: Pool | PoolClient = this.pool, byOrder = false) {
        const { rows } = await db.query<ReceiptRow>(`SELECT ${columns} FROM invoices i JOIN orders o ON o.order_id=i.order_id
      WHERE ${byOrder ? 'o.uuid' : 'i.uuid'}=$1::uuid ORDER BY i.invoice_id LIMIT 1`, [id]);
        return rows[0] ? { ...rows[0], issuedAt: utcTimestamp(rows[0].issuedAt) } : null;
    }
    async candidates(db: PoolClient) {
        return (await db.query<{
            id: string;
            uuid: string;
            buyerId: string;
            sellerId: string;
        }>(`SELECT o.order_id::text AS id,o.uuid::text AS uuid,
      o.buyer_id::text AS "buyerId",o.seller_id::text AS "sellerId" FROM orders o WHERE (o.status='COMPLETED' OR o.completed_at IS NOT NULL)
      AND NOT EXISTS(SELECT 1 FROM invoices i WHERE i.order_id=o.order_id)
      ORDER BY o.order_id LIMIT 10 FOR UPDATE OF o SKIP LOCKED`)).rows;
    }
    async snapshot(orderId: string, db: Pool | PoolClient = this.pool): Promise<ReceiptSnapshot> {
        const { rows } = await db.query<ReceiptSnapshot & {
            snapshot: unknown;
        }>(`SELECT o.uuid::text AS "orderId",o.order_code AS "orderCode",
      to_jsonb(o)->>'created_at' AS "orderedAt",seller.uuid::text AS "sellerId",o.shipping_recipient AS recipient,
      o.shipping_address_snapshot AS snapshot,o.subtotal::text,o.discount_amount::text AS discount,o.tax_amount::text AS tax,
      o.shipping_fee::text AS shipping,o.total_amount::text AS total,
      COALESCE((SELECT jsonb_agg(jsonb_build_object('itemId',it.uuid::text,'name',it.product_name_snapshot,'sku',it.sku_code_snapshot,
        'quantity',it.quantity,'price',it.unit_price::text,'total',it.line_subtotal::text) ORDER BY it.order_item_id)
        FROM order_items it WHERE it.order_id=o.order_id),'[]'::jsonb) AS items
      FROM orders o JOIN users seller ON seller.user_id=o.seller_id WHERE o.uuid=$1::uuid`, [orderId]);
        const { snapshot, ...row } = rows[0]!;
        let parsed: unknown = snapshot;
        if (typeof parsed === 'string') {
            try {
                parsed = JSON.parse(parsed);
            }
            catch {
                parsed = null;
            }
        }
        const address = parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed as Record<string, unknown> : {};
        return { ...row, orderedAt: utcTimestamp(row.orderedAt), address: ['addressLine', 'ward', 'district', 'province', 'postalCode', 'country']
                .map(field => address[field]).filter(value => typeof value === 'string' && value).join(', ') };
    }
    async insert(db: PoolClient, order: {
        id: string;
        uuid: string;
    }) {
        const { rows } = await db.query<{
            id: string;
            receiptId: string;
        }>(`INSERT INTO invoices(order_id,invoice_number)
      VALUES($1::bigint,$2) RETURNING invoice_id::text AS id,uuid::text AS "receiptId"`, [order.id, `RC-${randomUUID().replaceAll('-', '').slice(0, 22).toUpperCase()}`]);
        return (await this.find(rows[0]!.receiptId, db))!;
    }
    async publish(db: PoolClient, receipt: ReceiptRow, hash: string) {
        const link = `/receipts/${receipt.receiptId}`;
        await db.query('UPDATE invoices SET document_hash=$2,document_url=$3,sent_at=CURRENT_TIMESTAMP WHERE invoice_id=$1::bigint', [receipt.id, hash, link]);
        await db.query(`INSERT INTO event_logs(event_id,event_type,aggregate_type,aggregate_id,message,payload)
      VALUES($1,'InvoiceGenerated','ORDER',$2,'Đã tạo biên nhận nội bộ',$3)`, [randomUUID(), receipt.orderId, JSON.stringify({ orderId: receipt.orderId, receiptId: receipt.receiptId, hash })]);
    }
}
