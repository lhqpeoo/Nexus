import 'dotenv/config';
import { describe,expect,it,vi } from 'vitest';
import type { Pool } from 'pg';
import { hash } from 'bcryptjs';
import request from 'supertest';
import { AdminDashboardRepository,dashboardChange,dashboardTimestamp } from '../src/modules/admin/admin-dashboard-repository.js';
import { adminDashboardQueryDto } from '../src/modules/admin/admin-dto.js';
import { AdminService } from '../src/modules/admin/admin-service.js';
import type { AdminRepository } from '../src/modules/admin/admin-types.js';
import { PgAdminRepository } from '../src/modules/admin/admin-repository.js';
import { DrizzleAdminRepository } from '../src/modules/admin/drizzle-admin-repository.js';
import { createApp,logger } from '../src/app.js';
import { AuthService } from '../src/modules/user/services/auth.service.js';
import { AccessTokens } from '../src/shared/tokens.js';
import { MemoryStore } from './memory-store.js';
import { createPool } from '../src/db/pool.js';
import { readEnv } from '../src/config/env.js';

function fixture(fail=false) {
  const query=vi.fn(async(sql:string,values?:unknown[]):Promise<{rows:Record<string,unknown>[]} >=>{
    if(sql.includes('WITH period'))return {rows:[{from:'2030-01-01 00:00:00',to:'2030-01-01 12:00:00',previousFrom:'2029-12-31 12:00:00'}]};
    if(sql.includes('AS "previousGmv"'))return {rows:[{gmv:'200000.00',previousGmv:'100000.00',orders:2,previousOrders:1,users:0,previousUsers:0,activeAuctions:1}]};
    if(sql.includes('WITH days')){if(fail)throw Error('Database unavailable');return {rows:[{date:'2030-01-01',gmv:'200000.00',orders:2,bids:3}]};}
    if(sql.includes('GROUP BY status'))return {rows:[{status:'COMPLETED',count:2}]};
    if(sql.includes('FROM event_logs e'))return {rows:[{eventId:'opaque-event',type:'InvoiceGenerated',title:'Invoice created',module:'ORDER',actor:'System',occurredAt:null}]};
    if(sql.includes('FROM integration_outbox'))return {rows:[{pending:4,failed:1,oldestPendingAt:null}]};
    return {rows:[]};
  });
  const release=vi.fn(),pool={connect:async()=>({query,release})} as unknown as Pool;
  return {query,release,pool,repo:new AdminDashboardRepository(pool)};
}
describe('Admin dashboard real-data contract',()=>{
  it('handles missing timestamps and correct changes without invented growth',()=>{
    expect(dashboardTimestamp(null)).toBeNull();expect(dashboardTimestamp('2030-01-01 00:00:00')).toBe('2030-01-01T00:00:00.000Z');
    expect(dashboardChange(0,0)).toBe(0);expect(dashboardChange(1,0)).toBeNull();expect(dashboardChange(200,100)).toBe(100);expect(dashboardChange(0,100)).toBe(-100);
    expect(dashboardChange(99999999999999999999n,99999999999999999999n)).toBe(0);
  });
  it.each(['today','7days','30days'] as const)('uses a consistent read-only snapshot for %s and returns no fabricated health data',async(range)=>{
    const f=fixture(),result=await f.repo.getDashboard(range);
    expect(result.metrics.gmv).toEqual({value:'200000',previous:'100000',change:100});expect(result.metrics.orders.change).toBe(100);
    expect(result.recentEvents[0]?.occurredAt).toBeNull();expect(result.systemHealth).toEqual([]);expect(result.outbox).toEqual({pending:4,failed:1,oldestPendingAt:null});
    expect(result.range.key).toBe(range);expect(result.chartSeries[0]?.gmv).toBe('200000');
    expect(f.query).toHaveBeenCalledWith('BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY');expect(f.query).toHaveBeenCalledWith('COMMIT');expect(f.release).toHaveBeenCalledOnce();
    expect(f.query.mock.calls.some(([sql])=>/\b(INSERT|UPDATE|DELETE)\b/.test(sql))).toBe(false);
    const eventSql=f.query.mock.calls.find(([sql])=>sql.includes('FROM event_logs e'))?.[0];expect(eventSql).toContain('COALESCE(e.occurred_at,e.created_at)');expect(eventSql).toContain('NULLS LAST');
  });
  it('rolls back failed reads, releases the pool client and rejects unknown filters',async()=>{
    const f=fixture(true);await expect(f.repo.getDashboard('today')).rejects.toThrow('Database unavailable');expect(f.query).toHaveBeenCalledWith('ROLLBACK');expect(f.release).toHaveBeenCalledOnce();
    await expect(f.repo.getDashboard('bad')).rejects.toMatchObject({status:400});
    expect(adminDashboardQueryDto.safeParse({timeRange:'yesterday'}).success).toBe(false);expect(adminDashboardQueryDto.safeParse({sellerId:'2'}).success).toBe(false);
  });
  it('requires staff authentication and sends the real response envelope without secrets',async()=>{
    logger.level='silent';const f=fixture(),users=new MemoryStore(await hash('dashboard-password',4));users.roles=['ADMIN'];
    const auth=new AuthService(users,new AccessTokens('admin-dashboard-secret-'.repeat(4)));
    const login=await auth.login('buyer','dashboard-password',{ip:'127.0.0.1',userAgent:'test',traceId:'test'});
    const service=new AdminService({getDashboard:(range:string)=>f.repo.getDashboard(range)} as unknown as AdminRepository);
    const app=createApp(auth,{origin:'http://localhost:8443',secure:false,admin:service});
    expect((await request(app).get('/api/v1/admin/dashboard')).status).toBe(401);
    const api=(path:string)=>request(app).get('/api/v1/admin/dashboard'+path).set('Authorization',`Bearer ${login.accessToken}`);
    const result=await api('?timeRange=today');expect(result.status).toBe(200);expect(result.body).toMatchObject({statusCode:200,message:'Success',data:{range:{key:'today'}}});expect(result.body.traceId).toBeTruthy();
    expect((await api('?timeRange=bad')).status).toBe(400);
    users.roles=['BUYER'];users.permissions.push('USER.VIEW');expect((await api('')).status).toBe(403);
  });
});
describe.skipIf(process.env.NEXUS_ADMIN_DASHBOARD_SQL_TEST!=='1')('Admin dashboard read-only DEV SQL/Drizzle parity',()=>{
  it('reads all periods including events with missing occurred_at without changing history',async()=>{
    const pool=createPool(readEnv(process.env));
    try {
      const env=await pool.query("SELECT config_value FROM system_configs WHERE config_key='SYSTEM_ENV'");if(JSON.parse(env.rows[0]?.config_value??'null')!=='DEV')throw Error('DEV database required');
      for(const repo of [new PgAdminRepository(pool),new DrizzleAdminRepository(pool)])for(const range of ['today','7days','30days']){
        const result=await repo.getDashboard(range);expect(result.chartSeries).toHaveLength(range==='today'?1:range==='7days'?7:30);
        expect(result.chartSeries.reduce((sum,p)=>sum+BigInt(p.gmv),0n).toString()).toBe(result.metrics.gmv.value);
        expect(result.orderStatuses.reduce((sum,p)=>sum+p.count,0)).toBe(result.metrics.orders.value);
        expect(result.metrics.activeAuctions).toBeGreaterThanOrEqual(0);expect(result.recentEvents.every(e=>e.occurredAt===null||Number.isFinite(Date.parse(e.occurredAt)))).toBe(true);
      }
    } finally{await pool.end();}
  },60000);
});
