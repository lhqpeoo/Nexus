import type pg from 'pg';
import { randomUUID } from 'node:crypto';
import type { CartLine, CartRow, CartSku, CartStore, CartTx } from './cart-types.js';
import type { RequestMeta } from '../user/types/auth.js';

const cartColumns = `cart_id::text AS "cartId", (extract(epoch FROM updated_at)*1000000)::bigint::text AS revision,
  (expires_at IS NOT NULL AND expires_at <= CURRENT_TIMESTAMP) AS expired, currency`;
const skuColumns = `s.sku_id::text AS "skuId", p.product_id::text AS "productId", p.product_name AS name,
  COALESCE(p.brand,'') AS brand, u.full_name AS "sellerName", img.image_url AS "imageUrl",
  COALESCE(s.variant_name,'') AS "variantLabel", s.price::text AS "unitPrice",
  LEAST(COALESCE(stock.quantity,0),2147483647)::int AS "maxQuantity",
  (s.status='ACTIVE' AND p.status='ACTIVE' AND p.deleted_at IS NULL AND p.listing_type IN ('FIXED_PRICE','BOTH')
   AND p.currency='VND' AND u.status='ACTIVE' AND u.deleted_at IS NULL) AS active`;
const skuJoins = `JOIN public.products p ON p.product_id=s.product_id JOIN public.users u ON u.user_id=p.seller_id
  LEFT JOIN LATERAL (SELECT pi.image_url FROM public.product_images pi WHERE pi.product_id=p.product_id
    ORDER BY pi.is_primary DESC,pi.sort_order,pi.image_id LIMIT 1) img ON true
  LEFT JOIN LATERAL (SELECT GREATEST(COALESCE(sum(i.available_quantity),0),0) AS quantity
    FROM public.inventory i WHERE i.sku_id=s.sku_id) stock ON true`;

export class PgCartTx implements CartTx {
  constructor(private db: pg.PoolClient) {}
  async lockUser(userId: string) {
    await this.db.query('SELECT pg_advisory_xact_lock(hashtextextended($1,0))', [`nexus:cart:user:${userId}`]);
  }
  async expirationDays() {
    const result = await this.db.query<{ value: string }>(`SELECT config_value AS value FROM public.system_configs
      WHERE config_key='CART_EXPIRATION_DAYS' AND is_secret=false`);
    return result.rows[0] ? Number(JSON.parse(result.rows[0].value)) : 7;
  }
  async activeCart(userId: string) {
    const result = await this.db.query<CartRow>(`SELECT ${cartColumns} FROM public.carts
      WHERE user_id=$1::bigint AND status='ACTIVE' ORDER BY cart_id FOR UPDATE`, [userId]);
    return result.rows[0] ?? null;
  }
  async create(userId: string, days: number) {
    const result = await this.db.query<CartRow>(`INSERT INTO public.carts(user_id,status,currency,expires_at)
      VALUES($1::bigint,'ACTIVE','VND',CURRENT_TIMESTAMP + $2::int * interval '1 day') RETURNING ${cartColumns}`, [userId, days]);
    return result.rows[0]!;
  }
  async expire(cartId: string) { await this.db.query("UPDATE public.carts SET status='EXPIRED',updated_at=clock_timestamp() WHERE cart_id=$1::bigint", [cartId]); }
  async touch(cartId: string, days: number) {
    const result = await this.db.query<CartRow>(`UPDATE public.carts SET
      updated_at=GREATEST(clock_timestamp() AT TIME ZONE 'UTC',updated_at+interval '1 microsecond'),
      expires_at=CURRENT_TIMESTAMP + $2::int * interval '1 day' WHERE cart_id=$1::bigint RETURNING ${cartColumns}`, [cartId, days]);
    return result.rows[0]!;
  }
  async lines(userId: string, cartId: string) {
    const result = await this.db.query<CartLine>(`SELECT ci.cart_item_id::text AS "cartItemId",ci.quantity,${skuColumns}
      FROM public.cart_items ci JOIN public.carts c ON c.cart_id=ci.cart_id AND c.user_id=$1::bigint
      JOIN public.product_skus s ON s.sku_id=ci.sku_id ${skuJoins}
      WHERE ci.cart_id=$2::bigint ORDER BY ci.cart_item_id`, [userId, cartId]);
    return result.rows;
  }
  async sku(skuId: string) {
    const result = await this.db.query<CartSku>(`SELECT ${skuColumns} FROM public.product_skus s ${skuJoins}
      WHERE s.sku_id=$1::bigint FOR SHARE OF s,p,u`, [skuId]);
    return result.rows[0] ?? null;
  }
  async item(userId: string, cartId: string, itemId: string) {
    const result = await this.db.query<{ skuId: string; quantity: number }>(`SELECT sku_id::text AS "skuId",quantity
      FROM public.cart_items ci JOIN public.carts c ON c.cart_id=ci.cart_id AND c.user_id=$1::bigint
      WHERE ci.cart_id=$2::bigint AND ci.cart_item_id=$3::bigint FOR UPDATE OF ci`, [userId, cartId, itemId]);
    return result.rows[0] ?? null;
  }
  async upsert(cartId: string, skuId: string, quantity: number, price: string) {
    await this.db.query(`INSERT INTO public.cart_items(cart_id,sku_id,quantity,unit_price_snapshot)
      VALUES($1::bigint,$2::bigint,$3::int,$4::numeric) ON CONFLICT(cart_id,sku_id)
      DO UPDATE SET quantity=EXCLUDED.quantity,unit_price_snapshot=EXCLUDED.unit_price_snapshot,updated_at=clock_timestamp()`, [cartId, skuId, quantity, price]);
  }
  async remove(cartId: string, itemId: string) {
    await this.db.query('DELETE FROM public.cart_items WHERE cart_id=$1::bigint AND cart_item_id=$2::bigint', [cartId, itemId]);
  }
  async event(userId: string, cartId: string, event: string, meta: RequestMeta) {
    const eventId = randomUUID();
    const payload = JSON.stringify({ cartId });
    await this.db.query(`INSERT INTO public.audit_logs(actor_user_id,action,entity_type,entity_id,ip_address,user_agent)
      VALUES($1::bigint,$2,'CART',$3,$4,$5)`, [userId, event, cartId, meta.ip, meta.userAgent]);
    await this.db.query(`INSERT INTO public.event_logs(event_id,event_type,aggregate_type,aggregate_id,operator_user_id,message,payload,trace_id,occurred_at)
      VALUES($1,$2::varchar,'CART',$3,$4::bigint,$2::text,$5,$6,CURRENT_TIMESTAMP)`, [eventId,event,cartId,userId,payload,meta.traceId]);
    await this.db.query(`INSERT INTO public.integration_outbox(event_id,event_type,aggregate_type,aggregate_id,payload,correlation_id)
      VALUES($1::uuid,$2,'CART',$3,$4,$5)`, [eventId,event,cartId,payload,meta.traceId]);
  }
}

export class PgCartStore implements CartStore {
  constructor(private pool: pg.Pool) {}
  async transaction<T>(work: (tx: CartTx) => Promise<T>): Promise<T> {
    const db = await this.pool.connect();
    try {
      await db.query('BEGIN');
      await db.query("SET LOCAL TIME ZONE 'UTC'");
      await db.query("SET LOCAL lock_timeout = '5s'");
      await db.query("SET LOCAL statement_timeout = '15s'");
      const result = await work(new PgCartTx(db));
      await db.query('COMMIT');
      return result;
    } catch (error) { await db.query('ROLLBACK').catch(() => undefined); throw error; }
    finally { db.release(); }
  }
}
