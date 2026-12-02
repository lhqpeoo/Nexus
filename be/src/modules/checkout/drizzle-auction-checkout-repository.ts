import { and, eq, isNull, sql } from 'drizzle-orm';
import { createHash, randomUUID } from 'node:crypto';
import type { Pool, PoolClient } from 'pg';
import { createOrm, type OrmDatabase } from '../../db/orm.js';
import { utcTimestamp } from '../../shared/utc-timestamp.js';
import { AppError } from '../../shared/errors.js';
import {
  auctions,
  auctionSettlements,
  auditLogs,
  eventLogs,
  idempotencyRecords,
  integrationOutbox,
  orderItems,
  orders,
  orderStatusHistory,
  payments,
  products,
  productSkus,
} from '../../db/schema.js';
import type { AuctionCheckoutContext, AuctionCheckoutInput } from './auction-checkout-types.js';
import type { CheckoutAddress } from './checkout-types.js';

export class DrizzleAuctionCheckoutRepository {
  private readonly orm: OrmDatabase;

  constructor(private readonly pool: Pool) {
    this.orm = createOrm(pool);
  }

  async transaction<T>(work: (db: PoolClient) => Promise<T>) {
    const db = await this.pool.connect();
    try {
      await db.query('BEGIN');
      await db.query("SET LOCAL TIME ZONE 'UTC'");
      await db.query("SET LOCAL lock_timeout='5s'");
      const result = await work(db);
      await db.query('COMMIT');
      return result;
    } catch (e) {
      await db.query('ROLLBACK').catch(() => undefined);
      throw e;
    } finally {
      db.release();
    }
  }

  async context(
    userId: string,
    auctionId: string,
    db: Pool | PoolClient = this.pool,
    lock = false,
  ): Promise<AuctionCheckoutContext | null> {
    const targetOrm = db === this.pool ? this.orm : createOrm(db);
    const baseQuery = targetOrm
      .select({
        auctionId: sql<string>`${auctions.uuid}::text`,
        auctionCode: auctions.auctionCode,
        productName: products.productName,
        skuCode: productSkus.skuCode,
        finalPrice: sql<string>`${auctionSettlements.finalPrice}::text`,
        deadline: sql<Date>`${auctionSettlements.paymentDeadlineAt} AT TIME ZONE 'UTC'`,
        now: sql<Date>`clock_timestamp()`,
        settlementStatus: auctionSettlements.status,
        auctionStatus: auctions.status,
        existingOrderId: sql<string | null>`${auctionSettlements.orderId}::text`,
        internalAuctionId: sql<string>`${auctions.auctionId}::text`,
        sellerId: sql<string>`${auctions.sellerId}::text`,
        internalProductId: sql<string>`${auctions.productId}::text`,
        internalSkuId: sql<string>`${auctions.skuId}::text`,
        attributes: productSkus.attributes,
        weightGrams: sql<number>`COALESCE(NULLIF(${productSkus.weightGrams}, 0), NULLIF(${products.weightGrams}, 0), 500)`,
      })
      .from(auctionSettlements)
      .innerJoin(auctions, eq(auctions.auctionId, auctionSettlements.auctionId))
      .innerJoin(products, eq(products.productId, auctions.productId))
      .innerJoin(productSkus, eq(productSkus.skuId, auctions.skuId))
      .where(
        and(
          eq(auctions.uuid, auctionId),
          eq(auctionSettlements.winnerUserId, userId),
          eq(auctions.winnerUserId, userId),
          isNull(products.deletedAt),
        ),
      );

    const rows = lock
      ? await baseQuery.for('update', { of: [auctions, auctionSettlements] })
      : await baseQuery;
    const row = rows[0];
    if (!row) return null;
    return {
      ...row,
      deadline: new Date(utcTimestamp(row.deadline)),
      now: new Date(utcTimestamp(row.now)),
    } as AuctionCheckoutContext;
  }

  async prior(db: PoolClient, userId: string, key: string) {
    const txOrm = createOrm(db);
    await txOrm.execute(
      sql`SELECT pg_advisory_xact_lock(hashtextextended(${`auction-checkout:${userId}:${key}`}, 0))`,
    );
    const rows = await txOrm
      .select({
        hash: idempotencyRecords.requestHash,
        id: sql<string>`${idempotencyRecords.resourceId}`,
      })
      .from(idempotencyRecords)
      .where(
        and(
          eq(idempotencyRecords.operation, `AUCTION.ORDER:${userId}`),
          eq(idempotencyRecords.idempotencyKey, key),
          eq(idempotencyRecords.status, 'COMPLETED'),
        ),
      )
      .limit(1);
    return rows[0] ?? null;
  }

  async insert(
    db: PoolClient,
    userId: string,
    ctx: AuctionCheckoutContext,
    input: AuctionCheckoutInput,
    address: CheckoutAddress,
    shippingFee: number,
  ) {
    const txOrm = createOrm(db);
    const code = `NXA-${createHash('sha256')
      .update(ctx.auctionId)
      .digest('hex')
      .slice(0, 20)
      .toUpperCase()}`;

    const insertedOrder = await txOrm
      .insert(orders)
      .values({
        orderCode: code,
        buyerId: userId,
        sellerId: ctx.sellerId,
        shippingMethod: input.shippingMethod,
        sourceType: 'AUCTION',
        auctionId: ctx.internalAuctionId,
        status: 'PENDING_PAYMENT',
        currency: 'VND',
        subtotal: ctx.finalPrice,
        shippingFee: String(shippingFee),
        totalAmount: sql`${ctx.finalPrice}::numeric + ${shippingFee}::numeric`,
        shippingRecipient: address.recipientName,
        shippingPhone: address.phone,
        shippingAddressSnapshot: { ...address, shippingMethod: input.shippingMethod },
        idempotencyKey: `auction-order:${ctx.auctionId}`,
      })
      .returning({
        id: sql<string>`${orders.orderId}::text`,
        publicId: sql<string>`${orders.uuid}::text`,
      });

    const orderId = insertedOrder[0]!.id;
    const publicId = insertedOrder[0]!.publicId;
    await txOrm.insert(payments).values({
      orderId,
      userId,
      provider: input.paymentMethod,
      paymentMethod: input.paymentMethod,
      amount: sql`${ctx.finalPrice}::numeric + ${shippingFee}::numeric`,
      currency: 'VND',
      status: 'PENDING',
      idempotencyKey: `auction-payment:${ctx.auctionId}`,
      initiatedAt: sql`NOW()`,
      updatedAt: sql`NOW()`,
    });

    const insertedItem = await txOrm
      .insert(orderItems)
      .values({
        orderId,
        productId: ctx.internalProductId,
        skuId: ctx.internalSkuId,
        productNameSnapshot: ctx.productName,
        skuCodeSnapshot: ctx.skuCode,
        attributesSnapshot: ctx.attributes ?? {},
        unitPrice: ctx.finalPrice,
        quantity: 1,
        lineSubtotal: ctx.finalPrice,
      })
      .returning({ id: sql<string>`${orderItems.orderItemId}::text` });

    await txOrm.insert(orderStatusHistory).values({
      orderId,
      newStatus: 'PENDING_PAYMENT',
      changedBy: userId,
      note: 'Order created from a valid auction settlement',
    });

    const eventId = randomUUID();
    const payload = JSON.stringify({
      orderId: publicId,
      auctionId: ctx.auctionId,
      status: 'PENDING_PAYMENT',
    });

    await txOrm.insert(eventLogs).values({
      eventId,
      eventType: 'OrderCreated',
      aggregateType: 'ORDER',
      aggregateId: publicId,
      message: 'Auction winner order created',
      payload,
      occurredAt: sql`CURRENT_TIMESTAMP`,
    });

    await txOrm.insert(integrationOutbox).values({
      eventId,
      eventType: 'OrderCreated',
      aggregateType: 'ORDER',
      aggregateId: publicId,
      payload,
    });

    await txOrm.insert(auditLogs).values({
      actorUserId: userId,
      action: 'ORDER.CREATE',
      entityType: 'ORDER',
      entityId: publicId,
      newValues: payload,
    });

    return { orderId, orderItemId: insertedItem[0]!.id };
  }

  async ensurePayment(
    db: PoolClient,
    userId: string,
    ctx: AuctionCheckoutContext,
    paymentMethod: AuctionCheckoutInput['paymentMethod'],
  ) {
    const txOrm = createOrm(db);
    const existing = await txOrm
      .select({ paymentId: payments.paymentId })
      .from(payments)
      .where(eq(payments.orderId, ctx.existingOrderId!))
      .for('update');
    if (existing.length > 0) return;
    if (ctx.settlementStatus !== 'PENDING' || ctx.deadline <= ctx.now) {
      throw new AppError(409, 'AUCTION_PAYMENT_CLOSED', 'Phiên đấu giá đã hết hạn thanh toán.');
    }
    const orderRows = await txOrm
      .select({
        totalAmount: sql<string>`${orders.totalAmount}::text`,
        status: orders.status,
      })
      .from(orders)
      .where(
        and(
          eq(orders.orderId, ctx.existingOrderId!),
          eq(orders.buyerId, userId),
          eq(orders.sourceType, 'AUCTION'),
        ),
      )
      .for('update');
    const order = orderRows[0];
    if (!order) throw new AppError(404, 'ORDER_NOT_FOUND', 'Không tìm thấy đơn hàng đấu giá.');
    if (order.status !== 'PENDING_PAYMENT') {
      throw new AppError(409, 'AUCTION_PAYMENT_CLOSED', 'Đơn hàng không còn chờ thanh toán.');
    }
    await txOrm.insert(payments).values({
      orderId: ctx.existingOrderId!,
      userId,
      provider: paymentMethod,
      paymentMethod,
      amount: order.totalAmount,
      currency: 'VND',
      status: 'PENDING',
      idempotencyKey: `auction-payment:${ctx.auctionId}`,
      initiatedAt: sql`NOW()`,
      updatedAt: sql`NOW()`,
    });
  }

  async save(db: PoolClient, userId: string, key: string, hash: string, orderId: string) {
    const txOrm = createOrm(db);
    await txOrm.insert(idempotencyRecords).values({
      idempotencyKey: key,
      operation: `AUCTION.ORDER:${userId}`,
      requestHash: hash,
      resourceType: 'ORDER',
      resourceId: orderId,
      responseCode: 201,
      responseBody: JSON.stringify({ orderId }),
      status: 'COMPLETED',
      completedAt: sql`CURRENT_TIMESTAMP`,
    });
  }
}
