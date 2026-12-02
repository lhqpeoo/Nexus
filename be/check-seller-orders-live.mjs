import 'dotenv/config';
import pg from 'pg';
import { readEnv } from './src/config/env.ts';
import { SellerOrderRepository } from './src/modules/checkout/seller-orders/seller-order-repository.ts';

const env = readEnv(process.env);
if (env.NODE_ENV !== 'development') throw new Error('Development database only.');
const pool = env.DATABASE_URL
  ? new pg.Pool({ connectionString: env.DATABASE_URL, ssl: { rejectUnauthorized: false } })
  : new pg.Pool({
      host: env.DB_SERVER,
      port: env.DB_PORT,
      database: env.DB_NAME,
      user: env.DB_USER,
      password: env.DB_PASSWORD,
      ssl: env.DB_ENCRYPT ? { rejectUnauthorized: !env.DB_TRUST_CERTIFICATE } : false,
    });

try {
  const seller = await pool.query(`SELECT user_id::text FROM public.users WHERE username = $1`, ['nexus_seller_dev']);
  if (!seller.rows[0]) throw new Error('Development seller account not found.');
  const orders = await new SellerOrderRepository(pool).listBySeller(seller.rows[0].user_id);
  console.log(JSON.stringify({
    sellerOrderCount: orders.length,
    ordersWithShipment: orders.filter(order => order.shipping).map(order => ({
      orderCode: order.orderCode,
      trackingNumber: order.shipping.trackingNumber,
      status: order.shipping.status,
    })),
  }));
} finally {
  await pool.end();
}
