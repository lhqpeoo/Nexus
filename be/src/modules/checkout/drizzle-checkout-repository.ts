import { and, asc, desc, eq, inArray, isNull, ne, or, sql } from 'drizzle-orm';
import { createHash } from 'node:crypto';
import type { Pool, PoolClient } from 'pg';
import { createOrm, type OrmDatabase } from '../../db/orm.js';
import {
  notifications,
  orderItems,
  orders,
  orderStatusHistory,
  paymentCallbacks,
  payments,
  products,
  productSkus,
  userAddresses,
} from '../../db/schema.js';
import { AppError } from '../../shared/errors.js';
import { requireDirectSaleEligibility } from '../reputation/seller-selling-policy.js';
import { requireBuyerPurchaseEligibility } from '../reputation/buyer-reputation-policy.js';
import { utcTimestamp } from '../../shared/utc-timestamp.js';
import { parseNumericToNumber } from '../../shared/utils/numeric-parser.js';
import { AuctionPaymentService } from '../auction/auction-payment-service.js';
import { DrizzleAuctionPaymentRepository } from '../auction/drizzle-auction-payment-repository.js';
import { DrizzleStockReservationRepository } from '../fulfillment/drizzle-stock-reservation-repository.js';
import { buyerOrderItemsProjection } from './buyer-order-items.js';
import { listBuyerOrderPage } from './buyer-order-list.js';
import type { BuyerOrderPageQuery } from './checkout-types.js';
import { buyerConfirmedAtSql, buyerOrderRatingJoin, buyerRatingScoreSql, buyerReceiptBlockedSql, confirmBuyerOrderReceipt } from './buyer-order-receipt.js';
import { StockReservationService } from '../fulfillment/stock-reservation-service.js';
import type { StockLine } from '../fulfillment/stock-reservation-types.js';
import type {
  CheckoutItemInput,
  CreateAddressInput,
  PaymentCallbackInput,
  ShippingMethod,
} from './checkout-dto.js';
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
    createdAt: utcTimestamp(row.created_at),
  };
}

function mapOrder(row: OrderRow): CheckoutOrder {
  let raw: unknown = row.shipping_address_snapshot;
  if (typeof raw === 'string') {
    try {
      raw = JSON.parse(raw);
    } catch {
      raw = null;
    }
  }
  const snapshot =
    raw && typeof raw === 'object' && !Array.isArray(raw)
      ? (raw as Record<string, unknown>)
      : null;
  const valid =
    snapshot &&
    ['recipientName', 'phone', 'addressLine', 'province'].every(
      (key) => typeof snapshot[key] === 'string' && snapshot[key] !== '',
    );
  const address = valid ? (snapshot as unknown as CheckoutAddress) : undefined;
  const shippingMethod =
    snapshot?.shippingMethod === 'GHN' || snapshot?.shippingMethod === 'GHTK'
      ? snapshot.shippingMethod
      : (row.shipping_method ?? 'GHN');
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
    createdAt: utcTimestamp(row.created_at),
    subtotal: parseNumericToNumber(row.subtotal, 0),
    shippingFee: parseNumericToNumber(row.shipping_fee, 0),
    totalAmount: parseNumericToNumber(row.total_amount, 0),
    shippingAddress: address,
    items: row.items,
  };
}

function selectAddressColumns() {
  return {
    address_id: sql<string>`${userAddresses.addressId}::text`,
    recipient_name: userAddresses.recipientName,
    phone: userAddresses.phone,
    address_line: userAddresses.addressLine,
    ward: userAddresses.ward,
    district: userAddresses.district,
    province: userAddresses.province,
    postal_code: userAddresses.postalCode,
    country: userAddresses.country,
    ghn_province_id: userAddresses.ghnProvinceId,
    ghn_district_id: userAddresses.ghnDistrictId,
    ghn_ward_code: userAddresses.ghnWardCode,
    is_default: userAddresses.isDefault,
    created_at: userAddresses.createdAt,
  };
}

export class DrizzleCheckoutRepository implements CheckoutRepositoryContract {
  private readonly orm: OrmDatabase;

  constructor(private readonly pool: Pool) {
    this.orm = createOrm(pool);
  }

  confirmReceipt(userId: string, orderId: string) {
    return confirmBuyerOrderReceipt(this.pool, userId, orderId);
  }

  async listAddresses(userId: string): Promise<Address[]> {
    const rows = await this.orm
      .select(selectAddressColumns())
      .from(userAddresses)
      .where(eq(userAddresses.userId, userId))
      .orderBy(
        desc(userAddresses.isDefault),
        desc(userAddresses.createdAt),
        desc(userAddresses.addressId),
      );
    return rows.map(mapAddress);
  }

  async createAddress(userId: string, input: CreateAddressInput): Promise<Address> {
    const client = await this.pool.connect();
    try {
      const txOrm = createOrm(client);
      await client.query('BEGIN');
      await client.query("SET LOCAL TIME ZONE 'UTC'");
      if (input.isDefault) {
        await txOrm
          .update(userAddresses)
          .set({ isDefault: false })
          .where(eq(userAddresses.userId, userId));
      }
      const inserted = await txOrm
        .insert(userAddresses)
        .values({
          userId,
          recipientName: input.recipientName,
          phone: input.phone,
          addressLine: input.addressLine,
          ward: input.ward,
          district: input.district,
          province: input.province,
          postalCode: input.postalCode,
          country: input.country,
          ghnProvinceId: input.ghnProvinceId,
          ghnDistrictId: input.ghnDistrictId,
          ghnWardCode: input.ghnWardCode,
          isDefault: input.isDefault,
        })
        .returning(selectAddressColumns());
      await client.query('COMMIT');
      return mapAddress(inserted[0]!);
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally {
      client.release();
    }
  }

  async updateAddress(
    userId: string,
    addressId: string,
    input: CreateAddressInput,
  ): Promise<Address | null> {
    const client = await this.pool.connect();
    try {
      const txOrm = createOrm(client);
      await client.query('BEGIN');
      await client.query("SET LOCAL TIME ZONE 'UTC'");
      const updated = await txOrm
        .update(userAddresses)
        .set({
          recipientName: input.recipientName,
          phone: input.phone,
          addressLine: input.addressLine,
          ward: input.ward,
          district: input.district,
          province: input.province,
          postalCode: input.postalCode,
          country: input.country,
          ghnProvinceId: input.ghnProvinceId,
          ghnDistrictId: input.ghnDistrictId,
          ghnWardCode: input.ghnWardCode,
          isDefault: false,
        })
        .where(and(eq(userAddresses.userId, userId), eq(userAddresses.addressId, addressId)))
        .returning(selectAddressColumns());

      if (updated[0] && input.isDefault) {
        await txOrm
          .update(userAddresses)
          .set({ isDefault: false })
          .where(and(eq(userAddresses.userId, userId), ne(userAddresses.addressId, addressId)));
        await txOrm
          .update(userAddresses)
          .set({ isDefault: true })
          .where(and(eq(userAddresses.userId, userId), eq(userAddresses.addressId, addressId)));
        updated[0].is_default = true;
      }
      await client.query('COMMIT');
      return updated[0] ? mapAddress(updated[0]) : null;
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally {
      client.release();
    }
  }

  async deleteAddress(userId: string, addressId: string): Promise<boolean> {
    const deleted = await this.orm
      .delete(userAddresses)
      .where(and(eq(userAddresses.userId, userId), eq(userAddresses.addressId, addressId)))
      .returning({ id: userAddresses.addressId });
    return deleted.length === 1;
  }

  async getPricedItems(items: CheckoutItemInput[]): Promise<PricedCheckoutItem[]> {
    const ids = items.map((item) => item.skuId);
    if (ids.length === 0) return [];
    const rows = await this.orm
      .select({
        sku_id: sql<string>`${productSkus.skuId}::text`,
        product_id: sql<string>`${products.productId}::text`,
        seller_id: sql<string>`${products.sellerId}::text`,
        product_name: products.productName,
        sku_code: productSkus.skuCode,
        attributes: productSkus.attributes,
        price: sql<string>`${productSkus.price}::text`,
        weight_grams: sql<number>`COALESCE(NULLIF(${productSkus.weightGrams}, 0), NULLIF(${products.weightGrams}, 0), 500)`,
        available_quantity: sql<string>`COALESCE((
          SELECT SUM(i.available_quantity)
          FROM public.inventory i
          WHERE i.sku_id = ${productSkus.skuId}
        ), 0)::text`,
      })
      .from(productSkus)
      .innerJoin(products, eq(products.productId, productSkus.productId))
      .where(
        and(
          inArray(productSkus.skuId, ids),
          eq(productSkus.status, 'ACTIVE'),
          eq(products.status, 'ACTIVE'),
          isNull(products.deletedAt),
        ),
      )
      .orderBy(asc(productSkus.skuId));

    await requireDirectSaleEligibility(this.pool, rows.map(row => row.seller_id), 'checkout');
    const bySku = new Map(rows.map((row) => [row.sku_id, row]));
    return items.flatMap((item) => {
      const row = bySku.get(item.skuId);
      if (!row) return [];
      return [
        {
          ...item,
          productId: row.product_id,
          sellerId: row.seller_id,
          productName: row.product_name,
          skuCode: row.sku_code,
          attributes: (row.attributes as Record<string, unknown> | null) ?? null,
          unitPrice: parseNumericToNumber(row.price, 0),
          availableQuantity: parseNumericToNumber(row.available_quantity, 0),
          weightGrams: parseNumericToNumber(row.weight_grams, 500),
        },
      ];
    });
  }

  async getAddress(userId: string, addressId: string): Promise<CheckoutAddress | null> {
    const rows = await this.orm
      .select({
        address_id: sql<string>`${userAddresses.addressId}::text`,
        recipient_name: userAddresses.recipientName,
        phone: userAddresses.phone,
        address_line: userAddresses.addressLine,
        ward: userAddresses.ward,
        district: userAddresses.district,
        province: userAddresses.province,
        postal_code: userAddresses.postalCode,
        country: userAddresses.country,
        ghn_province_id: userAddresses.ghnProvinceId,
        ghn_district_id: userAddresses.ghnDistrictId,
        ghn_ward_code: userAddresses.ghnWardCode,
      })
      .from(userAddresses)
      .where(and(eq(userAddresses.userId, userId), eq(userAddresses.addressId, addressId)));
    const row = rows[0];
    return row
      ? {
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
        }
      : null;
  }

  calculateShippingFee(items: PricedCheckoutItem[], shippingMethod: ShippingMethod): number {
    if (items.length === 0) return 0;
    return shippingMethod === 'GHN' ? 30000 : 0;
  }

  async findOrdersByIdempotencyKey(
    userId: string,
    idempotencyKey: string,
  ): Promise<CheckoutResult | null> {
    const rows = await this.findByIdempotencyKey(this.orm, userId, idempotencyKey);
    return rows.length ? { orders: rows, status: 'PENDING_PAYMENT' } : null;
  }

  async createOrders(
    userId: string,
    idempotencyKey: string,
    paymentMethod: string,
    shippingMethod: ShippingMethod,
    address: CheckoutAddress,
    items: PricedCheckoutItem[],
    checkoutShippingFee?: number,
  ): Promise<CheckoutResult> {
    const client = await this.pool.connect();
    try {
      const txOrm = createOrm(client);
      await client.query('BEGIN');
      await client.query("SET LOCAL TIME ZONE 'UTC'");
      await txOrm.execute(
        sql`SELECT pg_advisory_xact_lock(hashtextextended(${`${userId}:${idempotencyKey}`}, 0))`,
      );
      const existing = await this.findByIdempotencyKey(txOrm, userId, idempotencyKey);
      if (existing.length) {
        await client.query('COMMIT');
        return { orders: existing, status: 'PENDING_PAYMENT' };
      }

      await requireBuyerPurchaseEligibility(client, userId);
      await requireDirectSaleEligibility(client, items.map(item => item.sellerId), 'checkout', true);
      const productIds = items.map((item) => item.productId);
      if (productIds.length > 0) {
        await txOrm
          .select({ productId: products.productId })
          .from(products)
          .where(inArray(products.productId, productIds))
          .orderBy(asc(products.productId))
          .for('share');
      }

      const skuIds = items.map((item) => item.skuId);
      const liveRows = await txOrm
        .select({
          sku_id: sql<string>`${productSkus.skuId}::text`,
          product_id: sql<string>`${products.productId}::text`,
          seller_id: sql<string>`${products.sellerId}::text`,
          product_name: products.productName,
          sku_code: productSkus.skuCode,
          attributes: productSkus.attributes,
          price: sql<string>`${productSkus.price}::text`,
          weight_grams: sql<number>`COALESCE(NULLIF(${productSkus.weightGrams}, 0), NULLIF(${products.weightGrams}, 0), 500)`,
          available_quantity: sql<string>`COALESCE((
            SELECT SUM(i.available_quantity)
            FROM public.inventory i
            WHERE i.sku_id = ${productSkus.skuId}
          ), 0)::text`,
        })
        .from(productSkus)
        .innerJoin(products, eq(products.productId, productSkus.productId))
        .where(
          and(
            inArray(productSkus.skuId, skuIds),
            eq(productSkus.status, 'ACTIVE'),
            eq(products.status, 'ACTIVE'),
            isNull(products.deletedAt),
          ),
        )
        .orderBy(asc(productSkus.skuId))
        .for('update', { of: productSkus });

      const liveBySku = new Map(liveRows.map((row) => [row.sku_id, row]));
      const liveItems: PricedCheckoutItem[] = items.map((item) => {
        const row = liveBySku.get(item.skuId);
        if (!row || row.seller_id !== item.sellerId) {
          throw new AppError(
            409,
            'CHECKOUT_ITEM_INVALID',
            'Một hoặc nhiều sản phẩm không còn khả dụng.',
          );
        }
        const availableQuantity = parseNumericToNumber(row.available_quantity, 0);
        if (availableQuantity < item.quantity) {
          throw new AppError(
            409,
            'INSUFFICIENT_STOCK',
            `Sản phẩm ${row.product_name} không đủ tồn kho.`,
          );
        }
        const unitPrice = parseNumericToNumber(row.price, 0);
        if (unitPrice < 0) {
          throw new AppError(409, 'CHECKOUT_PRICE_INVALID', 'Giá sản phẩm không hợp lệ.');
        }
        return {
          ...item,
          productId: row.product_id,
          sellerId: row.seller_id,
          productName: row.product_name,
          skuCode: row.sku_code,
          attributes: (row.attributes as Record<string, unknown> | null) ?? null,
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

      const createdOrders: CheckoutOrder[] = [];
      let shippingFeeAssigned = false;
      for (const [sellerId, group] of groups) {
        const subtotal = group.reduce((sum, item) => sum + item.unitPrice * item.quantity, 0);
        const shippingFee = shippingFeeAssigned ? 0 : (checkoutShippingFee ?? (shippingMethod === 'GHN' ? 30000 : 0));
        shippingFeeAssigned = true;
        const total = subtotal + shippingFee;
        const orderCode = `NX-${createHash('sha256')
          .update(`${userId}:${idempotencyKey}:${sellerId}`)
          .digest('hex')
          .slice(0, 20)
          .toUpperCase()}`;

        const insertedOrders = await txOrm
          .insert(orders)
          .values({
            orderCode,
            buyerId: userId,
            sellerId,
            shippingMethod,
            sourceType: 'CART',
            status: 'PENDING_PAYMENT',
            currency: 'VND',
            subtotal: String(subtotal),
            discountAmount: '0',
            taxAmount: '0',
            shippingFee: String(shippingFee),
            totalAmount: String(total),
            shippingRecipient: address.recipientName,
            shippingPhone: address.phone,
            shippingAddressSnapshot: { ...address, shippingMethod },
            idempotencyKey,
            createdAt: sql`NOW()`,
            updatedAt: sql`NOW()`,
          })
          .returning({
            order_id: sql<string>`${orders.orderId}::text`,
            created_at: sql<Date | string>`${orders.createdAt} AT TIME ZONE 'UTC'`,
          });

        const orderId = insertedOrders[0]!.order_id;
        await txOrm.insert(notifications).values({
          userId,
          title: 'Đặt hàng thành công',
          content: `Đơn hàng ${orderCode} đã được tạo.`,
          notificationType: 'ORDER',
          channel: 'IN_APP',
          createdAt: sql`NOW()`,
        });

        const stockLines: StockLine[] = [];
        for (const item of group) {
          const insertedItem = await txOrm
            .insert(orderItems)
            .values({
              orderId,
              productId: item.productId,
              skuId: item.skuId,
              productNameSnapshot: item.productName,
              skuCodeSnapshot: item.skuCode,
              attributesSnapshot: item.attributes,
              unitPrice: String(item.unitPrice),
              quantity: item.quantity,
              lineSubtotal: String(item.unitPrice * item.quantity),
            })
            .returning({ id: sql<string>`${orderItems.orderItemId}::text` });
          stockLines.push({
            skuId: item.skuId,
            quantity: item.quantity,
            orderItemId: insertedItem[0]!.id,
          });
        }

        await new StockReservationService(new DrizzleStockReservationRepository(client)).reserve(
          { type: 'ORDER', id: orderId },
          stockLines,
          { confirmed: paymentMethod === 'COD' },
        );

        await txOrm.insert(orderStatusHistory).values({
          orderId,
          changedBy: userId,
          oldStatus: null,
          newStatus: 'PENDING_PAYMENT',
          note: 'Buyer created checkout order',
          createdAt: sql`NOW()`,
        });

        const insertedPayment = await txOrm
          .insert(payments)
          .values({
            orderId,
            userId,
            provider: paymentMethod,
            paymentMethod,
            amount: String(total),
            currency: 'VND',
            status: 'PENDING',
            idempotencyKey: `${idempotencyKey}:${sellerId}`,
            initiatedAt: sql`NOW()`,
            updatedAt: sql`NOW()`,
          })
          .returning({
            payment_id: sql<string>`${payments.paymentId}::text`,
            status: payments.status,
          });

        if (paymentMethod === 'COD') {
          await txOrm
            .update(orders)
            .set({ status: 'PROCESSING' })
            .where(eq(orders.orderId, orderId));
          await txOrm.insert(orderStatusHistory).values({
            orderId,
            oldStatus: 'PENDING_PAYMENT',
            newStatus: 'PROCESSING',
            changedBy: userId,
            note: 'COD order confirmed; payment collected on delivery',
          });
        }

        createdOrders.push({
          orderId,
          orderCode,
          status: paymentMethod === 'COD' ? 'PROCESSING' : 'PENDING_PAYMENT',
          paymentStatus: insertedPayment[0]!.status,
          paymentId: insertedPayment[0]!.payment_id,
          paymentMethod,
          shippingMethod,
          createdAt: utcTimestamp(insertedOrders[0]!.created_at),
          subtotal,
          shippingFee,
          totalAmount: total,
        });
      }
      await client.query('COMMIT');
      return { orders: createdOrders, status: 'PENDING_PAYMENT' };
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally {
      client.release();
    }
  }

  async getOrder(userId: string, orderId: string): Promise<CheckoutOrder | null> {
    const result = await this.orm.execute<OrderRow & Record<string, unknown>>(sql`
      SELECT o.order_id::text, o.order_code, o.status,
             COALESCE(pay.status, 'NOT_STARTED') AS payment_status,
             COALESCE(pay.payment_id::text, '') AS payment_id,
             COALESCE(pay.payment_method, 'NOT_SELECTED') AS payment_method,
             o.subtotal::text, o.shipping_fee::text,
             o.total_amount::text, 'GHN'::text AS shipping_method,
             shipment.status AS shipment_status, shipment.tracking_number, shipment.estimated_delivery_at,
             o.shipping_address_snapshot, o.created_at AT TIME ZONE 'UTC' AS created_at,
             ${sql.raw(buyerConfirmedAtSql)} AS buyer_confirmed_at, ${sql.raw(buyerRatingScoreSql)} AS buyer_rating_score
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
      WHERE o.buyer_id = ${userId}::bigint AND o.order_id = ${orderId}::bigint
      LIMIT 1
    `);
    return result.rows[0] ? mapOrder(result.rows[0]) : null;
  }

  listOrderPage(userId: string, query: BuyerOrderPageQuery) {
    return listBuyerOrderPage(this.pool, userId, query, ids => this.listOrders(userId, ids));
  }

  async listOrders(userId: string, orderIds?: string[]): Promise<CheckoutOrder[]> {
    const result = await this.orm.execute<OrderRow & Record<string, unknown>>(sql`
      SELECT o.order_id::text, o.order_code, o.status,
             COALESCE(pay.status, 'NOT_STARTED') AS payment_status,
             COALESCE(pay.payment_id::text, '') AS payment_id,
             COALESCE(pay.payment_method, 'NOT_SELECTED') AS payment_method,
             o.subtotal::text, o.shipping_fee::text,
             o.total_amount::text, 'GHN'::text AS shipping_method,
             shipment.status AS shipment_status, shipment.tracking_number, shipment.estimated_delivery_at,
             o.shipping_address_snapshot, o.created_at AT TIME ZONE 'UTC' AS created_at,
             ${sql.raw(buyerOrderItemsProjection)},
             ${sql.raw(buyerConfirmedAtSql)} AS buyer_confirmed_at,
             ${sql.raw(buyerReceiptBlockedSql)} AS buyer_receipt_blocked,
             buyer_rating.buyer_rating_score, buyer_rating.buyer_rating_comment, buyer_rating.buyer_rating_image_ids
      FROM public.orders o
      ${sql.raw(buyerOrderRatingJoin)}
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
      WHERE o.buyer_id = ${userId}::bigint
        ${orderIds ? sql`AND o.order_id IN (${sql.join(orderIds.map(id => sql`${id}::bigint`), sql`, `)})` : sql``}
      ORDER BY o.created_at DESC, o.order_id DESC
    `);
    return result.rows.map(mapOrder);
  }

  async hasCompletedPurchase(
    buyerId: string,
    orderId: string,
    productId: string,
  ): Promise<boolean> {
    const rows = await this.orm
      .select({ orderId: orders.orderId })
      .from(orders)
      .innerJoin(orderItems, eq(orderItems.orderId, orders.orderId))
      .innerJoin(products, eq(products.productId, orderItems.productId))
      .where(
        and(
          eq(orders.buyerId, buyerId),
          eq(orders.orderId, orderId),
          eq(orders.status, 'COMPLETED'),
          eq(products.status, 'ACTIVE'),
          isNull(products.deletedAt),
          or(
            sql`${products.uuid}::text = ${productId}`,
            sql`${products.productId}::text = ${productId}`,
          ),
        ),
      )
      .limit(1);
    return rows.length > 0;
  }

  async applyPaymentCallback(input: PaymentCallbackInput): Promise<void> {
    const client = await this.pool.connect();
    try {
      const txOrm = createOrm(client);
      await client.query('BEGIN');
      await client.query("SET LOCAL TIME ZONE 'UTC'");
      await txOrm.execute(
        sql`SELECT pg_advisory_xact_lock(hashtextextended(${`payment-callback:${input.provider}:${input.eventId}`}, 0))`,
      );

      const seen = await txOrm
        .select({ callbackId: paymentCallbacks.callbackId })
        .from(paymentCallbacks)
        .where(
          and(
            eq(paymentCallbacks.provider, input.provider),
            eq(paymentCallbacks.providerEventId, input.eventId),
          ),
        );
      if (seen.length > 0) {
        await client.query('COMMIT');
        return;
      }

      await txOrm
        .select({ orderId: orders.orderId })
        .from(orders)
        .where(eq(orders.orderId, input.orderId))
        .for('update');

      const paymentRows = await txOrm
        .select({
          order_id: sql<string>`${payments.orderId}::text`,
          buyer_id: sql<string>`${orders.buyerId}::text`,
          provider: payments.provider,
          status: payments.status,
          order_status: orders.status,
          source_type: orders.sourceType,
        })
        .from(payments)
        .innerJoin(orders, eq(orders.orderId, payments.orderId))
        .where(eq(payments.paymentId, input.paymentId))
        .for('update');

      const current = paymentRows[0];
      if (!current || current.order_id !== input.orderId || current.provider !== input.provider) {
        throw new AppError(404, 'PAYMENT_NOT_FOUND', 'Không tìm thấy giao dịch thanh toán.');
      }

      const paymentStatus = input.status === 'SUCCEEDED' ? 'SUCCEEDED' : 'FAILED';
      const auctionPayment = new AuctionPaymentService(new DrizzleAuctionPaymentRepository(client));
      await auctionPayment.lockOrder(input.orderId);
      const stock = new StockReservationService(new DrizzleStockReservationRepository(client));
      let canApply = current.status === 'PENDING' && current.order_status === 'PENDING_PAYMENT';
      let review = false;

      if (input.status === 'SUCCEEDED' && canApply) {
        try {
          await stock.confirm({ type: 'ORDER', id: input.orderId });
        } catch (error) {
          if (!(error instanceof AppError) || error.code !== 'STOCK_HOLD_EXPIRED') throw error;
          review = true;
          canApply = false;
        }
      } else if (
        input.status === 'SUCCEEDED' &&
        ['CANCELLED', 'EXPIRED', 'PAYMENT_FAILED'].includes(current.order_status)
      ) {
        review = true;
      }

      const processingStatus = review ? 'REVIEW_REQUIRED' : canApply ? 'PROCESSED' : 'IGNORED';
      const callbackRes = await txOrm.execute(sql`
        INSERT INTO public.payment_callbacks
          (payment_id, provider, provider_event_id, event_type, payload_sanitized,
           signature_valid, processing_status, error_message, received_at, processed_at)
        VALUES (
          ${input.paymentId}::bigint,
          ${input.provider},
          ${input.eventId},
          ${input.status},
          ${JSON.stringify({
            eventId: input.eventId,
            paymentId: input.paymentId,
            orderId: input.orderId,
            provider: input.provider,
            status: input.status,
            providerReference: input.providerReference,
            errorCode: input.errorCode,
          })}::jsonb,
          true,
          ${processingStatus},
          ${review ? 'STOCK_HOLD_EXPIRED_OR_ORDER_CLOSED' : (input.errorCode ?? null)},
          NOW(),
          NOW()
        )
        ON CONFLICT (provider, provider_event_id) DO NOTHING
        RETURNING callback_id
      `);

      if (callbackRes.rowCount === 0) {
        await client.query('ROLLBACK');
        return;
      }

      if (review) {
        await stock.release({ type: 'ORDER', id: input.orderId }, true);
        await txOrm
          .update(payments)
          .set({
            status: 'SUCCEEDED',
            confirmedAt: sql`CURRENT_TIMESTAMP`,
            updatedAt: sql`CURRENT_TIMESTAMP`,
          })
          .where(eq(payments.paymentId, input.paymentId));
        await txOrm
          .update(orders)
          .set({
            status: 'PAYMENT_REVIEW',
            updatedAt: sql`CURRENT_TIMESTAMP`,
          })
          .where(eq(orders.orderId, input.orderId));
        await txOrm.insert(orderStatusHistory).values({
          orderId: input.orderId,
          oldStatus: current.order_status,
          newStatus: 'PAYMENT_REVIEW',
          note: 'Payment received after inventory hold expired; manual reconciliation required',
        });
      }

      if (canApply) {
        if (input.status === 'FAILED') {
          await stock.release({ type: 'ORDER', id: input.orderId });
        } else {
          await auctionPayment.paid(input.orderId);
        }

        await txOrm
          .update(payments)
          .set({
            status: paymentStatus,
            providerPaymentId: input.providerReference ?? null,
            confirmedAt: paymentStatus === 'SUCCEEDED' ? sql`NOW()` : payments.confirmedAt,
            paidAt: paymentStatus === 'SUCCEEDED' ? sql`NOW()` : payments.paidAt,
            updatedAt: sql`NOW()`,
          })
          .where(eq(payments.paymentId, input.paymentId));

        const nextOrderStatus = input.status === 'SUCCEEDED' ? 'PAID' : 'PAYMENT_FAILED';
        await txOrm
          .update(orders)
          .set({
            status: nextOrderStatus,
            paidAt: nextOrderStatus === 'PAID' ? sql`NOW()` : orders.paidAt,
            updatedAt: sql`NOW()`,
          })
          .where(eq(orders.orderId, input.orderId));

        await txOrm.insert(orderStatusHistory).values({
          orderId: input.orderId,
          oldStatus: 'PENDING_PAYMENT',
          newStatus: nextOrderStatus,
          note: input.errorCode
            ? `Payment provider callback: ${input.errorCode}`
            : 'Payment provider callback',
          createdAt: sql`NOW()`,
        });
        if (input.status === 'SUCCEEDED') {
          if (current.source_type === 'CART') {
            await txOrm.execute(
              sql`SELECT pg_advisory_xact_lock(hashtextextended(${`nexus:cart:user:${current.buyer_id}`}, 0))`,
            );
            await txOrm.execute(sql`
              WITH deleted AS (
                DELETE FROM public.cart_items ci
                USING public.carts c
                WHERE ci.cart_id = c.cart_id
                  AND c.user_id = ${current.buyer_id}::bigint
                  AND c.status = 'ACTIVE'
                  AND ci.sku_id IN (
                    SELECT oi.sku_id FROM public.order_items oi
                    WHERE oi.order_id = ${input.orderId}::bigint AND oi.sku_id IS NOT NULL
                  )
                RETURNING ci.cart_id
              )
              UPDATE public.carts c
              SET updated_at = GREATEST(clock_timestamp() AT TIME ZONE 'UTC', c.updated_at + interval '1 microsecond')
              WHERE c.cart_id IN (SELECT DISTINCT cart_id FROM deleted)
            `);
          }
          await txOrm.insert(notifications).values({
            userId: current.buyer_id,
            title: 'Thanh toán thành công',
            content: `Thanh toán đơn hàng #${input.orderId} thành công.`,
            notificationType: 'PAYMENT_SUCCESS',
            channel: 'IN_APP',
            status: 'SENT',
            relatedEntityType: 'ORDER',
            relatedEntityId: input.orderId,
            createdAt: sql`NOW()`,
          });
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

  private async findByIdempotencyKey(
    db: OrmDatabase,
    userId: string,
    key: string,
  ): Promise<CheckoutOrder[]> {
    const rows = await db
      .select({
        order_id: sql<string>`${orders.orderId}::text`,
        order_code: orders.orderCode,
        status: orders.status,
        payment_status: payments.status,
        payment_id: sql<string>`${payments.paymentId}::text`,
        payment_method: payments.paymentMethod,
        subtotal: sql<string>`${orders.subtotal}::text`,
        shipping_fee: sql<string>`${orders.shippingFee}::text`,
        total_amount: sql<string>`${orders.totalAmount}::text`,
        shipping_method: sql<ShippingMethod>`'GHN'::text`,
        shipping_address_snapshot: sql<CheckoutAddress | string | null>`${orders.shippingAddressSnapshot}`,
        created_at: sql<Date | string>`${orders.createdAt} AT TIME ZONE 'UTC'`,
      })
      .from(orders)
      .innerJoin(payments, eq(payments.orderId, orders.orderId))
      .where(and(eq(orders.buyerId, userId), eq(orders.idempotencyKey, key)))
      .orderBy(asc(orders.orderId), asc(payments.paymentId));
    return rows.map(mapOrder);
  }
}
