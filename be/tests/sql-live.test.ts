import 'dotenv/config';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import sql from 'mssql';
import { readEnv } from '../src/config/env.js';
import { createPool } from '../src/db/pool.js';
import { SqlAuthStore } from '../src/modules/user/repositories/auth.repository.js';
import { AuthService } from '../src/modules/user/services/auth.service.js';
import { AccessTokens } from '../src/shared/tokens.js';
// Opt-in only: sessions/login_attempts/audit/outbox for approved DEV accounts.
// No schema changes, production targets, cleanup or password changes.
describe.skipIf(process.env.NEXUS_SQL_TEST !== '1')('Live SQL Server v3 auth',()=>{
  let pool:sql.ConnectionPool;let service:AuthService;let password:string;
  const meta={ip:'127.0.0.1',userAgent:'Nexus DEV integration test',traceId:'dev-sql-auth-test'};
  beforeAll(async()=>{
    const env=readEnv(process.env);
    if(env.NODE_ENV!=='development'||env.DB_SERVER!=='localhost'||env.DB_NAME!=='nexus_marketplace')throw new Error('DEV localhost only');
    password=process.env.DEV_ACCOUNT_PASSWORD??'';if(!password)throw new Error('Missing DEV_ACCOUNT_PASSWORD');
    pool=createPool(env);await pool.connect();
    const result=await pool.request().query<{value:string}>("SELECT config_value AS value FROM dbo.system_configs WHERE config_key='SYSTEM_ENV'");
    if(JSON.parse(result.recordset[0]?.value??'null')!=='DEV')throw new Error('Database is not DEV');
    service=new AuthService(new SqlAuthStore(pool),new AccessTokens(env.JWT_SECRET),env.AUTH_LOCKOUT_MINUTES);
  });
  afterAll(async()=>{await pool?.close();});
  it.each(['ADMIN','BUYER','SELLER','SUPPORT'])('login, refresh and logout with actual %s SQL records',async(role)=>{
    const first=await service.login(`nexus_${role.toLowerCase()}_dev`,password,meta);
    try {
      expect(first.user.roles).toContain(role);
      expect((await service.authenticate(first.accessToken)).user.id).toBe(first.user.id);
      const next=await service.refresh(first.refreshToken,meta);
      await service.logout(next.accessToken,meta);
      await expect(service.authenticate(next.accessToken)).rejects.toMatchObject({status:401});
      await expect(service.refresh(next.refreshToken,meta)).rejects.toMatchObject({status:401});
    } finally { await service.logout(first.accessToken,meta).catch(()=>undefined); }
  });
  it('serializes two refresh requests and commits replay revocation in SQL',async()=>{
    const first=await service.login('nexus_buyer_dev',password,meta);
    try {
      const result=await Promise.allSettled([service.refresh(first.refreshToken,meta),service.refresh(first.refreshToken,meta)]);
      expect(result.filter(r=>r.status==='fulfilled')).toHaveLength(1);
      const failed=result.find(r=>r.status==='rejected');expect(failed?.status==='rejected'&&failed.reason.status).toBe(401);
      await expect(service.authenticate(first.accessToken)).rejects.toMatchObject({status:401});
    } finally { await service.logout(first.accessToken,meta).catch(()=>undefined); }
  });
});
