import { and, asc, eq, sql } from 'drizzle-orm';
import { randomUUID } from 'node:crypto';
import type pg from 'pg';
import { createOrm, type OrmDatabase } from '../../db/orm.js';
import {
  auditLogs,
  cartItems,
  carts,
  eventLogs,
  integrationOutbox,
  systemConfigs,
} from '../../db/schema.js';
import type { RequestMeta } from '../user/types/auth.js';
import type { CartLine, CartRow, CartSku, CartStore, CartTx } from './cart-types.js';

const skuColumns = sql`
  s.sku_id::text AS "skuId", p.product_id::text AS "productId", p.product_name AS name,
  COALESCE(p.brand, '') AS brand, u.full_name AS "sellerName", img.image_url AS "imageUrl",
  COALESCE(s.variant_name, '') AS "variantLabel", s.price::text AS "unitPrice",
  LEAST(COALESCE(stock.quantity, 0), 2147483647)::int AS "maxQuantity",
  (s.status = 'ACTIVE' AND p.status = 'ACTIVE' AND p.deleted_at IS NULL AND p.listing_type IN ('FIXED_PRICE', 'BOTH')
   AND p.currency = 'VND' AND u.status = 'ACTIVE' AND u.deleted_at IS NULL) AS active
`;

const skuJoins = sql`
  JOIN public.products p ON p.product_id = s.product_id
  JOIN public.users u ON u.user_id = p.seller_id
  LEFT JOIN LATERAL (
    SELECT pi.image_url FROM public.product_images pi
    WHERE pi.product_id = p.product_id
    ORDER BY pi.is_primary DESC, pi.sort_order, pi.image_id LIMIT 1
  ) img ON true
  LEFT JOIN LATERAL (
    SELECT GREATEST(COALESCE(sum(i.available_quantity), 0), 0) AS quantity
    FROM public.inventory i WHERE i.sku_id = s.sku_id
  ) stock ON true
`;

function selectCartColumns() {
  return {
    cartId: sql<string>`${carts.cartId}::text`,
    revision: sql<string>`(extract(epoch FROM ${carts.updatedAt}) * 1000000)::bigint::text`,
    expired: sql<boolean>`(${carts.expiresAt} IS NOT NULL AND ${carts.expiresAt} <= CURRENT_TIMESTAMP)`,
    currency: carts.currency,
  };
}

export class DrizzleCartTx implements CartTx {
  private readonly orm: OrmDatabase;

  constructor(private readonly db: pg.PoolClient) {
    this.orm = createOrm(db);
  }

  async lockUser(userId: string) {
    await this.orm.execute(
      sql`SELECT pg_advisory_xact_lock(hashtextextended(${`nexus:cart:user:${userId}`}, 0))`,
    );
  }

  async expirationDays() {
    const rows = await this.orm
      .select({ value: systemConfigs.configValue })
      .from(systemConfigs)
      .where(
        and(eq(systemConfigs.configKey, 'CART_EXPIRATION_DAYS'), eq(systemConfigs.isSecret, false)),
      );
    return rows[0] ? Number(JSON.parse(rows[0].value)) : 7;
  }

  async activeCart(userId: string): Promise<CartRow | null> {
    const rows = await this.orm
      .select(selectCartColumns())
      .from(carts)
      .where(and(eq(carts.userId, userId), eq(carts.status, 'ACTIVE')))
      .orderBy(asc(carts.cartId))
      .for('update');
    return rows[0] ?? null;
  }

  async create(userId: string, days: number): Promise<CartRow> {
    const rows = await this.orm
      .insert(carts)
      .values({
        userId,
        status: 'ACTIVE',
        currency: 'VND',
        expiresAt: sql`CURRENT_TIMESTAMP + ${days}::int * interval '1 day'`,
      })
      .returning(selectCartColumns());
    return rows[0]!;
  }

  async expire(cartId: string) {
    await this.orm
      .update(carts)
      .set({
        status: 'EXPIRED',
        updatedAt: sql`clock_timestamp()`,
      })
      .where(eq(carts.cartId, cartId));
  }

  async touch(cartId: string, days: number): Promise<CartRow> {
    const rows = await this.orm
      .update(carts)
      .set({
        updatedAt: sql`GREATEST(clock_timestamp() AT TIME ZONE 'UTC', ${carts.updatedAt} + interval '1 microsecond')`,
        expiresAt: sql`CURRENT_TIMESTAMP + ${days}::int * interval '1 day'`,
      })
      .where(eq(carts.cartId, cartId))
      .returning(selectCartColumns());
    return rows[0]!;
  }

  async lines(userId: string, cartId: string) {
    const result = await this.orm.execute<CartLine & Record<string, unknown>>(sql`
      SELECT ci.cart_item_id::text AS "cartItemId", ci.quantity, ${skuColumns}
      FROM public.cart_items ci
      JOIN public.carts c ON c.cart_id = ci.cart_id AND c.user_id = ${userId}::bigint
      JOIN public.product_skus s ON s.sku_id = ci.sku_id ${skuJoins}
      WHERE ci.cart_id = ${cartId}::bigint
      ORDER BY ci.cart_item_id
    `);
    return result.rows;
  }

  async sku(skuId: string) {
    const result = await this.orm.execute<CartSku & Record<string, unknown>>(sql`
      SELECT ${skuColumns}
      FROM public.product_skus s ${skuJoins}
      WHERE s.sku_id = ${skuId}::bigint
      FOR SHARE OF s, p, u
    `);
    return result.rows[0] ?? null;
  }

  async item(userId: string, cartId: string, itemId: string) {
    const rows = await this.orm
      .select({
        skuId: sql<string>`${cartItems.skuId}::text`,
        quantity: cartItems.quantity,
      })
      .from(cartItems)
      .innerJoin(
        carts,
        and(eq(carts.cartId, cartItems.cartId), eq(carts.userId, userId)),
      )
      .where(and(eq(cartItems.cartId, cartId), eq(cartItems.cartItemId, itemId)))
      .for('update', { of: cartItems });
    return rows[0] ?? null;
  }

  async upsert(cartId: string, skuId: string, quantity: number, price: string) {
    await this.orm.execute(sql`
      INSERT INTO public.cart_items(cart_id, sku_id, quantity, unit_price_snapshot)
      VALUES(${cartId}::bigint, ${skuId}::bigint, ${quantity}::int, ${price}::numeric)
      ON CONFLICT(cart_id, sku_id)
      DO UPDATE SET
        quantity = EXCLUDED.quantity,
        unit_price_snapshot = EXCLUDED.unit_price_snapshot,
        updated_at = clock_timestamp()
    `);
  }

  async remove(cartId: string, itemId: string) {
    await this.orm
      .delete(cartItems)
      .where(and(eq(cartItems.cartId, cartId), eq(cartItems.cartItemId, itemId)));
  }

  async event(userId: string, cartId: string, event: string, meta: RequestMeta) {
    const eventId = randomUUID();
    const payload = JSON.stringify({ cartId });
    await this.orm.insert(auditLogs).values({
      actorUserId: userId,
      action: event,
      entityType: 'CART',
      entityId: cartId,
      ipAddress: meta.ip,
      userAgent: meta.userAgent,
    });
    await this.orm.insert(eventLogs).values({
      eventId,
      eventType: event,
      aggregateType: 'CART',
      aggregateId: cartId,
      operatorUserId: userId,
      message: event,
      payload,
      traceId: meta.traceId,
      occurredAt: sql`CURRENT_TIMESTAMP`,
    });
    await this.orm.insert(integrationOutbox).values({
      eventId,
      eventType: event,
      aggregateType: 'CART',
      aggregateId: cartId,
      payload,
      correlationId: meta.traceId,
    });
  }
}

export class DrizzleCartStore implements CartStore {
  constructor(private readonly pool: pg.Pool) {}

  async transaction<T>(work: (tx: CartTx) => Promise<T>): Promise<T> {
    const db = await this.pool.connect();
    try {
      await db.query('BEGIN');
      await db.query("SET LOCAL TIME ZONE 'UTC'");
      await db.query("SET LOCAL lock_timeout = '5s'");
      await db.query("SET LOCAL statement_timeout = '15s'");
      const result = await work(new DrizzleCartTx(db));
      await db.query('COMMIT');
      return result;
    } catch (error) {
      await db.query('ROLLBACK').catch(() => undefined);
      throw error;
    } finally {
      db.release();
    }
  }
}
