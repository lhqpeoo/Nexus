import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { hash } from 'bcryptjs';
import request from 'supertest';
import { AuthService } from '../src/modules/user/services/auth.service.js';
import { AccessTokens } from '../src/shared/tokens.js';
import { createApp, logger } from '../src/app.js';
import { readEnv } from '../src/config/env.js';
import { MemoryStore } from './memory-store.js';
import { AppError } from '../src/shared/errors.js';
const meta={ip:'127.0.0.1',userAgent:'test',traceId:'test-trace'};
const secret='test-only-secret-'.repeat(5);const password='A-long-test-password';
let passwordHash:string;let store:MemoryStore;let service:AuthService;
beforeAll(async()=>{logger.level='silent';passwordHash=await hash(password,4);});
beforeEach(()=>{store=new MemoryStore(passwordHash);service=new AuthService(store,new AccessTokens(secret));});
const login=()=>service.login('buyer',password,meta);
describe('Auth lifecycle and authorization',()=>{
  it('returns Unicode identity and server roles, records login and outbox atomically',async()=>{
    const session=await login();expect(session.user.name).toBe('Nguyễn Văn An');expect(session.user.roles).toEqual(['BUYER']);expect(store.events).toEqual(['UserLoggedIn']);
    expect(Date.parse(session.sessionExpiresAt)-store.time.getTime()).toBe(30*60000);expect(Date.parse(session.accessExpiresAt)).toBeLessThanOrEqual(Date.parse(session.sessionExpiresAt));
    expect((await service.authenticate(session.accessToken)).user.id).toBe('1');
  });
  it('persists failed attempts and locks the fifth attempt, including concurrent requests',async()=>{
    await Promise.allSettled(Array.from({length:5},()=>service.login('buyer','wrong',meta)));
    expect(store.user.failed).toBe(5);expect(store.user.lockedUntil!.getTime()-store.time.getTime()).toBe(15*60000);
    await expect(login()).rejects.toMatchObject({status:401});expect(store.sessions.size).toBe(0);
  });
  it('allows correct password after lock expiry and resets counters',async()=>{
    store.user.failed=5;store.user.lockedUntil=new Date(store.time.getTime()-1000);await login();expect(store.user.failed).toBe(0);expect(store.user.lockedUntil).toBeNull();
  });
  it.each(['deleted','disabled','unknown','plaintext'])('rejects %s account without creating session',async(kind)=>{
    if(kind==='deleted')store.user.deleted=true;if(kind==='disabled')store.user.status='INACTIVE';if(kind==='plaintext')store.user.passwordHash=password;
    await expect(service.login(kind==='unknown'?'missing':'buyer',password,meta)).rejects.toMatchObject({status:401});expect(store.sessions.size).toBe(0);
  });
  it('denies login without AUTH.LOGIN and preserves USER without granting BUYER',async()=>{
    store.roles=['USER'];store.permissions=[];await expect(login()).rejects.toMatchObject({status:403});expect(store.sessions.size).toBe(0);
  });
  it('returns multiple assigned roles, never adds a role',async()=>{store.roles=['BUYER','SELLER'];expect((await login()).user.roles).toEqual(['BUYER','SELLER']);});
  it('selects the least-privilege default by fixed priority and only returns that role permissions',async()=>{
    store.roles=['ADMIN','SELLER','BUYER'];
    store.rolePermissions.set('BUYER',['AUTH.LOGIN','AUTH.LOGOUT','BUYER.VIEW']);
    store.rolePermissions.set('SELLER',['AUTH.LOGIN','SELLER.MANAGE']);
    store.rolePermissions.set('ADMIN',['AUTH.LOGIN','ADMIN.MANAGE']);
    const session=await login();
    expect(session.user.activeRole).toBe('BUYER');
    expect(session.user.availableRoles).toEqual(['BUYER','SELLER','ADMIN']);
    expect(session.user.permissions).toEqual(['AUTH.LOGIN','AUTH.LOGOUT','BUYER.VIEW']);
    expect(store.sessions.get('1')?.activeRoleId).toBe('BUYER');
  });
  it('uses role code as a deterministic fallback for eligible custom roles',async()=>{
    store.roles=['ZETA_CUSTOM','ALPHA_CUSTOM'];
    const first=await login();
    expect(first.user.activeRole).toBe('ALPHA_CUSTOM');
    expect(first.user.availableRoles).toEqual(['ALPHA_CUSTOM','ZETA_CUSTOM']);
  });
  it('switches roles server-side and keeps active role isolated per session',async()=>{
    store.roles=['SELLER','BUYER'];
    store.rolePermissions.set('BUYER',['AUTH.LOGIN','AUTH.LOGOUT','BUYER.VIEW']);
    store.rolePermissions.set('SELLER',['AUTH.LOGIN','AUTH.LOGOUT','SELLER.MANAGE']);
    const first=await login();
    const second=await login();
    const switched=await service.switchRole(first.accessToken,'SELLER',meta);
    expect(switched.user.activeRole).toBe('SELLER');
    expect(switched.user.permissions).toEqual(['AUTH.LOGIN','AUTH.LOGOUT','SELLER.MANAGE']);
    expect((await service.authenticate(first.accessToken)).user.activeRole).toBe('SELLER');
    expect((await service.authenticate(second.accessToken)).user.activeRole).toBe('BUYER');
    expect(store.sessions.get('1')?.activeRoleId).toBe('SELLER');
    expect(store.sessions.get('2')?.activeRoleId).toBe('BUYER');
    expect(store.events).toContain('UserRoleSwitched');
  });
  it('preserves a still-valid active role during refresh',async()=>{
    store.roles=['ADMIN','BUYER'];
    store.rolePermissions.set('BUYER',['AUTH.LOGIN','AUTH.LOGOUT','BUYER.VIEW']);
    store.rolePermissions.set('ADMIN',['AUTH.LOGIN','AUTH.LOGOUT','ADMIN.MANAGE']);
    const first=await login();
    const switched=await service.switchRole(first.accessToken,'ADMIN',meta);
    const refreshed=await service.refresh(first.refreshToken,meta);
    expect(switched.user.activeRole).toBe('ADMIN');
    expect(refreshed.user.activeRole).toBe('ADMIN');
  });
  it('falls back to the next eligible role on refresh after assignment removal',async()=>{
    store.roles=['BUYER','SELLER'];
    store.rolePermissions.set('BUYER',['AUTH.LOGIN','AUTH.LOGOUT','BUYER.VIEW']);
    store.rolePermissions.set('SELLER',['AUTH.LOGIN','AUTH.LOGOUT','SELLER.MANAGE']);
    const first=await login();
    store.roles=['SELLER'];
    const refreshed=await service.refresh(first.refreshToken,meta);
    expect(refreshed.user.activeRole).toBe('SELLER');
    expect(store.sessions.get('1')?.activeRoleId).toBe('SELLER');
    expect(refreshed.user.permissions).toEqual(['AUTH.LOGIN','AUTH.LOGOUT','SELLER.MANAGE']);
  });
  it('revokes refresh when no assigned role retains AUTH.LOGIN',async()=>{
    const first=await login();
    store.rolePermissions.set('BUYER',['AUTH.LOGOUT','PROFILE.VIEW']);
    await expect(service.refresh(first.refreshToken,meta)).rejects.toMatchObject({status:401});
    expect(store.sessions.get('1')?.revoked).toBe(true);
  });
  it('rejects switching to an unassigned role without changing the active role',async()=>{
    const first=await login();
    await expect(service.switchRole(first.accessToken,'SELLER',meta)).rejects.toMatchObject({status:403,code:'ROLE_DENIED'});
    expect(store.sessions.get('1')?.activeRoleId).toBe('BUYER');
  });
  it('rolls back active-role changes when the audit transaction fails',async()=>{
    store.roles=['BUYER','SELLER'];
    const first=await login();
    store.failAudit=true;
    await expect(service.switchRole(first.accessToken,'SELLER',meta)).rejects.toThrow('Audit write failed');
    expect(store.sessions.get('1')?.activeRoleId).toBe('BUYER');
  });
  it('does not expose or allow switching to an assigned role without AUTH.LOGIN',async()=>{
    store.roles=['BUYER','USER'];
    store.rolePermissions.set('BUYER',['AUTH.LOGIN','AUTH.LOGOUT']);
    store.rolePermissions.set('USER',['PROFILE.VIEW']);
    const first=await login();
    expect(first.user.roles).toEqual(['BUYER','USER']);
    expect(first.user.availableRoles).toEqual(['BUYER']);
    await expect(service.switchRole(first.accessToken,'USER',meta)).rejects.toMatchObject({status:403,code:'ROLE_DENIED'});
  });
  it('rolls back session on audit failure',async()=>{store.failAudit=true;await expect(login()).rejects.toThrow();expect(store.sessions.size).toBe(0);expect(store.tokens.size).toBe(0);expect(store.attempts).toHaveLength(0);});
  it('rotates refresh tokens and revokes the entire session on replay',async()=>{
    const first=await login();const second=await service.refresh(first.refreshToken,meta);expect(second.refreshToken).not.toBe(first.refreshToken);
    await expect(service.refresh(first.refreshToken,meta)).rejects.toMatchObject({status:401});
    await expect(service.refresh(second.refreshToken,meta)).rejects.toMatchObject({status:401});await expect(service.authenticate(second.accessToken)).rejects.toMatchObject({status:401});
  });
  it('serializes concurrent refresh; replay invalidates session',async()=>{
    const first=await login();const results=await Promise.allSettled([service.refresh(first.refreshToken,meta),service.refresh(first.refreshToken,meta)]);
    expect(results.filter(r=>r.status==='fulfilled')).toHaveLength(1);expect(store.sessions.get('1')?.revoked).toBe(true);
  });
  it('does not extend idle expiry during a background refresh',async()=>{const first=await login();store.time=new Date(store.time.getTime()+10*60000);const second=await service.refresh(first.refreshToken,meta);expect(second.sessionExpiresAt).toBe(first.sessionExpiresAt);});
  it('keeps an active session past its initial deadline and expires it after 30 idle minutes', async () => {
    const first = await login();
    const activityAt = store.time.getTime() + 25 * 60000;
    store.time = new Date(activityAt + 5000);
    const refreshed = await service.refresh(first.refreshToken, meta, 5000);
    const expiresAt = activityAt + 30 * 60000;
    expect(Date.parse(refreshed.sessionExpiresAt)).toBe(expiresAt);
    expect(store.sessions.get('1')?.expiresAt.getTime()).toBe(expiresAt);
    store.time = new Date(Date.parse(first.sessionExpiresAt) + 60000);
    await expect(service.authenticate(refreshed.accessToken)).resolves.toMatchObject({ sessionExpiresAt: refreshed.sessionExpiresAt });
    const staleActivity = await service.refresh(refreshed.refreshToken, meta, 15 * 60000);
    expect(staleActivity.sessionExpiresAt).toBe(refreshed.sessionExpiresAt);
    store.time = new Date(expiresAt);
    await expect(service.refresh(staleActivity.refreshToken, meta, 0)).rejects.toMatchObject({ status: 401 });
    await expect(service.authenticate(staleActivity.accessToken)).rejects.toMatchObject({ status: 401 });
  });
  it('denies expired sessions and unknown refresh tokens',async()=>{const first=await login();store.time=new Date(store.time.getTime()+31*60000);await expect(service.refresh(first.refreshToken,meta)).rejects.toMatchObject({status:401});await expect(service.authenticate(first.accessToken)).rejects.toMatchObject({status:401});await expect(service.refresh('unknown',meta)).rejects.toMatchObject({status:401});});
  it('rechecks permissions and account status on authenticated requests',async()=>{const first=await login();store.permissions=[];await expect(service.authenticate(first.accessToken)).rejects.toMatchObject({status:401});await expect(service.refresh(first.refreshToken,meta)).rejects.toMatchObject({status:401});});
  it('revokes refresh when account disabled',async()=>{const first=await login();store.user.status='INACTIVE';await expect(service.refresh(first.refreshToken,meta)).rejects.toMatchObject({status:401});expect(store.sessions.get('1')?.revoked).toBe(true);});
  it('logout revokes access and refresh, records event, rejects duplicate invalid session',async()=>{const first=await login();await service.logout(first.accessToken,meta);await expect(service.authenticate(first.accessToken)).rejects.toMatchObject({status:401});await expect(service.refresh(first.refreshToken,meta)).rejects.toMatchObject({status:401});await expect(service.logout(first.accessToken,meta)).rejects.toMatchObject({status:401});expect(store.events).toEqual(['UserLoggedIn','UserLoggedOut']);});
  it('denies logout without privilege',async()=>{const first=await login();store.permissions=['AUTH.LOGIN'];await expect(service.logout(first.accessToken,meta)).rejects.toMatchObject({status:403});expect(store.sessions.get('1')?.revoked).toBe(false);});
  it('rejects tampered and foreign JWTs',async()=>{await expect(service.authenticate('bad-token')).rejects.toMatchObject({status:401});const forged=await new AccessTokens('different'.repeat(8)).issue('1','1',new Date(Date.now()+60000));await expect(service.authenticate(forged)).rejects.toMatchObject({status:401});});
});
describe('HTTP contracts',()=>{
  const app=()=>createApp(service,{origin:'http://localhost:8443',secure:true});
  const post=(path:string)=>request(app()).post('/api/v1/auth'+path).set('Origin','http://localhost:8443').set('X-Nexus-Request','1');
  it('validates DTO and blocks cross-origin mutations',async()=>{
    expect((await request(app()).post('/api/v1/auth/login').send({})).status).toBe(403);
    const bad=await post('/login').send({username:'buyer',password,role:'ADMIN'});expect(bad.status).toBe(400);expect(bad.body).toMatchObject({code:'VALIDATION_ERROR',traceId:expect.any(String)});
  });
  it('sets secure HttpOnly cookie, keeps refresh out of JSON, supports me and logout',async()=>{
    const response=await post('/login').send({username:'buyer',password});expect(response.status).toBe(200);expect(response.body.refreshToken).toBeUndefined();
    const cookie=response.headers['set-cookie'][0];expect(cookie).toContain('HttpOnly');expect(cookie).toContain('Secure');expect(cookie).toContain('SameSite=Strict');
    const me=await request(app()).get('/api/v1/auth/me').set('Authorization',`Bearer ${response.body.accessToken}`);expect(me.status).toBe(200);expect(me.body.user.passwordHash).toBeUndefined();
    const out=await post('/logout').set('Authorization',`Bearer ${response.body.accessToken}`).send({});expect(out.status).toBe(204);
    expect(out.headers['set-cookie'][0]).toContain('nexus_refresh=;');
    expect((await request(app()).get('/api/v1/auth/me').set('Authorization',`Bearer ${response.body.accessToken}`)).status).toBe(401);
    expect((await post('/refresh').set('Cookie',cookie.split(';')[0]).send({})).status).toBe(401);
  });
  it('switch-role validates input and updates the authenticated session role',async()=>{
    const session=await login();
    const invalid=await post('/switch-role').set('Authorization',`Bearer ${session.accessToken}`).send({roleCode:'SELLER',extra:true});
    expect(invalid.status).toBe(400);
    store.roles=['BUYER','SELLER'];
    const switched=await post('/switch-role').set('Authorization',`Bearer ${session.accessToken}`).send({roleCode:'SELLER'});
    expect(switched.status).toBe(200);
    expect(switched.body.user).toMatchObject({activeRole:'SELLER',roles:['BUYER','SELLER']});
    expect((await service.authenticate(session.accessToken)).user.activeRole).toBe('SELLER');
  });
  it('limits repeated login requests with a stable 429 contract',async()=>{
    vi.spyOn(service,'login').mockRejectedValue(new AppError(401,'INVALID_CREDENTIALS','Invalid'));
    const target=app();let status=0;
    for(let i=0;i<31;i++){const res=await request(target).post('/api/v1/auth/login').set('Origin','http://localhost:8443').set('X-Nexus-Request','1').send({username:'buyer',password});status=res.status;if(i===30)expect(res.body.code).toBe('RATE_LIMITED');}
    expect(status).toBe(429);
  });
  it.each(['BUYER','SELLER','ADMIN','SUPPORT'])('protects %s portal on server',async(role)=>{
    store.roles=[role];const session=await login();
    expect((await request(app()).get(`/api/v1/auth/portals/${role}`).set('Authorization',`Bearer ${session.accessToken}`)).status).toBe(200);
    const other=role==='ADMIN'?'BUYER':'ADMIN';expect((await request(app()).get(`/api/v1/auth/portals/${other}`).set('Authorization',`Bearer ${session.accessToken}`)).status).toBe(403);
  });
  it('refresh requires cookie and clears invalid cookie',async()=>{expect((await post('/refresh').send({})).status).toBe(401);const res=await post('/refresh').set('Cookie',`nexus_refresh=${'a'.repeat(43)}`).send({});expect(res.status).toBe(401);expect(res.headers['set-cookie']).toBeDefined();});
  it('returns 401 for missing bearer and 403 for missing PROFILE.VIEW',async()=>{expect((await request(app()).get('/api/v1/auth/me')).status).toBe(401);const session=await login();store.permissions=['AUTH.LOGIN'];expect((await request(app()).get('/api/v1/auth/me').set('Authorization',`Bearer ${session.accessToken}`)).status).toBe(403);});
  it('does not leak exceptions and returns stable 404',async()=>{store.failAudit=true;const res=await post('/login').send({username:'buyer',password});expect(res.status).toBe(503);expect(JSON.stringify(res.body)).not.toContain('Audit write failed');expect((await request(app()).get('/missing')).status).toBe(404);});
});
describe('Configuration',()=>{
  it('fails without secrets and does not echo them',()=>{expect(()=>readEnv({DB_PASSWORD:'sensitive'})).toThrow('JWT_SECRET');});
  it('reads SePay API credentials without exposing their values in validation errors',()=>{
    const env=readEnv({
      JWT_SECRET:secret,
      SEPAY_API_TOKEN:'sepay-test-token',
      SEPAY_WEBHOOK_API_KEY:'sepay-webhook-test-key',
    });
    expect(env.SEPAY_API_TOKEN).toBe('sepay-test-token');
    expect(env.SEPAY_WEBHOOK_API_KEY).toBe('sepay-webhook-test-key');
    expect(()=>readEnv({JWT_SECRET:secret,SEPAY_API_TOKEN:' '})).toThrow('SEPAY_API_TOKEN');
  });
  it('requires valid production TLS',()=>{expect(()=>readEnv({DB_PASSWORD:'test',JWT_SECRET:secret,NODE_ENV:'production'})).toThrow();});
  it.each(['MB', 'MBBank', 'VCB', 'TCB', 'ACB', 'ICB', '970422'])(
    'accepts VietQR bank identifier %s',
    bankId => {
      const env = readEnv({
        JWT_SECRET: secret,
        VIETQR_BANK_ID: bankId,
        VIETQR_BANK_NAME: 'Test Bank',
        VIETQR_ACCOUNT_NO: '1234567890',
        VIETQR_ACCOUNT_NAME: 'Test Account',
      });
      expect(env.VIETQR_BANK_ID).toBe(bankId);
    },
  );
  it('identifies the missing bank name in partial VietQR configuration',()=>{
    const development = {
      JWT_SECRET:secret,
      VIETQR_BANK_ID:'MBBank',
      VIETQR_ACCOUNT_NO:'1234567890',
      VIETQR_ACCOUNT_NAME:'Test Account',
    };
    expect(readEnv(development).VIETQR_BANK_ID).toBe('MBBank');
    expect(()=>readEnv({
      ...development,
      NODE_ENV:'production',
      FRONTEND_ORIGIN:'https://nexus.example',
      DATABASE_URL:'postgres://user:pass@localhost/nexus',
      PAYMENT_CALLBACK_SECRET:'payment-callback-secret-at-least-32-characters',
    })).toThrow('VIETQR_BANK_NAME');
  });
});
