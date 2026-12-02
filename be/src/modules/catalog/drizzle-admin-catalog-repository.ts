import { sql } from 'drizzle-orm';
import type { PoolClient, QueryResultRow } from 'pg';
import { createOrm } from '../../db/orm.js';
import { PgAdminCatalogRepository } from './admin-catalog-repository.js';

// Reuse the transaction and SQL rules while binding every value through Drizzle.
export class DrizzleAdminCatalogRepository extends PgAdminCatalogRepository {
  protected override async query<T extends QueryResultRow>(db:PoolClient,text:string,values:unknown[]=[]):Promise<{rows:T[]}> {
    const parts=text.split(/(\$\d+)/).filter(Boolean).map(part=>/^\$\d+$/.test(part)?sql`${values[Number(part.slice(1))-1]}`:sql.raw(part));
    const result=await createOrm(db).execute(sql.join(parts,sql.raw('')));
    return {rows:result.rows as T[]};
  }
}
