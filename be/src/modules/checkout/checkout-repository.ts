import { AuctionPaymentService } from '../auction/auction-payment-service.js';
import { AuctionPaymentRepository } from '../auction/auction-payment-repository.js';
import { StockReservationService } from '../fulfillment/stock-reservation-service.js';
import { StockReservationRepository } from '../fulfillment/stock-reservation-repository.js';
import type { StockLine } from '../fulfillment/stock-reservation-types.js';
import { createHash } from 'node:crypto';
import type { Pool, PoolClient } from 'pg';
import { AppError } from '../../shared/errors.js';
import { requireDirectSaleEligibility } from '../reputation/seller-selling-policy.js';
import { requireBuyerPurchaseEligibility } from '../reputation/buyer-reputation-policy.js';
import { utcTimestamp } from '../../shared/utc-timestamp.js';
import { parseNumericToNumber } from '../../shared/utils/numeric-parser.js';
import { buyerOrderItemsProjection } from './buyer-order-items.js';
import { listBuyerOrderPage } from './buyer-order-list.js';
import type { BuyerOrderPageQuery } from './checkout-types.js';
import { buyerConfirmedAtSql, buyerOrderRatingJoin, buyerRatingScoreSql, buyerReceiptBlockedSql, confirmBuyerOrderReceipt } from './buyer-order-receipt.js';
import type { CheckoutItemInput, CreateAddressInput, PaymentCallbackInput, ShippingMethod } from './checkout-dto.js';
import type {
  Address,
  CheckoutAddress,
  CheckoutOrder,
  CheckoutRepository as CheckoutRepositoryContract,
  CheckoutResult,
  PricedCheckoutItem,
} from './checkout-types.js';

interface AddressRow {
  address_id: string;
  recipient_name: string;
  phone: string;
  address_line: string;
  ward: string | null;
  district: string | null;
  province: string | null;
  postal_code: string | null;
  country: string | null;
  ghn_province_id: number | null;
  ghn_district_id: number | null;
  ghn_ward_code: string | null;
  is_default: boolean;
  created_at: Date | string;
}

interface PricedItemRow {
  sku_id: string;
  product_id: string;
  seller_id: string;
  product_name: string;
  sku_code: string;
  attributes: Record<string, unknown> | null;
  price: string | number;
  available_quantity: number | string;
  weight_grams: number | string | null;
}

interface OrderRow {
  order_id: string;
  order_code: string;
  status: string;
  payment_status: string;
  payment_id: string;
  payment_method: string;
  shipping_method: ShippingMethod;
  shipment_status?: string | null;
  tracking_number?: string | null;
  estimated_delivery_at?: Date | string | null;
  buyer_confirmed_at?: Date | string | null;
  buyer_receipt_blocked?: boolean;
  buyer_rating_score?: number | null;
  buyer_rating_comment?: string | null;
  buyer_rating_image_ids?: string[] | null;
  created_at: Date | string;
  subtotal: string | number;
  shipping_fee: string | number;
  total_amount: string | number;
  shipping_address_snapshot: CheckoutAddress | string | null;
  items?: CheckoutOrder['items'];
}

function mapAddress(row: AddressRow): Address {
  return {
    addressId: row.address_id,
    recipientName: row.recipient_name,
    phone: row.phone,
    addressLine: row.address_line,
    ward: row.ward ?? '',
    district: row.district ?? '',
    province: row.province ?? '',
    postalCode: row.postal_code ?? '',
    country: row.country ?? 'Vietnam',
    ghnProvinceId: row.ghn_province_id,
    ghnDistrictId: row.ghn_district_id,
    ghnWardCode: row.ghn_ward_code,
    isDefault: row.is_default,
    createdAt: row.created_at instanceof Date ? row.created_at.toISOString() : String(row.created_at),
  };
}

function mapOrder(row: OrderRow): CheckoutOrder {
  let raw: unknown = row.shipping_address_snapshot;
  if (typeof raw === 'string') { try { raw = JSON.parse(raw); } catch { raw = null; } }
  const snapshot = raw && typeof raw === 'object' && !Array.isArray(raw) ? raw as Record<string, unknown> : null;
  const valid = snapshot && ['recipientName','phone','addressLine','province'].every(key => typeof snapshot[key] === 'string' && snapshot[key] !== '');
  const address = valid ? snapshot as unknown as CheckoutAddress : undefined;
  const shippingMethod = snapshot?.shippingMethod === 'GHN' || snapshot?.shippingMethod === 'GHTK' ? snapshot.shippingMethod : row.shipping_method ?? 'GHN';
  return {
    orderId: row.order_id,
    orderCode: row.order_code,
    status: row.status,
    paymentStatus: row.payment_status,
    paymentId: row.payment_id,
    paymentMethod: row.payment_method,
    shippingMethod,
    shipmentStatus: row.shipment_status ?? undefined,
    trackingCode: row.tracking_number ?? undefined,
    estimatedDeliveryDate: row.estimated_delivery_at ? utcTimestamp(row.estimated_delivery_at) : undefined,
    buyerConfirmedAt: row.buyer_confirmed_at ? utcTimestamp(row.buyer_confirmed_at) : undefined,
    buyerReceiptBlocked: row.buyer_receipt_blocked,
    buyerRatingScore: row.buyer_rating_score ?? undefined,
    buyerRatingComment: row.buyer_rating_comment ?? undefined,
    buyerRatingImageIds: row.buyer_rating_image_ids ?? undefined,
    createdAt: row.created_at instanceof Date ? row.created_at.toISOString() : String(row.created_at),
    subtotal: parseNumericToNumber(row.subtotal, 0),
    shippingFee: parseNumericToNumber(row.shipping_fee, 0),
    totalAmount: parseNumericToNumber(row.total_amount, 0),
    shippingAddress: address,
    items: row.items,
  };
}

export class CheckoutRepository implements CheckoutRepositoryContract {
  constructor(private readonly pool: Pool) {}

  confirmReceipt(userId: string, orderId: string) {
    return confirmBuyerOrderReceipt(this.pool, userId, orderId);
  }

  async listAddresses(userId: string): Promise<Address[]> {
    const result = await this.pool.query<AddressRow>(
      `SELECT address_id::text, recipient_name, phone, address_line, ward, district,
              province, postal_code, country, ghn_province_id, ghn_district_id,
              ghn_ward_code, is_default, created_at
       FROM public.user_addresses
       WHERE user_id = $1::bigint
       ORDER BY is_default DESC, created_at DESC, address_id DESC`,
      [userId]
    );
    return result.rows.map(mapAddress);
  }

  async createAddress(userId: string, input: CreateAddressInput): Promise<Address> {
    const client = await this.pool.connect();
    try {
      await client.query('BEGIN');
      await client.query("SET LOCAL TIME ZONE 'UTC'");
      if (input.isDefault) {
        await client.query('UPDATE public.user_addresses SET is_default = false WHERE user_id = $1::bigint', [userId]);
      }
      const inserted = await client.query<AddressRow>(
        `INSERT INTO public.user_addresses
           (user_id, recipient_name, phone, address_line, ward, district, province, postal_code, country,
            ghn_province_id, ghn_district_id, ghn_ward_code, is_default)
         VALUES ($1::bigint, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13)
         RETURNING address_id::text, recipient_name, phone, address_line, ward, district,
                   province, postal_code, country, ghn_province_id, ghn_district_id,
                   ghn_ward_code, is_default, created_at`,
        [userId, input.recipientName, input.phone, input.addressLine, input.ward, input.district,
          input.province, input.postalCode, input.country, input.ghnProvinceId, input.ghnDistrictId,
          input.ghnWardCode, input.isDefault]
      );
      await client.query('COMMIT');
      return mapAddress(inserted.rows[0]!);
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally {
      client.release();
    }
  }

  async updateAddress(userId: string, addressId: string, input: CreateAddressInput): Promise<Address | null> {
    const client = await this.pool.connect();
    try {
      await client.query('BEGIN');
      await client.query("SET LOCAL TIME ZONE 'UTC'");
      const updated = await client.query<AddressRow>(
        `UPDATE public.user_addresses
         SET recipient_name = $3, phone = $4, address_line = $5, ward = $6, district = $7,
             province = $8, postal_code = $9, country = $10, ghn_province_id = $11,
             ghn_district_id = $12, ghn_ward_code = $13, is_default = false
         WHERE user_id = $1::bigint AND address_id = $2::bigint
         RETURNING address_id::text, recipient_name, phone, address_line, ward, district,
                   province, postal_code, country, ghn_province_id, ghn_district_id,
                   ghn_ward_code, is_default, created_at`,
        [userId, addressId, input.recipientName, input.phone, input.addressLine, input.ward, input.district,
          input.province, input.postalCode, input.country, input.ghnProvinceId, input.ghnDistrictId,
          input.ghnWardCode]
      );
      if (updated.rows[0] && input.isDefault) {
        await client.query(
          'UPDATE public.user_addresses SET is_default = false WHERE user_id = $1::bigint AND address_id <> $2::bigint',
          [userId, addressId]
        );
        await client.query(
          'UPDATE public.user_addresses SET is_default = true WHERE user_id = $1::bigint AND address_id = $2::bigint',
          [userId, addressId]
        );
        updated.rows[0].is_default = true;
      }
      await client.query('COMMIT');
      return updated.rows[0] ? mapAddress(updated.rows[0]) : null;
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally {
      client.release();
    }
  }

  async deleteAddress(userId: string, addressId: string): Promise<boolean> {
    const result = await this.pool.query(
      'DELETE FROM public.user_addresses WHERE user_id = $1::bigint AND address_id = $2::bigint',
      [userId, addressId]
    );
    return result.rowCount === 1;
  }

  async getPricedItems(items: CheckoutItemInput[]): Promise<PricedCheckoutItem[]> {
    const ids = items.map(item => item.skuId);
    const result = await this.pool.query<PricedItemRow>(
      `SELECT ps.sku_id::text, p.product_id::text, p.seller_id::text, p.product_name,
              ps.sku_code, ps.attributes, ps.price::text AS price,
              COALESCE(NULLIF(ps.weight_grams, 0), NULLIF(p.weight_grams, 0), 500) AS weight_grams,
              COALESCE((SELECT SUM(i.available_quantity)
                        FROM public.inventory i WHERE i.sku_id = ps.sku_id), 0)::text AS available_quantity
       FROM public.product_skus ps
       JOIN public.products p ON p.product_id = ps.product_id
       WHERE ps.sku_id = ANY($1::bigint[])
         AND ps.status = 'ACTIVE' AND p.status = 'ACTIVE' AND p.deleted_at IS NULL
       ORDER BY ps.sku_id`,
      [ids]
    );
    await requireDirectSaleEligibility(this.pool, result.rows.map(row => row.seller_id), 'checkout');
    const bySku = new Map(result.rows.map(row => [row.sku_id, row]));
    return items.flatMap(item => {
      const row = bySku.get(item.skuId);
      if (!row) return [];
      return [{
        ...item,
        productId: row.product_id,
        sellerId: row.seller_id,
        productName: row.product_name,
        skuCode: row.sku_code,
        attributes: row.attributes,
        unitPrice: parseNumericToNumber(row.price, 0),
        availableQuantity: parseNumericToNumber(row.available_quantity, 0),
        weightGrams: parseNumericToNumber(row.weight_grams, 500),
      }];
    });
  }

  async getAddress(userId: string, addressId: string): Promise<CheckoutAddress | null> {
    const result = await this.pool.query<{
      address_id: string; recipient_name: string; phone: string; address_line: string;
      ward: string | null; district: string | null; province: string | null;
      postal_code: string | null; country: string | null;
      ghn_province_id: number | null; ghn_district_id: number | null; ghn_ward_code: string | null;
    }>(
      `SELECT address_id::text, recipient_name, phone, address_line, ward, district, province,
              postal_code, country, ghn_province_id, ghn_district_id, ghn_ward_code
       FROM public.user_addresses WHERE user_id = $1::bigint AND address_id = $2::bigint`,
      [userId, addressId]
    );
    const row = result.rows[0];
    return row ? {
      addressId: row.address_id,
      recipientName: row.recipient_name,
      phone: row.phone,
      addressLine: row.address_line,
      ward: row.ward ?? '',
      district: row.district ?? '',
      province: row.province ?? '',
      postalCode: row.postal_code ?? '',
      country: row.country ?? 'Vietnam',
      ghnProvinceId: row.ghn_province_id,
      ghnDistrictId: row.ghn_district_id,
      ghnWardCode: row.ghn_ward_code,
    } : null;
  }

  calculateShippingFee(items: PricedCheckoutItem[], shippingMethod: ShippingMethod): number {
    if (items.length === 0) return 0;
    return shippingMethod === 'GHN' ? 30000 : 0;
  }

  async findOrdersByIdempotencyKey(userId: string, idempotencyKey: string): Promise<CheckoutResult | null> {
    const result = await this.pool.query<OrderRow>(
      `SELECT o.order_id::text, o.order_code, o.status, pay.status AS payment_status,
              pay.payment_id::text, pay.payment_method, o.subtotal::text, o.shipping_fee::text,
              o.total_amount::text, 'GHN'::text AS shipping_method,
              o.shipping_address_snapshot, o.created_at AT TIME ZONE 'UTC' AS created_at,
              ${buyerConfirmedAtSql} AS buyer_confirmed_at, ${buyerRatingScoreSql} AS buyer_rating_score
       FROM public.orders o JOIN public.payments pay ON pay.order_id = o.order_id
       WHERE o.buyer_id = $1::bigint AND o.idempotency_key = $2
       ORDER BY o.order_id, pay.payment_id`,
      [userId, idempotencyKey]
    );
    return result.rows.length ? { orders: result.rows.map(mapOrder), status: 'PENDING_PAYMENT' } : null;
  }

  async createOrders(
    userId: string,
    idempotencyKey: string,
    paymentMethod: string,
    shippingMethod: ShippingMethod,
    address: CheckoutAddress,
    items: PricedCheckoutItem[],
    checkoutShippingFee?: number
  ): Promise<CheckoutResult> {
    const client = await this.pool.connect();
    try {
      await client.query('BEGIN');
      await client.query("SET LOCAL TIME ZONE 'UTC'");
      await client.query('SELECT pg_advisory_xact_lock(hashtextextended($1, 0))', [`${userId}:${idempotencyKey}`]);
      const existing = await this.findByIdempotencyKey(client, userId, idempotencyKey);
      if (existing.length) {
        await client.query('COMMIT');
        return { orders: existing, status: 'PENDING_PAYMENT' };
      }

      await requireBuyerPurchaseEligibility(client, userId);
      await requireDirectSaleEligibility(client, items.map(item => item.sellerId), 'checkout', true);
      await client.query('SELECT product_id FROM products WHERE product_id=ANY($1::bigint[]) ORDER BY product_id FOR SHARE', [items.map(item => item.productId)]);
      const liveItemsResult = await client.query<PricedItemRow>(
        `SELECT ps.sku_id::text, p.product_id::text, p.seller_id::text, p.product_name,
                ps.sku_code, ps.attributes, ps.price::text AS price,
                COALESCE(NULLIF(ps.weight_grams, 0), NULLIF(p.weight_grams, 0), 500) AS weight_grams,
                COALESCE((SELECT SUM(i.available_quantity)
                          FROM public.inventory i WHERE i.sku_id = ps.sku_id), 0)::text AS available_quantity
         FROM public.product_skus ps
         JOIN public.products p ON p.product_id = ps.product_id
         WHERE ps.sku_id = ANY($1::bigint[])
           AND ps.status = 'ACTIVE' AND p.status = 'ACTIVE' AND p.deleted_at IS NULL
         ORDER BY ps.sku_id
         FOR UPDATE OF ps`,
        [items.map(item => item.skuId)]
      );
      const liveBySku = new Map(liveItemsResult.rows.map(row => [row.sku_id, row]));
      const liveItems: PricedCheckoutItem[] = items.map(item => {
        const row = liveBySku.get(item.skuId);
        if (!row || row.seller_id !== item.sellerId) {
          throw new AppError(409, 'CHECKOUT_ITEM_INVALID', 'Một hoặc nhiều sản phẩm không còn khả dụng.');
        }
        const availableQuantity = parseNumericToNumber(row.available_quantity, 0);
        if (availableQuantity < item.quantity) {
          throw new AppError(409, 'INSUFFICIENT_STOCK', `Sản phẩm ${row.product_name} không đủ tồn kho.`);
        }
        const unitPrice = parseNumericToNumber(row.price, 0);
        if (unitPrice < 0) throw new AppError(409, 'CHECKOUT_PRICE_INVALID', 'Giá sản phẩm không hợp lệ.');
        return {
          ...item,
          productId: row.product_id,
          sellerId: row.seller_id,
          productName: row.product_name,
          skuCode: row.sku_code,
          attributes: row.attributes,
          unitPrice,
          availableQuantity,
          weightGrams: parseNumericToNumber(row.weight_grams, 500),
        };
      });

      const groups = new Map<string, PricedCheckoutItem[]>();
      for (const item of liveItems) {
        const group = groups.get(item.sellerId) ?? [];
        group.push(item);
        groups.set(item.sellerId, group);
      }

      const orders: CheckoutOrder[] = [];
      let shippingFeeAssigned = false;
      for (const [sellerId, group] of groups) {
        const subtotal = group.reduce((sum, item) => sum + item.unitPrice * item.quantity, 0);
        const shippingFee = shippingFeeAssigned ? 0 : (checkoutShippingFee ?? (shippingMethod === 'GHN' ? 30000 : 0));
        shippingFeeAssigned = true;
        const total = subtotal + shippingFee;
        const orderCode = `NX-${createHash('sha256').update(`${userId}:${idempotencyKey}:${sellerId}`).digest('hex').slice(0, 20).toUpperCase()}`;
        const insertedOrder = await client.query<{ order_id: string; created_at: Date | string }>(
          `INSERT INTO public.orders
             (order_code, buyer_id, seller_id, shipping_method, source_type, status, currency, subtotal, discount_amount,
              tax_amount, shipping_fee, total_amount, shipping_recipient, shipping_phone,
              shipping_address_snapshot, idempotency_key, created_at, updated_at)
           VALUES ($1, $2::bigint, $3::bigint, $4, 'CART', 'PENDING_PAYMENT', 'VND', $5, 0, 0, $6, $7,
                   $8, $9, $10::jsonb, $11, NOW(), NOW())
           RETURNING order_id::text, created_at AT TIME ZONE 'UTC' AS created_at`,
          [orderCode, userId, sellerId, shippingMethod, subtotal, shippingFee, total, address.recipientName,
            address.phone, JSON.stringify({ ...address, shippingMethod }), idempotencyKey]
        );
        const orderId = insertedOrder.rows[0]!.order_id;
        await client.query(
          `INSERT INTO public.notifications (user_id, title, content, notification_type, channel, created_at)
           VALUES ($1::bigint, $2, $3, $4, 'IN_APP', NOW())`,
          [userId, 'Đặt hàng thành công', `Đơn hàng ${orderCode} đã được tạo.`, 'ORDER']
        );
        const stockLines: StockLine[] = [];
        for (const item of group) {
          const orderItem = await client.query<{ id: string }>(
            `INSERT INTO public.order_items
               (order_id, product_id, sku_id, product_name_snapshot, sku_code_snapshot,
                attributes_snapshot, unit_price, quantity, line_subtotal)
             VALUES ($1::bigint, $2::bigint, $3::bigint, $4, $5, $6::jsonb, $7, $8, $9) RETURNING order_item_id::text AS id`,
            [orderId, item.productId, item.skuId, item.productName, item.skuCode,
              JSON.stringify(item.attributes), item.unitPrice, item.quantity, item.unitPrice * item.quantity]
          );
          stockLines.push({ skuId: item.skuId, quantity: item.quantity, orderItemId: orderItem.rows[0]!.id });
        }
        await new StockReservationService(new StockReservationRepository(client)).reserve({ type: 'ORDER', id: orderId }, stockLines, { confirmed: paymentMethod === 'COD' });
        await client.query(
          `INSERT INTO public.order_status_history
             (order_id, changed_by, old_status, new_status, note, created_at)
           VALUES ($1::bigint, $2::bigint, NULL, 'PENDING_PAYMENT', 'Buyer created checkout order', NOW())`,
          [orderId, userId]
        );
        const payment = await client.query<{ payment_id: string; status: string }>(
          `INSERT INTO public.payments
             (order_id, user_id, provider, payment_method, amount, currency, status, idempotency_key,
              initiated_at, updated_at)
           VALUES ($1::bigint, $2::bigint, $3, $4, $5, 'VND', 'PENDING', $6, NOW(), NOW())
           RETURNING payment_id::text, status`,
          [orderId, userId, paymentMethod, paymentMethod, total, `${idempotencyKey}:${sellerId}`]
        );
        if (paymentMethod === 'COD') {
          await client.query("UPDATE orders SET status='PROCESSING' WHERE order_id=$1::bigint", [orderId]);
          await client.query("INSERT INTO order_status_history(order_id,old_status,new_status,changed_by,note) VALUES($1::bigint,'PENDING_PAYMENT','PROCESSING',$2::bigint,'COD order confirmed; payment collected on delivery')", [orderId,userId]);
        }
        orders.push({
          orderId,
          orderCode,
          status: paymentMethod === 'COD' ? 'PROCESSING' : 'PENDING_PAYMENT',
          paymentStatus: payment.rows[0]!.status,
          paymentId: payment.rows[0]!.payment_id,
          paymentMethod,
          shippingMethod,
          createdAt: insertedOrder.rows[0]!.created_at instanceof Date
            ? insertedOrder.rows[0]!.created_at.toISOString()
            : String(insertedOrder.rows[0]!.created_at),
          subtotal,
          shippingFee,
          totalAmount: total,
        });
      }
      await client.query('COMMIT');
      return { orders, status: 'PENDING_PAYMENT' };
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally {
      client.release();
    }
  }

  async getOrder(userId: string, orderId: string): Promise<CheckoutOrder | null> {
    const result = await this.pool.query<OrderRow>(
      `SELECT o.order_id::text, o.order_code, o.status,
              COALESCE(pay.status, 'NOT_STARTED') AS payment_status,
              COALESCE(pay.payment_id::text, '') AS payment_id,
              COALESCE(pay.payment_method, 'NOT_SELECTED') AS payment_method,
              o.subtotal::text, o.shipping_fee::text,
              o.total_amount::text, 'GHN'::text AS shipping_method,
              shipment.status AS shipment_status, shipment.tracking_number, shipment.estimated_delivery_at,
              o.shipping_address_snapshot, o.created_at AT TIME ZONE 'UTC' AS created_at
       FROM public.orders o
       LEFT JOIN LATERAL (
         SELECT payment_id, payment_method, status FROM public.payments
         WHERE order_id = o.order_id ORDER BY payment_id DESC LIMIT 1
       ) pay ON true
       LEFT JOIN LATERAL (
         SELECT status, tracking_number, estimated_delivery_at FROM public.shipments s
         WHERE s.order_id = o.order_id AND s.status <> 'CANCELLED'
         ORDER BY s.shipment_id DESC LIMIT 1
       ) shipment ON true
       WHERE o.buyer_id = $1::bigint AND o.order_id = $2::bigint
       LIMIT 1`,
      [userId, orderId]
    );
    return result.rows[0] ? mapOrder(result.rows[0]) : null;
  }

  listOrderPage(userId: string, query: BuyerOrderPageQuery) {
    return listBuyerOrderPage(this.pool, userId, query, ids => this.listOrders(userId, ids));
  }

  async listOrders(userId: string, orderIds?: string[]): Promise<CheckoutOrder[]> {
    const result = await this.pool.query<OrderRow>(
      `SELECT o.order_id::text, o.order_code, o.status,
              COALESCE(pay.status, 'NOT_STARTED') AS payment_status,
              COALESCE(pay.payment_id::text, '') AS payment_id,
              COALESCE(pay.payment_method, 'NOT_SELECTED') AS payment_method,
              o.subtotal::text, o.shipping_fee::text,
              o.total_amount::text, 'GHN'::text AS shipping_method,
              shipment.status AS shipment_status, shipment.tracking_number, shipment.estimated_delivery_at,
              o.shipping_address_snapshot, o.created_at AT TIME ZONE 'UTC' AS created_at,
              ${buyerOrderItemsProjection},
              ${buyerConfirmedAtSql} AS buyer_confirmed_at,
              ${buyerReceiptBlockedSql} AS buyer_receipt_blocked,
              buyer_rating.buyer_rating_score, buyer_rating.buyer_rating_comment, buyer_rating.buyer_rating_image_ids
       FROM public.orders o
       ${buyerOrderRatingJoin}
       LEFT JOIN LATERAL (
         SELECT payment_id, payment_method, status
         FROM public.payments
         WHERE order_id = o.order_id
         ORDER BY payment_id DESC
         LIMIT 1
       ) pay ON true
       LEFT JOIN LATERAL (
         SELECT status, tracking_number, estimated_delivery_at FROM public.shipments s
         WHERE s.order_id = o.order_id AND s.status <> 'CANCELLED'
         ORDER BY s.shipment_id DESC LIMIT 1
       ) shipment ON true
       WHERE o.buyer_id = $1::bigint
         ${orderIds ? 'AND o.order_id = ANY($2::bigint[])' : ''}
       ORDER BY o.created_at DESC, o.order_id DESC`,
      orderIds ? [userId, orderIds] : [userId]
    );
    return result.rows.map(mapOrder);
  }

  async hasCompletedPurchase(buyerId: string, orderId: string, productId: string): Promise<boolean> {
    const result = await this.pool.query<{ eligible: boolean }>(
      `SELECT EXISTS (
         SELECT 1
         FROM public.orders o
         JOIN public.order_items oi ON oi.order_id = o.order_id
         JOIN public.products p ON p.product_id = oi.product_id
         WHERE o.buyer_id = $1::bigint
           AND o.order_id = $2::bigint
           AND o.status = 'COMPLETED'
           AND p.status = 'ACTIVE'
           AND p.deleted_at IS NULL
           AND (p.uuid::text = $3 OR p.product_id::text = $3)
       ) AS eligible`,
      [buyerId, orderId, productId],
    );
    return result.rows[0]?.eligible === true;
  }

  async applyPaymentCallback(input: PaymentCallbackInput): Promise<void> {
    const client = await this.pool.connect();
    try {
      await client.query('BEGIN');
      await client.query("SET LOCAL TIME ZONE 'UTC'");
      await client.query('SELECT pg_advisory_xact_lock(hashtextextended($1,0))', [`payment-callback:${input.provider}:${input.eventId}`]);
      const seen = await client.query('SELECT callback_id FROM payment_callbacks WHERE provider=$1 AND provider_event_id=$2', [input.provider,input.eventId]);
      if (seen.rowCount) { await client.query('COMMIT'); return; }
      // Match cancellation/expiry/dispatch lock order: order, payment, settlement, stock.
      await client.query('SELECT order_id FROM orders WHERE order_id=$1::bigint FOR UPDATE', [input.orderId]);
      const payment = await client.query<{
        order_id: string; buyer_id: string; provider: string; status: string; order_status: string; source_type: string;
      }>(
        `SELECT pay.order_id::text, o.buyer_id::text, pay.provider, pay.status,
                o.status AS order_status, o.source_type
         FROM public.payments pay
         JOIN public.orders o ON o.order_id = pay.order_id
         WHERE pay.payment_id = $1::bigint
         FOR UPDATE OF pay, o`,
        [input.paymentId]
      );
      const current = payment.rows[0];
      if (!current || current.order_id !== input.orderId || current.provider !== input.provider) {
        throw new AppError(404, 'PAYMENT_NOT_FOUND', 'Không tìm thấy giao dịch thanh toán.');
      }
      const paymentStatus = input.status === 'SUCCEEDED' ? 'SUCCEEDED' : 'FAILED';
      const auctionPayment = new AuctionPaymentService(new AuctionPaymentRepository(client));
      await auctionPayment.lockOrder(input.orderId);
      const stock = new StockReservationService(new StockReservationRepository(client));
      let canApply = current.status === 'PENDING' && current.order_status === 'PENDING_PAYMENT';
      let review = false;
      if (input.status === 'SUCCEEDED' && canApply) {
        try { await stock.confirm({ type: 'ORDER', id: input.orderId }); }
        catch (error) {
          if (!(error instanceof AppError) || error.code !== 'STOCK_HOLD_EXPIRED') throw error;
          review = true; canApply = false;
        }
      } else if (input.status === 'SUCCEEDED' && ['CANCELLED','EXPIRED','PAYMENT_FAILED'].includes(current.order_status)) review = true;
      const processingStatus = review ? 'REVIEW_REQUIRED' : canApply ? 'PROCESSED' : 'IGNORED';
      const callback = await client.query(
        `INSERT INTO public.payment_callbacks
           (payment_id, provider, provider_event_id, event_type, payload_sanitized,
            signature_valid, processing_status, error_message, received_at, processed_at)
         VALUES ($1::bigint, $2, $3, $4, $5::jsonb, true, $6, $7, NOW(), NOW())
         ON CONFLICT (provider, provider_event_id) DO NOTHING
         RETURNING callback_id`,
        [input.paymentId, input.provider, input.eventId, input.status,
          JSON.stringify({
            eventId: input.eventId,
            paymentId: input.paymentId,
            orderId: input.orderId,
            provider: input.provider,
            status: input.status,
            providerReference: input.providerReference,
            errorCode: input.errorCode,
          }),
          processingStatus, review ? 'STOCK_HOLD_EXPIRED_OR_ORDER_CLOSED' : input.errorCode ?? null]
      );
      if (callback.rowCount === 0) {
        await client.query('ROLLBACK');
        return;
      }
      if (review) {
        await stock.release({ type: 'ORDER', id: input.orderId }, true);
        await client.query("UPDATE payments SET status='SUCCEEDED',confirmed_at=CURRENT_TIMESTAMP,updated_at=CURRENT_TIMESTAMP WHERE payment_id=$1::bigint", [input.paymentId]);
        await client.query("UPDATE orders SET status='PAYMENT_REVIEW',updated_at=CURRENT_TIMESTAMP WHERE order_id=$1::bigint", [input.orderId]);
        await client.query("INSERT INTO order_status_history(order_id,old_status,new_status,note) VALUES($1::bigint,$2,'PAYMENT_REVIEW','Payment received after inventory hold expired; manual reconciliation required')", [input.orderId,current.order_status]);
      }
      if (canApply) {
        if (input.status === 'FAILED') await stock.release({ type: 'ORDER', id: input.orderId });
        else await auctionPayment.paid(input.orderId);
        await client.query(
          `UPDATE public.payments SET status = $2, provider_payment_id = $3,
             confirmed_at = CASE WHEN $2 = 'SUCCEEDED' THEN NOW() ELSE confirmed_at END,
             paid_at = CASE WHEN $2 = 'SUCCEEDED' THEN NOW() ELSE paid_at END, updated_at = NOW()
           WHERE payment_id = $1::bigint`,
          [input.paymentId, paymentStatus, input.providerReference ?? null]
        );
        await client.query(
          `UPDATE public.orders SET status = $2,
             paid_at = CASE WHEN $2 = 'PAID' THEN NOW() ELSE paid_at END, updated_at = NOW()
           WHERE order_id = $1::bigint`,
          [input.orderId, input.status === 'SUCCEEDED' ? 'PAID' : 'PAYMENT_FAILED']
        );
        await client.query(
          `INSERT INTO public.order_status_history (order_id, old_status, new_status, note, created_at)
           VALUES ($1::bigint, 'PENDING_PAYMENT', $2, $3, NOW())`,
          [input.orderId, input.status === 'SUCCEEDED' ? 'PAID' : 'PAYMENT_FAILED',
            input.errorCode ? `Payment provider callback: ${input.errorCode}` : 'Payment provider callback']
        );
        if (input.status === 'SUCCEEDED') {
          if (current.source_type === 'CART') {
            await client.query(
              'SELECT pg_advisory_xact_lock(hashtextextended($1, 0))',
              [`nexus:cart:user:${current.buyer_id}`],
            );
            await client.query(
              `WITH deleted AS (
                 DELETE FROM public.cart_items ci
                 USING public.carts c
                 WHERE ci.cart_id = c.cart_id
                   AND c.user_id = $1::bigint
                   AND c.status = 'ACTIVE'
                   AND ci.sku_id IN (
                     SELECT oi.sku_id FROM public.order_items oi
                     WHERE oi.order_id = $2::bigint AND oi.sku_id IS NOT NULL
                   )
                 RETURNING ci.cart_id
               )
               UPDATE public.carts c
               SET updated_at = GREATEST(clock_timestamp() AT TIME ZONE 'UTC', c.updated_at + interval '1 microsecond')
               WHERE c.cart_id IN (SELECT DISTINCT cart_id FROM deleted)`,
              [current.buyer_id, input.orderId],
            );
          }
          await client.query(
            `INSERT INTO public.notifications
               (user_id, title, content, notification_type, channel, status, related_entity_type, related_entity_id, created_at)
             VALUES ($1::bigint, 'Thanh toán thành công', $2, 'PAYMENT_SUCCESS', 'IN_APP', 'SENT', 'ORDER', $3::bigint, NOW())`,
            [current.buyer_id, `Thanh toán đơn hàng #${input.orderId} thành công.`, input.orderId],
          );
        }
      }
      await client.query('COMMIT');
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally {
      client.release();
    }
  }

  private async findByIdempotencyKey(client: PoolClient, userId: string, key: string): Promise<CheckoutOrder[]> {
    const result = await client.query<OrderRow>(
      `SELECT o.order_id::text, o.order_code, o.status, pay.status AS payment_status,
              pay.payment_id::text, pay.payment_method, o.subtotal::text, o.shipping_fee::text,
              o.total_amount::text, 'GHN'::text AS shipping_method,
              o.shipping_address_snapshot,o.created_at AT TIME ZONE 'UTC' AS created_at
       FROM public.orders o JOIN public.payments pay ON pay.order_id = o.order_id
       WHERE o.buyer_id = $1::bigint AND o.idempotency_key = $2
       ORDER BY o.order_id, pay.payment_id`,
      [userId, key]
    );
    return result.rows.map(mapOrder);
  }
}
