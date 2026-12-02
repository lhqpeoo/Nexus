import { and, desc, eq, ne, or, sql } from 'drizzle-orm';
import { randomUUID } from 'node:crypto';
import type { Pool } from 'pg';
import { createOrm, type OrmDatabase } from '../../db/orm.js';
import {
  notifications,
  orderItems,
  orders,
  payments,
  shipments,
  shipmentStatusHistory,
} from '../../db/schema.js';
import { AppError } from '../../shared/errors.js';
import { utcTimestamp } from '../../shared/utc-timestamp.js';
import { DrizzleShipmentOrderRepository } from '../checkout/drizzle-shipment-order-repository.js';
import { ShipmentOrderService } from '../checkout/shipment-order-service.js';
import { StockReservationService } from '../fulfillment/stock-reservation-service.js';
import { StockReservationRepository } from '../fulfillment/stock-reservation-repository.js';
import { shippingProductsProjection } from './shipping-repository.js';
import type {
  CreateShipmentInput,
  ShipmentStatus,
  UpdateShipmentStatusInput,
} from './shipping-dto.js';
import type {
  EligibleOrderRecord,
  EligibleShippingProduct,
  ShipmentHistoryRecord,
  ShipmentRecord,
} from './shipping-types.js';

type RawOrder = {
  order_id: string;
  order_uuid?: string;
  order_code: string;
  seller_id: string;
  buyer_id: string;
  status: string;
  shipping_method: string;
  shipping_fee: string | number;
  subtotal: string | number;
  items_count: string | number;
  shipping_recipient: string;
  shipping_phone: string;
  shipping_address_snapshot: unknown;
  total_amount?: string | number;
  payment_method?: string;
  items_json?: unknown;
};

type RawShipment = {
  shipment_id: string;
  uuid: string;
  shipment_code: string;
  order_id: string;
  order_uuid?: string;
  order_code: string;
  carrier_code: string;
  service_type: string;
  tracking_number: string;
  shipping_fee: string | number;
  status: string;
  estimated_delivery_at: Date | string;
  shipped_at: Date | string | null;
  delivered_at: Date | string | null;
  recipient_snapshot: unknown;
  products_json: unknown;
  failure_reason: string | null;
  created_at: Date | string;
  updated_at: Date | string;
};

function iso(value: Date | string | null): string | null {
  return value === null ? null : utcTimestamp(value);
}

const shipmentColumns = sql`
  s.shipment_id::text, s.uuid::text, s.shipment_code, s.order_id::text,
  s.carrier_code, s.service_type, s.tracking_number, s.shipping_fee, s.status,
  to_jsonb(s)->>'estimated_delivery_at' AS estimated_delivery_at,
  to_jsonb(s)->>'shipped_at' AS shipped_at, to_jsonb(s)->>'delivered_at' AS delivered_at,
  s.recipient_snapshot, s.failure_reason,
  to_jsonb(s)->>'created_at' AS created_at, to_jsonb(s)->>'updated_at' AS updated_at
`;

function recipientFrom(
  order: Pick<RawOrder, 'shipping_recipient' | 'shipping_phone' | 'shipping_address_snapshot'>,
) {
  let address: Record<string, unknown> = {};
  if (
    typeof order.shipping_address_snapshot === 'object' &&
    order.shipping_address_snapshot !== null
  ) {
    address = order.shipping_address_snapshot as Record<string, unknown>;
  } else if (typeof order.shipping_address_snapshot === 'string') {
    try {
      address = JSON.parse(order.shipping_address_snapshot) as Record<string, unknown>;
    } catch {
      address = { addressLine: order.shipping_address_snapshot };
    }
  }
  const districtId = Number(address.ghnDistrictId);
  return {
    recipientName: order.shipping_recipient,
    phone: order.shipping_phone,
    addressLine: [address.addressLine, address.ward, address.district, address.province]
      .filter(Boolean)
      .join(', '),
    district: typeof address.district === 'string' ? address.district : undefined,
    province: typeof address.province === 'string' ? address.province : undefined,
    ghnDistrictId: Number.isInteger(districtId) && districtId > 0 ? districtId : null,
    ghnWardCode: typeof address.ghnWardCode === 'string' ? address.ghnWardCode : null,
  };
}

function itemsFrom(order: RawOrder) {
  let items = order.items_json;
  if (typeof items === 'string') {
    try {
      items = JSON.parse(items);
    } catch {
      items = [];
    }
  }
  if (!Array.isArray(items)) return [];
  return items.flatMap((item: unknown) => {
    if (!item || typeof item !== 'object') return [];
    const row = item as Record<string, unknown>;
    const quantity = Number(row.quantity);
    const weightGrams = Number(row.weightGrams);
    const price = Number(row.price);
    if (
      typeof row.name !== 'string' ||
      typeof row.code !== 'string' ||
      !Number.isInteger(quantity) ||
      quantity < 1 ||
      !Number.isFinite(price) ||
      !Number.isFinite(weightGrams)
    ) {
      return [];
    }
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

function mapHistory(row: {
  history_uuid: string;
  event_key: string;
  internal_status: string;
  description: string | null;
  location: string | null;
  occurred_at: Date | string | null;
  created_at: Date | string;
}): ShipmentHistoryRecord {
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
    try {
      recipient = JSON.parse(recipient);
    } catch {
      recipient = { addressLine: recipient };
    }
  }
  let products = row.products_json;
  if (typeof products === 'string') {
    try {
      products = JSON.parse(products);
    } catch {
      products = [];
    }
  }
  return {
    shipmentId: row.uuid,
    shipmentCode: row.shipment_code,
    orderId: row.order_uuid ?? row.order_id,
    orderCode: row.order_code,
    carrierCode: row.carrier_code as 'GHN' | 'GHTK',
    serviceType: row.service_type,
    trackingNumber: row.tracking_number,
    shippingFee: Number(row.shipping_fee),
    status: normalizeShipmentStatus(row.status),
    estimatedDeliveryAt: row.estimated_delivery_at ? utcTimestamp(row.estimated_delivery_at) : '',
    shippedAt: iso(row.shipped_at),
    deliveredAt: iso(row.delivered_at),
    recipient: recipient as ShipmentRecord['recipient'],
    products: Array.isArray(products) ? (products as ShipmentRecord['products']) : [],
    failureReason: row.failure_reason,
    createdAt: utcTimestamp(row.created_at),
    updatedAt: utcTimestamp(row.updated_at),
    history: [],
  };
}

export class DrizzleShippingRepository {
  private readonly orm: OrmDatabase;

  constructor(private readonly pool: Pool) {
    this.orm = createOrm(pool);
  }

  private async orderQuery(sellerId: string, orderId: string, eligibleOnly: boolean) {
    const eligibleFilter = eligibleOnly
      ? sql`AND (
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
      : sql``;

    const result = await this.orm.execute<RawOrder>(sql`
      SELECT o.order_id::text, o.uuid::text AS order_uuid, o.order_code, o.seller_id::text, o.buyer_id::text, o.status,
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
      WHERE o.seller_id = ${sellerId}::bigint
        AND (o.uuid::text = ${orderId} OR o.order_id::text = ${orderId} OR o.order_code = ${orderId})
        ${eligibleFilter}
      LIMIT 1
    `);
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
    const result = await this.orm.execute<Omit<RawOrder, 'items_count'> & { products: EligibleShippingProduct[] }>(sql`
      SELECT o.order_id::text, o.uuid::text AS order_uuid, o.order_code, o.seller_id::text, o.buyer_id::text, o.status,
             o.shipping_method, o.shipping_fee, o.subtotal, o.shipping_recipient, o.shipping_phone,
             o.shipping_address_snapshot,
             ${sql.raw(shippingProductsProjection)} AS products
      FROM public.orders o
      WHERE o.seller_id = ${sellerId}::bigint AND (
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
      ORDER BY o.created_at DESC
    `);
    return result.rows.map((row) => ({
      orderId: row.order_uuid ?? row.order_id,
      orderCode: row.order_code,
      status: row.status,
      shippingMethod: row.shipping_method === 'GHTK' ? ('GHTK' as const) : ('GHN' as const),
      shippingFee: Number(row.shipping_fee),
      subtotal: Number(row.subtotal),
      itemsCount: row.products.length,
      recipient: recipientFrom(row),
      products: row.products,
    }));
  }

  async listShipments(
    sellerId: string,
    query: { status?: ShipmentStatus; carrier?: 'GHN' | 'GHTK'; search?: string },
  ) {
    const conditions = [sql`o.seller_id = ${sellerId}::bigint`];
    if (query.status) conditions.push(sql`s.status = ${query.status}`);
    if (query.carrier) conditions.push(sql`s.carrier_code = ${query.carrier}`);
    if (query.search) {
      const pattern = `%${query.search}%`;
      conditions.push(sql`(s.tracking_number ILIKE ${pattern} OR o.order_code ILIKE ${pattern})`);
    }
    const whereClause = sql.join(conditions, sql` AND `);

    const result = await this.orm.execute<RawShipment>(sql`
      SELECT ${shipmentColumns}, o.order_code, o.uuid::text AS order_uuid,
             ${sql.raw(shippingProductsProjection)} AS products_json
      FROM public.shipments s
      JOIN public.orders o ON o.order_id = s.order_id
      WHERE ${whereClause}
      ORDER BY s.created_at DESC
    `);
    return Promise.all(result.rows.map((row) => this.withHistory(mapShipment(row))));
  }

  async getShipment(sellerId: string, shipmentIdOrTracking: string): Promise<ShipmentRecord | null> {
    const result = await this.orm.execute<RawShipment>(sql`
      SELECT ${shipmentColumns}, o.order_code, o.uuid::text AS order_uuid,
             ${sql.raw(shippingProductsProjection)} AS products_json
      FROM public.shipments s
      JOIN public.orders o ON o.order_id = s.order_id
      WHERE o.seller_id = ${sellerId}::bigint
        AND (
          s.uuid::text = ${shipmentIdOrTracking}
          OR s.shipment_id::text = ${shipmentIdOrTracking}
          OR s.shipment_code = ${shipmentIdOrTracking}
          OR s.tracking_number = ${shipmentIdOrTracking}
        )
      LIMIT 1
    `);
    return result.rows[0] ? this.withHistory(mapShipment(result.rows[0])) : null;
  }

  async findShipmentById(shipmentId: string): Promise<{ shipmentId: string; sellerId: string } | null> {
    const result = await this.orm.execute<{ shipment_id: string; seller_id: string }>(sql`
      SELECT s.uuid::text AS shipment_id, o.seller_id::text AS seller_id
      FROM public.shipments s
      JOIN public.orders o ON o.order_id = s.order_id
      WHERE s.uuid::text = ${shipmentId}
        OR s.shipment_id::text = ${shipmentId}
        OR s.shipment_code = ${shipmentId}
        OR s.tracking_number = ${shipmentId}
      LIMIT 1
    `);
    const row = result.rows[0];
    return row ? { shipmentId: row.shipment_id, sellerId: row.seller_id } : null;
  }

  async findShipmentByOrderId(
    orderId: string,
    sellerId?: string,
  ): Promise<{ shipmentId: string; sellerId: string } | null> {
    const result = await this.orm.execute<{ shipment_id: string; seller_id: string }>(sql`
      SELECT s.uuid::text AS shipment_id, o.seller_id::text AS seller_id
      FROM public.shipments s
      JOIN public.orders o ON o.order_id = s.order_id
      WHERE (o.uuid::text = ${orderId} OR o.order_id::text = ${orderId} OR o.order_code = ${orderId})
        AND (${sellerId ?? null}::bigint IS NULL OR o.seller_id = ${sellerId ?? null}::bigint)
      ORDER BY s.created_at DESC, s.shipment_id DESC
      LIMIT 1
    `);
    const row = result.rows[0];
    return row ? { shipmentId: row.shipment_id, sellerId: row.seller_id } : null;
  }

  async getShipmentByIdempotencyKey(
    sellerId: string,
    orderId: string,
    idempotencyKey: string,
  ): Promise<ShipmentRecord | null> {
    const result = await this.orm.execute<{ uuid: string }>(sql`
      SELECT s.uuid::text
      FROM public.shipments s
      JOIN public.orders o ON o.order_id = s.order_id
      WHERE o.seller_id = ${sellerId}::bigint
        AND (o.uuid::text = ${orderId} OR o.order_id::text = ${orderId} OR o.order_code = ${orderId})
        AND s.idempotency_key = ${idempotencyKey}
      LIMIT 1
    `);
    return result.rows[0] ? this.getShipment(sellerId, result.rows[0].uuid) : null;
  }

  private async withHistory(shipment: ShipmentRecord): Promise<ShipmentRecord> {
    const result = await this.orm.execute<{
      history_uuid: string;
      event_key: string;
      internal_status: string;
      description: string | null;
      location: string | null;
      occurred_at: Date | string | null;
      created_at: Date | string;
    }>(sql`
      SELECT h.uuid::text AS history_uuid, event_key, internal_status, description, location,
             to_jsonb(h)->>'occurred_at' AS occurred_at, to_jsonb(h)->>'created_at' AS created_at
      FROM public.shipment_status_history h
      WHERE shipment_id = (SELECT shipment_id FROM public.shipments WHERE uuid = ${shipment.shipmentId}::uuid)
      ORDER BY COALESCE(h.occurred_at, h.created_at) DESC, h.shipment_history_id DESC
    `);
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
      const txOrm = createOrm(client);
      await client.query('BEGIN');
      await client.query("SET LOCAL TIME ZONE 'UTC'");
      await txOrm.execute(
        sql`SELECT pg_advisory_xact_lock(hashtextextended(${`seller-shipment:${params.order.orderId}`}, 0))`,
      );

      const lockedOrderRes = await txOrm.execute<{
        order_id: string;
        uuid: string;
        buyer_id: string;
        order_code: string;
        status: string;
        payment_eligible: boolean;
      }>(sql`
        SELECT o.order_id::text, o.uuid::text, o.buyer_id::text, o.order_code, o.status,
               EXISTS (
                 SELECT 1 FROM public.payments p
                 WHERE p.order_id = o.order_id
                   AND (
                     p.status = 'SUCCEEDED'
                     OR (p.payment_method = 'COD' AND p.status IN ('PENDING', 'SUCCEEDED'))
                   )
               ) AS payment_eligible
        FROM public.orders o
        WHERE (o.uuid::text = ${params.order.orderId} OR o.order_id::text = ${params.order.orderId} OR o.order_code = ${params.order.orderId})
          AND o.seller_id = ${params.sellerId}::bigint
        FOR UPDATE
      `);
      const currentOrder = lockedOrderRes.rows[0];
      if (!currentOrder) throw new AppError(404, 'ORDER_NOT_FOUND', 'Không tìm thấy đơn hàng.');

      const priorRows = await txOrm
        .select({
          shipment_id: sql<string>`${shipments.shipmentId}::text`,
          uuid: sql<string>`${shipments.uuid}::text`,
        })
        .from(shipments)
        .where(
          and(
            eq(shipments.orderId, currentOrder.order_id),
            eq(shipments.idempotencyKey, params.idempotencyKey),
          ),
        )
        .limit(1);

      if (priorRows[0]) {
        await client.query('COMMIT');
        const existing = await this.getShipment(params.sellerId, priorRows[0].uuid);
        if (existing) return existing;
        throw new AppError(500, 'SHIPMENT_REPLAY_FAILED', 'Không thể tải lại vận đơn đã tạo.');
      }

      const duplicateRows = await txOrm
        .select({ id: shipments.shipmentId })
        .from(shipments)
        .where(
          and(eq(shipments.orderId, currentOrder.order_id), ne(shipments.status, 'CANCELLED')),
        )
        .limit(1);
      if (duplicateRows.length > 0) {
        throw new AppError(409, 'SHIPMENT_ALREADY_EXISTS', 'Đơn hàng đã có vận đơn.');
      }

      const isEligibleStatus = [
        'PAID',
        'PROCESSING',
        'CONFIRMED',
        'PENDING_PAYMENT',
        'SHIPPING',
      ].includes(currentOrder.status);
      if (!isEligibleStatus || !currentOrder.payment_eligible) {
        throw new AppError(
          400,
          'ORDER_NOT_ELIGIBLE',
          `Đơn hàng chưa thanh toán thành công hoặc chưa đủ điều kiện tạo vận đơn (trạng thái: ${currentOrder.status}).`,
        );
      }

      const inserted = await txOrm
        .insert(shipments)
        .values({
          shipmentCode: `SHP-${randomUUID().slice(0, 8).toUpperCase()}`,
          orderId: currentOrder.order_id,
          carrierCode: params.carrierCode,
          serviceType: params.serviceType ?? `${params.carrierCode} Standard (MVP)`,
          trackingNumber: params.trackingNumber,
          shippingFee: String(params.order.shippingFee),
          status: 'READY_FOR_PICKUP',
          orderStatusBeforeShipping: currentOrder.status,
          estimatedDeliveryAt: params.carrierOrderCreated
            ? params.estimatedDeliveryAt ? new Date(params.estimatedDeliveryAt) : null
            : sql`NOW() + INTERVAL '3 days'`,
          recipientSnapshot: params.order.recipient,
          idempotencyKey: params.idempotencyKey,
        })
        .returning({
          shipment_id: sql<string>`${shipments.shipmentId}::text`,
          uuid: sql<string>`${shipments.uuid}::text`,
        });

      const shipmentId = inserted[0]!.shipment_id;
      await txOrm.insert(shipmentStatusHistory).values({
        shipmentId,
        internalStatus: 'READY_FOR_PICKUP',
        description: params.carrierOrderCreated
          ? 'Vận đơn GHN đã được tạo, chờ bàn giao.'
          : 'Vận đơn MVP đã được tạo, chờ bàn giao.',
        location: 'Kho người bán',
        eventKey: `create:${params.idempotencyKey}`,
        occurredAt: sql`NOW()`,
      });

      await txOrm.execute(sql`
        INSERT INTO public.shipment_items (shipment_id, order_item_id, sku_id, quantity)
        SELECT ${shipmentId}::bigint, oi.order_item_id, oi.sku_id, oi.quantity
        FROM public.order_items oi
        WHERE oi.order_id = ${currentOrder.order_id}::bigint
      `);

      await txOrm.insert(notifications).values({
        userId: currentOrder.buyer_id,
        title: 'Đã chuẩn bị vận đơn',
        content: `Đơn hàng ${currentOrder.order_code} đã được tạo nhãn ${params.trackingNumber}, chờ bàn giao vận chuyển.`,
        notificationType: 'ORDER',
        channel: 'IN_APP',
        createdAt: sql`NOW()`,
      });

      await client.query('COMMIT');
      const shipment = await this.getShipment(params.sellerId, inserted[0]!.uuid);
      if (!shipment) {
        throw new AppError(500, 'SHIPMENT_REFRESH_FAILED', 'Không thể đọc lại vận đơn vừa tạo.');
      }
      return shipment;
    } catch (error) {
      await client.query('ROLLBACK');
      if (error instanceof AppError) throw error;
      throw error;
    } finally {
      client.release();
    }
  }

  async updateStatus(
    sellerId: string,
    shipmentId: string,
    expectedStatus: ShipmentStatus,
    input: UpdateShipmentStatusInput,
  ) {
    const client = await this.pool.connect();
    try {
      const txOrm = createOrm(client);
      await client.query('BEGIN');
      await client.query("SET LOCAL TIME ZONE 'UTC'");

      await txOrm
        .select({ orderId: orders.orderId })
        .from(orders)
        .innerJoin(shipments, eq(shipments.orderId, orders.orderId))
        .where(
          and(
            eq(orders.sellerId, sellerId),
            or(
              sql`${shipments.uuid}::text = ${shipmentId}`,
              sql`${shipments.shipmentId}::text = ${shipmentId}`,
              eq(shipments.shipmentCode, shipmentId),
              eq(shipments.trackingNumber, shipmentId),
            ),
          ),
        )
        .for('update', { of: orders });

      const currentRows = await txOrm
        .select({
          shipment_id: sql<string>`${shipments.shipmentId}::text`,
          uuid: sql<string>`${shipments.uuid}::text`,
          order_id: sql<string>`${shipments.orderId}::text`,
          seller_id: sql<string>`${orders.sellerId}::text`,
          buyer_id: sql<string>`${orders.buyerId}::text`,
          order_code: orders.orderCode,
          status: shipments.status,
          order_status_before_shipping: shipments.orderStatusBeforeShipping,
          tracking_number: shipments.trackingNumber,
        })
        .from(shipments)
        .innerJoin(orders, eq(orders.orderId, shipments.orderId))
        .where(
          or(
            sql`${shipments.uuid}::text = ${shipmentId}`,
            sql`${shipments.shipmentId}::text = ${shipmentId}`,
            eq(shipments.shipmentCode, shipmentId),
            eq(shipments.trackingNumber, shipmentId),
          ),
        )
        .for('update', { of: shipments });

      const row = currentRows[0];
      if (!row) throw new AppError(404, 'SHIPMENT_NOT_FOUND', 'Không tìm thấy vận đơn.');
      if (row.seller_id !== sellerId) {
        throw new AppError(403, 'SHIPPING_FORBIDDEN', 'Bạn không có quyền cập nhật vận đơn này.');
      }

      const replayRows = await txOrm
        .select({ internal_status: shipmentStatusHistory.internalStatus })
        .from(shipmentStatusHistory)
        .where(
          and(
            eq(shipmentStatusHistory.shipmentId, row.shipment_id),
            eq(shipmentStatusHistory.eventKey, input.eventKey),
          ),
        );

      if (replayRows[0]) {
        const replayStatus = normalizeShipmentStatus(replayRows[0].internal_status);
        if (replayStatus !== input.status) {
          throw new AppError(
            409,
            'IDEMPOTENCY_KEY_REUSED',
            'Idempotency-Key đã được dùng cho trạng thái khác.',
          );
        }
        await client.query('COMMIT');
        const unchanged = await this.getShipment(sellerId, row.uuid);
        if (unchanged) return unchanged;
        throw new AppError(404, 'SHIPMENT_NOT_FOUND', 'Không tìm thấy vận đơn.');
      }

      const currentStatus = normalizeShipmentStatus(row.status);
      if (currentStatus !== expectedStatus) {
        throw new AppError(
          409,
          'SHIPMENT_STATE_CHANGED',
          'Vận đơn vừa được cập nhật bởi một yêu cầu khác.',
        );
      }

      await new ShipmentOrderService(new DrizzleShipmentOrderRepository(client),
        new StockReservationService(new StockReservationRepository(client))).apply(
        row.order_id,
        sellerId,
        input.status,
        input.failureReason || input.note,
      );
      if (input.status === 'DELIVERED') {
        await txOrm
          .update(payments)
          .set({
            status: 'SUCCEEDED',
            paidAt: sql`COALESCE(${payments.paidAt}, NOW())`,
            confirmedAt: sql`COALESCE(${payments.confirmedAt}, NOW())`,
            updatedAt: sql`NOW()`,
          })
          .where(
            and(
              eq(payments.orderId, row.order_id),
              eq(payments.paymentMethod, 'COD'),
              eq(payments.status, 'PENDING'),
            ),
          );
        await txOrm
          .update(orders)
          .set({ paidAt: sql`COALESCE(${orders.paidAt}, NOW())`, updatedAt: sql`NOW()` })
          .where(
            and(
              eq(orders.orderId, row.order_id),
              sql`EXISTS (
                SELECT 1 FROM public.payments
                WHERE order_id = ${row.order_id}::bigint
                  AND payment_method = 'COD' AND status = 'SUCCEEDED'
              )`,
            ),
          );
      }

      const failureReason = input.status === 'FAILED' ? input.failureReason || input.note! : null;
      await txOrm
        .update(shipments)
        .set({
          status: input.status,
          failureReason,
          shippedAt:
            input.status === 'PICKED_UP' || input.status === 'IN_TRANSIT'
              ? sql`COALESCE(${shipments.shippedAt}, NOW())`
              : shipments.shippedAt,
          deliveredAt:
            input.status === 'DELIVERED' ? sql`NOW()` : shipments.deliveredAt,
          updatedAt: sql`NOW()`,
        })
        .where(eq(shipments.shipmentId, row.shipment_id));

      await txOrm.insert(shipmentStatusHistory).values({
        shipmentId: row.shipment_id,
        internalStatus: input.status,
        description: input.note || `Trạng thái vận đơn: ${input.status}`,
        location: input.location || null,
        eventKey: input.eventKey,
        occurredAt: sql`NOW()`,
      });

      if (input.status === 'DELIVERED') {
        await txOrm.insert(notifications).values({
          userId: row.buyer_id,
          title: 'Giao hàng thành công',
          content: `Đơn hàng ${row.order_code} đã được giao thành công. Mã vận đơn: ${row.tracking_number}.`,
          notificationType: 'ORDER',
          channel: 'IN_APP',
          createdAt: sql`NOW()`,
        });
      } else if (input.status === 'RETURNED') {
        await txOrm.insert(notifications).values({
          userId: row.buyer_id,
          title: 'Đã hoàn hàng',
          content: `Vận đơn ${row.tracking_number} của đơn hàng ${row.order_code} đã được hoàn về người bán.`,
          notificationType: 'ORDER',
          channel: 'IN_APP',
          createdAt: sql`NOW()`,
        });
      } else if (input.status === 'FAILED') {
        await txOrm.insert(notifications).values({
          userId: row.buyer_id,
          title: 'Giao hàng không thành công',
          content: `Đơn hàng ${row.order_code} giao không thành công: ${input.failureReason || input.note || 'Không rõ lý do'}.`,
          notificationType: 'ORDER',
          channel: 'IN_APP',
          createdAt: sql`NOW()`,
        });
      }

      await client.query('COMMIT');
      const updated = await this.getShipment(sellerId, row.uuid);
      if (!updated) {
        throw new AppError(
          500,
          'SHIPMENT_REFRESH_FAILED',
          'Không thể đọc lại vận đơn sau khi cập nhật.',
        );
      }
      return updated;
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally {
      client.release();
    }
  }
}
