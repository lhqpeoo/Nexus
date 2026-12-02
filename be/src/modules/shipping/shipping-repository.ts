import type { Pool } from 'pg';
import { randomUUID } from 'node:crypto';
import { AppError } from '../../shared/errors.js';
import { utcTimestamp } from '../../shared/utc-timestamp.js';
import { ShipmentOrderRepository } from '../checkout/shipment-order-repository.js';
import { ShipmentOrderService } from '../checkout/shipment-order-service.js';
import { StockReservationService } from '../fulfillment/stock-reservation-service.js';
import { StockReservationRepository } from '../fulfillment/stock-reservation-repository.js';
import type { CreateShipmentInput, ShipmentStatus, UpdateShipmentStatusInput } from './shipping-dto.js';
import type { EligibleOrderRecord, EligibleShippingProduct, ShipmentHistoryRecord, ShipmentRecord } from './shipping-types.js';

type RawOrder = {
  order_id: string; order_uuid?: string; order_code: string; seller_id: string; buyer_id: string; status: string;
  shipping_method: string; shipping_fee: string | number; subtotal: string | number; items_count: string | number;
  shipping_recipient: string; shipping_phone: string; shipping_address_snapshot: unknown;
  total_amount?: string | number; payment_method?: string; items_json?: unknown;
};
type RawEligibleShippingOrder = Omit<RawOrder, 'items_count'> & { products: EligibleShippingProduct[] };

export const shippingProductsProjection = `COALESCE((
  SELECT jsonb_agg(jsonb_build_object(
    'orderItemId', item.uuid::text,
    'productName', item.product_name_snapshot,
    'skuCode', item.sku_code_snapshot,
    'quantity', item.quantity,
    'imageUrl', image.image_url
  ) ORDER BY item.order_item_id)
  FROM public.order_items item
  LEFT JOIN LATERAL (
    SELECT pi.image_url
    FROM public.product_images pi
    WHERE pi.product_id = item.product_id
    ORDER BY (pi.is_primary IS TRUE) DESC, COALESCE(pi.sort_order, 0), pi.image_id
    LIMIT 1
  ) image ON true
  WHERE item.order_id = o.order_id
), '[]'::jsonb)`;
type RawShipment = {
  shipment_id: string; uuid: string; shipment_code: string; order_id: string; order_uuid?: string; order_code: string; carrier_code: string;
  service_type: string; tracking_number: string; shipping_fee: string | number; status: string;
  estimated_delivery_at: Date | string; shipped_at: Date | string | null; delivered_at: Date | string | null;
  recipient_snapshot: unknown; products_json: unknown; failure_reason: string | null; created_at: Date | string; updated_at: Date | string;
};

function iso(value: Date | string | null): string | null {
  return value === null ? null : utcTimestamp(value);
}

// JSON text preserves timezone offsets for timestamptz and leaves UTC wall-clock
// text for legacy timestamp columns. Both avoid the driver's local-time parsing.
const shipmentColumns = `s.shipment_id::text,s.uuid::text,s.shipment_code,s.order_id::text,
  s.carrier_code,s.service_type,s.tracking_number,s.shipping_fee,s.status,
  to_jsonb(s)->>'estimated_delivery_at' AS estimated_delivery_at,
  to_jsonb(s)->>'shipped_at' AS shipped_at,to_jsonb(s)->>'delivered_at' AS delivered_at,
  s.recipient_snapshot,s.failure_reason,
  to_jsonb(s)->>'created_at' AS created_at,to_jsonb(s)->>'updated_at' AS updated_at`;

function recipientFrom(order: Pick<RawOrder, 'shipping_recipient' | 'shipping_phone' | 'shipping_address_snapshot'>) {
  let address: Record<string, unknown> = {};
  if (typeof order.shipping_address_snapshot === 'object' && order.shipping_address_snapshot !== null) {
    address = order.shipping_address_snapshot as Record<string, unknown>;
  } else if (typeof order.shipping_address_snapshot === 'string') {
    try { address = JSON.parse(order.shipping_address_snapshot) as Record<string, unknown>; } catch { address = { addressLine: order.shipping_address_snapshot }; }
  }
  const districtId = Number(address.ghnDistrictId);
  return {
    recipientName: order.shipping_recipient,
    phone: order.shipping_phone,
    addressLine: [address.addressLine, address.ward, address.district, address.province].filter(Boolean).join(', '),
    district: typeof address.district === 'string' ? address.district : undefined,
    province: typeof address.province === 'string' ? address.province : undefined,
    ghnDistrictId: Number.isInteger(districtId) && districtId > 0 ? districtId : null,
    ghnWardCode: typeof address.ghnWardCode === 'string' ? address.ghnWardCode : null,
  };
}

function itemsFrom(order: RawOrder) {
  let items = order.items_json;
  if (typeof items === 'string') {
    try { items = JSON.parse(items); } catch { items = []; }
  }
  if (!Array.isArray(items)) return [];
  return items.flatMap((item: unknown) => {
    if (!item || typeof item !== 'object') return [];
    const row = item as Record<string, unknown>;
    const quantity = Number(row.quantity);
    const weightGrams = Number(row.weightGrams);
    const price = Number(row.price);
    if (typeof row.name !== 'string' || typeof row.code !== 'string' ||
        !Number.isInteger(quantity) || quantity < 1 ||
        !Number.isFinite(price) || !Number.isFinite(weightGrams)) return [];
    return [{ name: row.name, code: row.code, quantity, price, weightGrams }];
  });
}

function eligibleOrderFrom(row: RawOrder): EligibleOrderRecord {
  const items = itemsFrom(row);
  return {
    orderId: row.order_uuid ?? row.order_id,
    orderCode: row.order_code,
    status: row.status,
    shippingMethod: row.shipping_method === 'GHTK' ? 'GHTK' : 'GHN',
    shippingFee: Number(row.shipping_fee),
    subtotal: Number(row.subtotal),
    itemsCount: Number(row.items_count),
    recipient: recipientFrom(row),
    paymentMethod: row.payment_method,
    totalAmount: row.total_amount === undefined ? undefined : Number(row.total_amount),
    totalWeightGrams: items.reduce((total, item) => total + item.weightGrams * item.quantity, 0),
    items,
  };
}

function normalizeShipmentStatus(status: string): ShipmentStatus {
  if (['PENDING', 'CREATED', 'PREPARING', 'READY_TO_PICK'].includes(status)) return 'READY_FOR_PICKUP';
  if (['FAILED_DELIVERY', 'WAITING_RETURN'].includes(status)) return 'FAILED';
  if (status === 'IN_TRANSIT') return 'IN_TRANSIT';
  if (status === 'CANCELLED') return 'CANCELLED';
  if (status === 'PICKED') return 'PICKED_UP';
  if (status === 'SHIPPING' || status === 'Đang giao hàng') return 'IN_TRANSIT';
  return status as ShipmentStatus;
}

function mapHistory(row: { history_uuid: string; event_key: string; internal_status: string; description: string | null; location: string | null; occurred_at: Date | string | null; created_at: Date | string }): ShipmentHistoryRecord {
  return {
    historyId: row.history_uuid,
    eventKey: row.event_key,
    status: normalizeShipmentStatus(row.internal_status),
    description: row.description || 'Cập nhật trạng thái vận đơn.',
    location: row.location,
    occurredAt: utcTimestamp(row.occurred_at ?? row.created_at),
  };
}

function mapShipment(row: RawShipment): ShipmentRecord {
  let recipient = row.recipient_snapshot;
  if (typeof recipient === 'string') {
    try { recipient = JSON.parse(recipient); } catch { recipient = { addressLine: recipient }; }
  }
  let products = row.products_json;
  if (typeof products === 'string') {
    try { products = JSON.parse(products); } catch { products = []; }
  }
  return {
    shipmentId: row.uuid, shipmentCode: row.shipment_code, orderId: row.order_uuid ?? row.order_id, orderCode: row.order_code,
    carrierCode: row.carrier_code as 'GHN' | 'GHTK', serviceType: row.service_type, trackingNumber: row.tracking_number,
    shippingFee: Number(row.shipping_fee), status: normalizeShipmentStatus(row.status),
    estimatedDeliveryAt: row.estimated_delivery_at ? utcTimestamp(row.estimated_delivery_at) : '', shippedAt: iso(row.shipped_at), deliveredAt: iso(row.delivered_at),
    recipient: recipient as ShipmentRecord['recipient'],
    products: Array.isArray(products) ? products as ShipmentRecord['products'] : [],
    failureReason: row.failure_reason,
    createdAt: utcTimestamp(row.created_at), updatedAt: utcTimestamp(row.updated_at), history: [],
  };
}

export class ShippingRepository {
  constructor(private readonly pool: Pool) {}

  private async orderQuery(sellerId: string, orderId: string, eligibleOnly: boolean) {
    const condition = eligibleOnly
      ? `AND (
          (o.status IN ('PAID', 'PROCESSING', 'CONFIRMED', 'SHIPPING') AND EXISTS (
            SELECT 1 FROM public.payments p WHERE p.order_id = o.order_id
            AND (p.status = 'SUCCEEDED' OR (p.payment_method = 'COD' AND p.status IN ('PENDING', 'SUCCEEDED')))
          ))
          OR
          (o.status = 'PENDING_PAYMENT' AND EXISTS (
            SELECT 1 FROM public.payments p WHERE p.order_id = o.order_id
            AND p.payment_method = 'COD' AND p.status = 'PENDING'
          ))
        )
        AND NOT EXISTS (SELECT 1 FROM public.shipments s WHERE s.order_id = o.order_id AND s.status <> 'CANCELLED')`
      : '';
    const result = await this.pool.query<RawOrder>(
      `SELECT o.order_id::text, o.uuid::text AS order_uuid, o.order_code, o.seller_id::text, o.buyer_id::text, o.status,
              o.shipping_method, o.shipping_fee, o.subtotal, o.shipping_recipient, o.shipping_phone,
              o.total_amount, o.shipping_address_snapshot,
              (SELECT p.payment_method FROM public.payments p WHERE p.order_id = o.order_id ORDER BY p.payment_id DESC LIMIT 1) AS payment_method,
              COALESCE((
                SELECT json_agg(json_build_object(
                  'name', oi.product_name_snapshot,
                  'code', oi.sku_code_snapshot,
                  'quantity', oi.quantity,
                  'price', oi.unit_price,
                  'weightGrams', COALESCE(NULLIF(ps.weight_grams, 0), NULLIF(p.weight_grams, 0), 500)
                ) ORDER BY oi.order_item_id)
                FROM public.order_items oi
                JOIN public.product_skus ps ON ps.sku_id = oi.sku_id
                JOIN public.products p ON p.product_id = ps.product_id
                WHERE oi.order_id = o.order_id
              ), '[]'::json) AS items_json,
              (SELECT COUNT(*) FROM public.order_items oi WHERE oi.order_id = o.order_id)::int AS items_count
       FROM public.orders o
       WHERE o.seller_id = $1::bigint AND (o.uuid::text = $2 OR o.order_id::text = $2 OR o.order_code = $2) ${condition}
       LIMIT 1`,
      [sellerId, orderId],
    );
    return result.rows[0] ?? null;
  }

  async findEligibleOrder(sellerId: string, orderId: string): Promise<EligibleOrderRecord | null> {
    const row = await this.orderQuery(sellerId, orderId, true);
    if (!row) return null;
    return eligibleOrderFrom(row);
  }

  async findOrderForSeller(sellerId: string, orderId: string): Promise<EligibleOrderRecord | null> {
    const row = await this.orderQuery(sellerId, orderId, false);
    if (!row) return null;
    return eligibleOrderFrom(row);
  }

  async orderBelongsToSeller(sellerId: string, orderId: string) {
    return Boolean(await this.orderQuery(sellerId, orderId, false));
  }

  async listEligibleOrders(sellerId: string) {
    const result = await this.pool.query<RawEligibleShippingOrder>(
      `SELECT o.order_id::text, o.uuid::text AS order_uuid, o.order_code, o.seller_id::text, o.buyer_id::text, o.status,
              o.shipping_method, o.shipping_fee, o.subtotal, o.shipping_recipient, o.shipping_phone,
              o.shipping_address_snapshot,
              ${shippingProductsProjection} AS products
       FROM public.orders o
       WHERE o.seller_id = $1::bigint AND (
           (o.status IN ('PAID', 'PROCESSING', 'CONFIRMED', 'SHIPPING') AND EXISTS (
             SELECT 1 FROM public.payments p WHERE p.order_id = o.order_id
             AND (p.status = 'SUCCEEDED' OR (p.payment_method = 'COD' AND p.status IN ('PENDING', 'SUCCEEDED')))
           ))
           OR
           (o.status = 'PENDING_PAYMENT' AND EXISTS (
             SELECT 1 FROM public.payments p WHERE p.order_id = o.order_id
             AND p.payment_method = 'COD' AND p.status = 'PENDING'
           ))
         )
         AND NOT EXISTS (SELECT 1 FROM public.shipments s WHERE s.order_id = o.order_id AND s.status <> 'CANCELLED')
       ORDER BY o.created_at DESC`, [sellerId],
    );
    return result.rows.map(row => ({
      orderId: row.order_uuid ?? row.order_id, orderCode: row.order_code, status: row.status,
      shippingMethod: row.shipping_method === 'GHTK' ? 'GHTK' as const : 'GHN' as const,
      shippingFee: Number(row.shipping_fee), subtotal: Number(row.subtotal), itemsCount: row.products.length,
      recipient: recipientFrom(row), products: row.products,
    }));
  }

  async listShipments(sellerId: string, query: { status?: ShipmentStatus; carrier?: 'GHN' | 'GHTK'; search?: string }) {
    const params: unknown[] = [sellerId];
    const filters = ['o.seller_id = $1::bigint'];
    if (query.status) { params.push(query.status); filters.push(`s.status = $${params.length}`); }
    if (query.carrier) { params.push(query.carrier); filters.push(`s.carrier_code = $${params.length}`); }
    if (query.search) { params.push(`%${query.search}%`); filters.push(`(s.tracking_number ILIKE $${params.length} OR o.order_code ILIKE $${params.length})`); }
    const result = await this.pool.query<RawShipment>(
      `SELECT ${shipmentColumns}, o.order_code, o.uuid::text AS order_uuid,
              ${shippingProductsProjection} AS products_json
       FROM public.shipments s JOIN public.orders o ON o.order_id = s.order_id
       WHERE ${filters.join(' AND ')} ORDER BY s.created_at DESC`, params,
    );
    return Promise.all(result.rows.map(row => this.withHistory(mapShipment(row))));
  }

  async getShipment(sellerId: string, shipmentIdOrTracking: string): Promise<ShipmentRecord | null> {
    const result = await this.pool.query<RawShipment>(
      `SELECT ${shipmentColumns}, o.order_code, o.uuid::text AS order_uuid,
              ${shippingProductsProjection} AS products_json
       FROM public.shipments s JOIN public.orders o ON o.order_id = s.order_id
       WHERE o.seller_id = $1::bigint AND (s.uuid::text = $2 OR s.shipment_id::text = $2 OR s.shipment_code = $2 OR s.tracking_number = $2) LIMIT 1`,
      [sellerId, shipmentIdOrTracking],
    );
    return result.rows[0] ? this.withHistory(mapShipment(result.rows[0])) : null;
  }

  async findShipmentById(shipmentId: string): Promise<{ shipmentId: string; sellerId: string } | null> {
    const result = await this.pool.query<{ shipment_id: string; seller_id: string }>(
      `SELECT s.uuid::text AS shipment_id, o.seller_id::text AS seller_id
       FROM public.shipments s
       JOIN public.orders o ON o.order_id = s.order_id
       WHERE s.uuid::text = $1 OR s.shipment_id::text = $1 OR s.shipment_code = $1 OR s.tracking_number = $1
       LIMIT 1`,
      [shipmentId],
    );
    const row = result.rows[0];
    return row ? { shipmentId: row.shipment_id, sellerId: row.seller_id } : null;
  }

  async findShipmentByOrderId(
    orderId: string,
    sellerId?: string,
  ): Promise<{ shipmentId: string; sellerId: string } | null> {
    const result = await this.pool.query<{ shipment_id: string; seller_id: string }>(
      `SELECT s.uuid::text AS shipment_id, o.seller_id::text AS seller_id
       FROM public.shipments s
       JOIN public.orders o ON o.order_id = s.order_id
       WHERE (o.uuid::text = $1 OR o.order_id::text = $1 OR o.order_code = $1)
         AND ($2::bigint IS NULL OR o.seller_id = $2::bigint)
       ORDER BY s.created_at DESC, s.shipment_id DESC
       LIMIT 1`,
      [orderId, sellerId ?? null],
    );
    const row = result.rows[0];
    return row ? { shipmentId: row.shipment_id, sellerId: row.seller_id } : null;
  }

  async getShipmentByIdempotencyKey(sellerId: string, orderId: string, idempotencyKey: string): Promise<ShipmentRecord | null> {
    const result = await this.pool.query<{ uuid: string }>(
      `SELECT s.uuid::text
       FROM public.shipments s
       JOIN public.orders o ON o.order_id = s.order_id
       WHERE o.seller_id = $1::bigint
         AND (o.uuid::text = $2 OR o.order_id::text = $2 OR o.order_code = $2)
         AND s.idempotency_key = $3
       LIMIT 1`,
      [sellerId, orderId, idempotencyKey],
    );
    return result.rows[0] ? this.getShipment(sellerId, result.rows[0].uuid) : null;
  }

  private async withHistory(shipment: ShipmentRecord): Promise<ShipmentRecord> {
    const result = await this.pool.query<{ history_uuid: string; event_key: string; internal_status: string; description: string | null; location: string | null; occurred_at: Date | string | null; created_at: Date | string }>(
      `SELECT h.uuid::text AS history_uuid, event_key, internal_status, description, location,
          to_jsonb(h)->>'occurred_at' AS occurred_at,to_jsonb(h)->>'created_at' AS created_at
        FROM public.shipment_status_history h
        WHERE shipment_id = (SELECT shipment_id FROM public.shipments WHERE uuid = $1::uuid)
        ORDER BY COALESCE(h.occurred_at,h.created_at) DESC, h.shipment_history_id DESC`,
      [shipment.shipmentId],
    );
    shipment.history = result.rows.map(mapHistory);
    return shipment;
  }

  async createShipment(params: {
    sellerId: string;
    order: EligibleOrderRecord;
    carrierCode: CreateShipmentInput['carrierCode'];
    idempotencyKey: string;
    trackingNumber: string;
    serviceType?: string;
    estimatedDeliveryAt?: string | null;
    carrierOrderCreated?: boolean;
  }) {
    const client = await this.pool.connect();
    try {
      await client.query('BEGIN');
      await client.query("SET LOCAL TIME ZONE 'UTC'");
      await client.query('SELECT pg_advisory_xact_lock(hashtextextended($1, 0))', [`seller-shipment:${params.order.orderId}`]);
      const lockedOrder = await client.query<{ order_id: string; uuid: string; buyer_id: string; order_code: string; status: string; payment_eligible: boolean }>(
        `SELECT o.order_id::text, o.uuid::text, o.buyer_id::text, o.order_code, o.status,
                EXISTS (
                  SELECT 1 FROM public.payments p
                  WHERE p.order_id = o.order_id
                    AND (
                      p.status = 'SUCCEEDED'
                      OR (p.payment_method = 'COD' AND p.status IN ('PENDING', 'SUCCEEDED'))
                    )
                ) AS payment_eligible
         FROM public.orders o
         WHERE (o.uuid::text = $1 OR o.order_id::text = $1 OR o.order_code = $1)
           AND o.seller_id = $2::bigint
         FOR UPDATE`,
        [params.order.orderId, params.sellerId],
      );
      const currentOrder = lockedOrder.rows[0];
      if (!currentOrder) throw new AppError(404, 'ORDER_NOT_FOUND', 'Không tìm thấy đơn hàng.');

      const prior = await client.query<{ shipment_id: string; uuid: string }>(
        `SELECT shipment_id::text, uuid::text FROM public.shipments WHERE order_id = $1::bigint AND idempotency_key = $2 LIMIT 1`,
        [currentOrder.order_id, params.idempotencyKey],
      );
      if (prior.rows[0]) {
        await client.query('COMMIT');
        const existing = await this.getShipment(params.sellerId, prior.rows[0].uuid);
        if (existing) return existing;
        throw new AppError(500, 'SHIPMENT_REPLAY_FAILED', 'Không thể tải lại vận đơn đã tạo.');
      }
      const duplicate = await client.query('SELECT 1 FROM public.shipments WHERE order_id = $1::bigint AND status <> \'CANCELLED\'', [currentOrder.order_id]);
      if (duplicate.rowCount) throw new AppError(409, 'SHIPMENT_ALREADY_EXISTS', 'Đơn hàng đã có vận đơn.');
      const isEligibleStatus = ['PAID', 'PROCESSING', 'CONFIRMED', 'PENDING_PAYMENT', 'SHIPPING'].includes(currentOrder.status);
      if (!isEligibleStatus || !currentOrder.payment_eligible) {
        throw new AppError(400, 'ORDER_NOT_ELIGIBLE', `Đơn hàng chưa thanh toán thành công hoặc chưa đủ điều kiện tạo vận đơn (trạng thái: ${currentOrder.status}).`);
      }

      const inserted = await client.query<{ shipment_id: string; uuid: string }>(
        `INSERT INTO public.shipments (shipment_code, order_id, carrier_code, service_type, tracking_number,
          shipping_fee, status, order_status_before_shipping, estimated_delivery_at, recipient_snapshot, idempotency_key)
         VALUES ($1, $2::bigint, $3, $4, $5, $6, 'READY_FOR_PICKUP', $7,
                 CASE WHEN $11::boolean THEN $8::timestamptz ELSE NOW() + INTERVAL '3 days' END, $9, $10)
         RETURNING shipment_id::text, uuid::text`,
        [`SHP-${randomUUID().slice(0, 8).toUpperCase()}`, currentOrder.order_id, params.carrierCode,
          params.serviceType ?? `${params.carrierCode} Standard (MVP)`, params.trackingNumber, params.order.shippingFee,
          currentOrder.status, params.estimatedDeliveryAt ?? null, JSON.stringify(params.order.recipient), params.idempotencyKey,
          params.carrierOrderCreated ?? false],
      );
      const shipmentId = inserted.rows[0]!.shipment_id;
      await client.query(
        `INSERT INTO public.shipment_status_history (shipment_id, internal_status, description, location, event_key, occurred_at)
         VALUES ($1::bigint, 'READY_FOR_PICKUP', $2, 'Kho người bán', $3, NOW())`,
        [shipmentId, params.carrierOrderCreated ? 'Vận đơn GHN đã được tạo, chờ bàn giao.' : 'Vận đơn MVP đã được tạo, chờ bàn giao.', `create:${params.idempotencyKey}`],
      );
      await client.query(
        `INSERT INTO public.shipment_items (shipment_id, order_item_id, sku_id, quantity)
         SELECT $1::bigint, oi.order_item_id, oi.sku_id, oi.quantity
         FROM public.order_items oi
         WHERE oi.order_id = $2::bigint`,
        [shipmentId, currentOrder.order_id],
      );
      await client.query(
        `INSERT INTO public.notifications (user_id, title, content, notification_type, channel, created_at)
         VALUES ($1::bigint, 'Đã chuẩn bị vận đơn', $2, 'ORDER', 'IN_APP', NOW())`,
        [currentOrder.buyer_id, `Đơn hàng ${currentOrder.order_code} đã được tạo nhãn ${params.trackingNumber}, chờ bàn giao vận chuyển.`],
      );
      await client.query('COMMIT');
      const shipment = await this.getShipment(params.sellerId, inserted.rows[0]!.uuid);
      if (!shipment) throw new AppError(500, 'SHIPMENT_REFRESH_FAILED', 'Không thể đọc lại vận đơn vừa tạo.');
      return shipment;
    } catch (error) {
      await client.query('ROLLBACK');
      if (error instanceof AppError) throw error;
      throw error;
    } finally { client.release(); }
  }

  async updateStatus(sellerId: string, shipmentId: string, expectedStatus: ShipmentStatus, input: UpdateShipmentStatusInput) {
    const client = await this.pool.connect();
    try {
      await client.query('BEGIN');
      await client.query("SET LOCAL TIME ZONE 'UTC'");
      // Use the same order-first locking order as dispatch/cancellation.
      await client.query(`SELECT o.order_id FROM orders o JOIN shipments s ON s.order_id=o.order_id
        WHERE o.seller_id=$1::bigint AND (s.uuid::text=$2 OR s.shipment_id::text=$2 OR s.shipment_code=$2 OR s.tracking_number=$2)
        FOR UPDATE OF o`, [sellerId,shipmentId]);
      const current = await client.query<{ shipment_id: string; uuid: string; order_id: string; seller_id: string; buyer_id: string; order_code: string; status: string; order_status_before_shipping: string; tracking_number: string }>(
        `SELECT s.shipment_id::text, s.uuid::text, s.order_id::text, o.seller_id::text, o.buyer_id::text, o.order_code, s.status, s.order_status_before_shipping, s.tracking_number
         FROM public.shipments s JOIN public.orders o ON o.order_id = s.order_id
         WHERE (s.uuid::text = $1 OR s.shipment_id::text = $1 OR s.shipment_code = $1 OR s.tracking_number = $1) FOR UPDATE OF s`, [shipmentId],
      );
      const row = current.rows[0];
      if (!row) throw new AppError(404, 'SHIPMENT_NOT_FOUND', 'Không tìm thấy vận đơn.');
      if (row.seller_id !== sellerId) throw new AppError(403, 'SHIPPING_FORBIDDEN', 'Bạn không có quyền cập nhật vận đơn này.');
      const replay = await client.query<{ internal_status: string }>(
        'SELECT internal_status FROM public.shipment_status_history WHERE shipment_id = $1::bigint AND event_key = $2',
        [row.shipment_id, input.eventKey],
      );
      if (replay.rows[0]) {
        const replayStatus = normalizeShipmentStatus(replay.rows[0].internal_status);
        if (replayStatus !== input.status) {
          throw new AppError(409, 'IDEMPOTENCY_KEY_REUSED', 'Idempotency-Key đã được dùng cho trạng thái khác.');
        }
        await client.query('COMMIT');
        const unchanged = await this.getShipment(sellerId, row.uuid);
        if (unchanged) return unchanged;
        throw new AppError(404, 'SHIPMENT_NOT_FOUND', 'Không tìm thấy vận đơn.');
      }
      const currentStatus = normalizeShipmentStatus(row.status);
      if (currentStatus !== expectedStatus) throw new AppError(409, 'SHIPMENT_STATE_CHANGED', 'Vận đơn vừa được cập nhật bởi một yêu cầu khác.');
      await new ShipmentOrderService(new ShipmentOrderRepository(client),
        new StockReservationService(new StockReservationRepository(client)))
        .apply(row.order_id,sellerId,input.status,input.failureReason || input.note);
      if (input.status === 'DELIVERED') {
        await client.query(
          `UPDATE public.payments
           SET status = 'SUCCEEDED', paid_at = COALESCE(paid_at, NOW()),
               confirmed_at = COALESCE(confirmed_at, NOW()), updated_at = NOW()
           WHERE order_id = $1::bigint AND payment_method = 'COD' AND status = 'PENDING'`,
          [row.order_id],
        );
        await client.query(
          `UPDATE public.orders SET paid_at = COALESCE(paid_at, NOW()), updated_at = NOW()
           WHERE order_id = $1::bigint
             AND EXISTS (
               SELECT 1 FROM public.payments
               WHERE order_id = $1::bigint AND payment_method = 'COD' AND status = 'SUCCEEDED'
             )`,
          [row.order_id],
        );
      }
      const failureReason = input.status === 'FAILED' ? input.failureReason || input.note! : null;
      await client.query(
        `UPDATE public.shipments SET status = $2::varchar, failure_reason = $3,
          shipped_at = CASE WHEN $2::varchar IN ('PICKED_UP', 'IN_TRANSIT') THEN COALESCE(shipped_at, NOW()) ELSE shipped_at END,
          delivered_at = CASE WHEN $2::varchar = 'DELIVERED' THEN NOW() ELSE delivered_at END,
          updated_at = NOW() WHERE shipment_id = $1::bigint`,
        [row.shipment_id, input.status, failureReason],
      );
      await client.query(
        `INSERT INTO public.shipment_status_history (shipment_id, internal_status, description, location, event_key, occurred_at)
         VALUES ($1::bigint, $2, $3, $4, $5, NOW())`,
        [row.shipment_id, input.status, input.note || `Trạng thái vận đơn: ${input.status}`, input.location || null, input.eventKey],
      );
      if (input.status === 'DELIVERED') {
        await client.query(
          `INSERT INTO public.notifications (user_id, title, content, notification_type, channel, created_at)
           VALUES ($1::bigint, 'Giao hàng thành công', $2, 'ORDER', 'IN_APP', NOW())`,
          [row.buyer_id, `Đơn hàng ${row.order_code} đã được giao thành công. Mã vận đơn: ${row.tracking_number}.`],
        );
      } else if (input.status === 'RETURNED') {
        await client.query(
          `INSERT INTO public.notifications (user_id, title, content, notification_type, channel, created_at)
           VALUES ($1::bigint, 'Đã hoàn hàng', $2, 'ORDER', 'IN_APP', NOW())`,
          [row.buyer_id, `Vận đơn ${row.tracking_number} của đơn hàng ${row.order_code} đã được hoàn về người bán.`],
        );
      } else if (input.status === 'FAILED') {
          await client.query(
            `INSERT INTO public.notifications (user_id, title, content, notification_type, channel, created_at)
             VALUES ($1::bigint, 'Giao hàng không thành công', $2, 'ORDER', 'IN_APP', NOW())`,
            [row.buyer_id, `Đơn hàng ${row.order_code} giao không thành công: ${input.failureReason || input.note || 'Không rõ lý do'}.`],
          );
      }
      await client.query('COMMIT');
      const updated = await this.getShipment(sellerId, row.uuid);
      if (!updated) throw new AppError(500, 'SHIPMENT_REFRESH_FAILED', 'Không thể đọc lại vận đơn sau khi cập nhật.');
      return updated;
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally { client.release(); }
  }
}
