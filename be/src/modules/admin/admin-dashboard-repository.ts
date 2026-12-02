import type { Pool, PoolClient } from 'pg';
import { AppError } from '../../shared/errors.js';
import { wholeVnd } from '../../shared/utils/numeric-parser.js';
import { utcTimestamp } from '../../shared/utc-timestamp.js';
import type { AdminDashboardResponseDto } from './admin-types.js';

export const dashboardTimestamp = (value: Date | string | null): string | null => value == null ? null : utcTimestamp(value);
export function dashboardChange(current: bigint | number,previous: bigint | number): number | null {
  const a=BigInt(current),b=BigInt(previous);
  return b===0n?(a===0n?0:null):Number((a-b)*10000n/b)/100;
}
interface Bounds { from:string;to:string;previousFrom:string }
interface Statistics { gmv:string;previousGmv:string;orders:number;previousOrders:number;users:number;previousUsers:number;activeAuctions:number }
export class AdminDashboardRepository {
  constructor(private pool:Pool) {}
  async getDashboard(timeRange:string):Promise<AdminDashboardResponseDto> {
    if(!['today','7days','30days'].includes(timeRange))throw new AppError(400,'VALIDATION_ERROR','Khoảng thời gian chưa hợp lệ.');
    const key=timeRange as 'today'|'7days'|'30days',days=key==='today'?1:key==='7days'?7:30;
    const db=await this.pool.connect();
    try {
      const start=performance.now();await db.query('SELECT 1');const latencyMs=Math.round(performance.now()-start);
      await db.query('BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY');
      await db.query("SET LOCAL statement_timeout='15s'");await db.query("SET LOCAL TIME ZONE 'UTC'");
      const bounds=(await db.query<Bounds>(`WITH period AS (SELECT clock_timestamp() AT TIME ZONE 'UTC' AS finish),
        span AS (SELECT date_trunc('day',finish)-($1::int-1)*interval '1 day' AS begin,finish FROM period)
        SELECT begin::text AS "from",finish::text AS "to",(begin-(finish-begin))::text AS "previousFrom" FROM span`,[days])).rows[0]!;
      const values=[bounds.from,bounds.to,bounds.previousFrom];
      const stats=await this.statistics(db,values);
      const result:AdminDashboardResponseDto={
        generatedAt:utcTimestamp(bounds.to),range:{key,from:utcTimestamp(bounds.from),to:utcTimestamp(bounds.to),previousFrom:utcTimestamp(bounds.previousFrom),timezone:'UTC'},
        metrics:{gmv:{value:wholeVnd(stats.gmv).toString(),previous:wholeVnd(stats.previousGmv).toString(),change:dashboardChange(wholeVnd(stats.gmv),wholeVnd(stats.previousGmv))},
          orders:{value:stats.orders,previous:stats.previousOrders,change:dashboardChange(stats.orders,stats.previousOrders)},
          users:{value:stats.users,previous:stats.previousUsers,change:dashboardChange(stats.users,stats.previousUsers)},activeAuctions:stats.activeAuctions},
        chartSeries:await this.chart(db,values.slice(0,2)),orderStatuses:await this.statuses(db,values.slice(0,2)),
        topAuctions:await this.auctions(db),recentEvents:await this.events(db,values.slice(0,2)),
        database:{latencyMs,checkedAt:utcTimestamp(bounds.to)},systemHealth:await this.health(db),outbox:await this.outbox(db),
      };
      await db.query('COMMIT');return result;
    } catch(error){await db.query('ROLLBACK').catch(()=>undefined);throw error;} finally{db.release();}
  }
  private async statistics(db:PoolClient,values:string[]):Promise<Statistics> {
    return (await db.query<Statistics>(`SELECT
      COALESCE((SELECT sum(total_amount) FROM orders WHERE status='COMPLETED' AND COALESCE(completed_at,created_at)>=$1::timestamp AND COALESCE(completed_at,created_at)<$2::timestamp),0)::text AS gmv,
      COALESCE((SELECT sum(total_amount) FROM orders WHERE status='COMPLETED' AND COALESCE(completed_at,created_at)>=$3::timestamp AND COALESCE(completed_at,created_at)<$1::timestamp),0)::text AS "previousGmv",
      (SELECT count(*)::int FROM orders WHERE created_at>=$1::timestamp AND created_at<$2::timestamp) AS orders,
      (SELECT count(*)::int FROM orders WHERE created_at>=$3::timestamp AND created_at<$1::timestamp) AS "previousOrders",
      (SELECT count(*)::int FROM users WHERE deleted_at IS NULL AND created_at>=$1::timestamp AND created_at<$2::timestamp) AS users,
      (SELECT count(*)::int FROM users WHERE deleted_at IS NULL AND created_at>=$3::timestamp AND created_at<$1::timestamp) AS "previousUsers",
      (SELECT count(*)::int FROM auctions WHERE status='ACTIVE' AND start_at<=$2::timestamp AND end_at>$2::timestamp) AS "activeAuctions"`,values)).rows[0]!;
  }
  private async chart(db:PoolClient,values:string[]) {
    const rows=(await db.query<{date:string;gmv:string;orders:number;bids:number}>(`WITH days AS (SELECT generate_series(date_trunc('day',$1::timestamp),date_trunc('day',$2::timestamp),interval '1 day') AS day),
      revenue AS (SELECT date_trunc('day',COALESCE(completed_at,created_at)) AS day,sum(total_amount) AS value FROM orders WHERE status='COMPLETED' AND COALESCE(completed_at,created_at)>=$1::timestamp AND COALESCE(completed_at,created_at)<$2::timestamp GROUP BY 1),
      purchases AS (SELECT date_trunc('day',created_at) AS day,count(*)::int AS value FROM orders WHERE created_at>=$1::timestamp AND created_at<$2::timestamp GROUP BY 1),
      bids AS (SELECT date_trunc('day',placed_at) AS day,count(*)::int AS value FROM auction_bids WHERE status='VALID' AND placed_at>=$1::timestamp AND placed_at<$2::timestamp GROUP BY 1)
      SELECT to_char(d.day,'YYYY-MM-DD') AS date,COALESCE(r.value,0)::text AS gmv,COALESCE(p.value,0) AS orders,COALESCE(b.value,0) AS bids
      FROM days d LEFT JOIN revenue r USING(day) LEFT JOIN purchases p USING(day) LEFT JOIN bids b USING(day) ORDER BY d.day`,values)).rows;
    return rows.map(row=>({...row,gmv:wholeVnd(row.gmv).toString()}));
  }
  private async statuses(db:PoolClient,values:string[]) {
    return (await db.query<{status:string;count:number}>('SELECT status,count(*)::int AS count FROM orders WHERE created_at>=$1::timestamp AND created_at<$2::timestamp GROUP BY status ORDER BY count DESC,status',values)).rows;
  }
  private async auctions(db:PoolClient) {
    const rows=(await db.query<AdminDashboardResponseDto['topAuctions'][number]>(`SELECT a.uuid::text AS "auctionId",a.auction_code AS code,p.product_name AS "productName",a.starting_price::text AS "startingPrice",a.current_price::text AS "currentPrice",
      (SELECT count(*)::int FROM auction_bids b WHERE b.auction_id=a.auction_id AND b.status='VALID') AS "bidCount",a.end_at::text AS "endAt"
      FROM auctions a JOIN products p ON p.product_id=a.product_id AND p.deleted_at IS NULL
      WHERE a.status='ACTIVE' AND a.start_at<=CURRENT_TIMESTAMP AT TIME ZONE 'UTC' AND a.end_at>CURRENT_TIMESTAMP AT TIME ZONE 'UTC'
      ORDER BY "bidCount" DESC,a.end_at,a.auction_id LIMIT 5`)).rows;
    return rows.map(row=>({...row,startingPrice:wholeVnd(row.startingPrice).toString(),currentPrice:wholeVnd(row.currentPrice).toString(),endAt:utcTimestamp(row.endAt)}));
  }
  private async events(db:PoolClient,values:string[]) {
    const rows=(await db.query<AdminDashboardResponseDto['recentEvents'][number]>(`SELECT md5(e.event_log_id::text||':'||COALESCE(e.event_id,'')) AS "eventId",e.event_type AS type,COALESCE(e.message,e.event_type) AS title,e.aggregate_type AS module,
      COALESCE(u.full_name,'Hệ thống') AS actor,COALESCE(e.occurred_at,e.created_at)::text AS "occurredAt"
      FROM event_logs e LEFT JOIN users u ON u.user_id=e.operator_user_id
      WHERE e.deleted_at IS NULL AND COALESCE(e.occurred_at,e.created_at)>=$1::timestamp AND COALESCE(e.occurred_at,e.created_at)<$2::timestamp
      ORDER BY COALESCE(e.occurred_at,e.created_at) DESC NULLS LAST,e.event_log_id DESC LIMIT 8`,values)).rows;
    return rows.map(row=>({...row,occurredAt:dashboardTimestamp(row.occurredAt)}));
  }
  private async health(db:PoolClient) {
    const rows=(await db.query<AdminDashboardResponseDto['systemHealth'][number]>(`SELECT DISTINCT ON(component_name) component_name AS component,status,latency_ms AS "latencyMs",checked_at::text AS "checkedAt"
      FROM system_health_checks ORDER BY component_name,checked_at DESC NULLS LAST,health_check_id DESC LIMIT 12`)).rows;
    return rows.map(row=>({...row,checkedAt:dashboardTimestamp(row.checkedAt)}));
  }
  private async outbox(db:PoolClient) {
    const row=(await db.query<AdminDashboardResponseDto['outbox']>(`SELECT count(*) FILTER(WHERE status NOT IN ('PUBLISHED','PROCESSED','COMPLETED','FAILED','DEAD_LETTER'))::int AS pending,
      count(*) FILTER(WHERE status IN ('FAILED','DEAD_LETTER'))::int AS failed,min(created_at) FILTER(WHERE status NOT IN ('PUBLISHED','PROCESSED','COMPLETED','FAILED','DEAD_LETTER'))::text AS "oldestPendingAt" FROM integration_outbox`)).rows[0]!;
    return {...row,oldestPendingAt:dashboardTimestamp(row.oldestPendingAt)};
  }
}
