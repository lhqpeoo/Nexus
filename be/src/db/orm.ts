import { drizzle, type NodePgDatabase } from 'drizzle-orm/node-postgres';
import type pg from 'pg';
import * as schema from './schema.js';

export type OrmDatabase = NodePgDatabase<typeof schema>;

export function createOrm(clientOrPool: pg.Pool | pg.PoolClient): OrmDatabase {
  return drizzle(clientOrPool, { schema });
}

export { schema };
