import pg from 'pg';
import type { Env } from '../config/env.js';

const { Pool } = pg;
export type DbPool = pg.Pool;

export function createPool(env: Env): pg.Pool {
  if (env.DATABASE_URL) {
    return new Pool({
      connectionString: env.DATABASE_URL,
      max: process.env.RENDER ? 5 : 10,
      idleTimeoutMillis: 30000,
      connectionTimeoutMillis: 10000,
      ssl: { rejectUnauthorized: false },
    });
  }

  return new Pool({
    host: env.DB_SERVER,
    port: env.DB_PORT,
    database: env.DB_NAME,
    user: env.DB_USER,
    password: env.DB_PASSWORD,
    max: 10,
    idleTimeoutMillis: 30000,
    connectionTimeoutMillis: 10000,
    ssl: env.DB_ENCRYPT ? { rejectUnauthorized: !env.DB_TRUST_CERTIFICATE } : false,
  });
}
