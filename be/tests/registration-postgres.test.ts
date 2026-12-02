import 'dotenv/config';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type pg from 'pg';
import request from 'supertest';
import { createApp, logger } from '../src/app.js';
import { readEnv } from '../src/config/env.js';
import { createPool } from '../src/db/pool.js';
import { PgAuthStore } from '../src/modules/user/repositories/auth.repository.js';
import { PgRegistrationStore } from '../src/modules/user/repositories/registration.repository.js';
import { AuthService } from '../src/modules/user/services/auth.service.js';
import { RegistrationService } from '../src/modules/user/services/registration.service.js';
import { AccessTokens, tokenHash } from '../src/shared/tokens.js';

// Opt-in DEV verification. The migration must already be approved/applied.
// Use real SQL inside an outer rollback transaction; never send real email.
// These tests verify SQL/HTTP behavior, not multi-connection concurrency or SMTP delivery.
describe.skipIf(process.env.NEXUS_REGISTRATION_SQL_TEST !== '1')('Registration on PostgreSQL DEV (rolled back)',()=>{
  let pool:pg.Pool;let client:pg.PoolClient;let app:ReturnType<typeof createApp>;let origin:string;let link='';let registration:RegistrationService;
  const suffix=Date.now().toString();
  const input={username:`nexus_registration_test_${suffix}`,name:'Kiểm thử đăng ký',email:`registration-${suffix}@example.invalid`,phone:`9${suffix}`,identityNumber:`DEV-REGISTER-${suffix}`,gender:'UNSPECIFIED',dateOfBirth:'2000-01-01',address:'Địa chỉ kiểm thử DEV',password:'Registration-test-123',confirmPassword:'Registration-test-123'};
  const post=(path:string)=>request(app).post('/api/v1/auth'+path).set('Origin',origin).set('X-Nexus-Request','1');
  beforeAll(async()=>{
    logger.level='silent';const env=readEnv(process.env);
    if(env.NODE_ENV!=='development')throw new Error('DEV environment required');
    pool=createPool(env);client=await pool.connect();
    const guard=await client.query<{value:string}>("SELECT config_value AS value FROM system_configs WHERE config_key='SYSTEM_ENV'");
    if(guard.rows[0]?.value!=='"DEV"')throw new Error('DEV database required');
    await client.query('BEGIN');
    // Each application transaction is a real savepoint within this isolated test.
    // No schema migration or lasting account/audit/outbox write occurs here.
    const adapter={
      query:(text:string,values?:unknown[])=>client.query(text,values),
      connect:async()=>({
        query:async(text:string,values?:unknown[])=>{
          if(text==='BEGIN')return client.query('SAVEPOINT nexus_registration_test');
          if(text==='COMMIT')return client.query('RELEASE SAVEPOINT nexus_registration_test');
          if(text==='ROLLBACK'){
            await client.query('ROLLBACK TO SAVEPOINT nexus_registration_test');
            return client.query('RELEASE SAVEPOINT nexus_registration_test');
          }
          return client.query(text,values);
        },
        release:()=>{},
      }),
    } as unknown as pg.Pool;
    const tokens=new AccessTokens(env.JWT_SECRET);
    const auth=new AuthService(new PgAuthStore(adapter),tokens,env.AUTH_LOCKOUT_MINUTES);
    origin=new URL(env.FRONTEND_ORIGIN).origin;
    registration=new RegistrationService(new PgRegistrationStore(adapter),{configured:()=>true,send:async(_email,url)=>{link=url;}},tokens);
    app=createApp(auth,{origin,secure:false,registration});
  },30000);
  afterAll(async()=>{if(client){await client.query('ROLLBACK').catch(()=>{});client.release();}if(pool)await pool.end();});
  it('registers a Unicode BUYER, enforces uniqueness, verifies email, logs in and revokes tokens on logout',async()=>{
    const registered=await post('/register').send(input);expect(registered.status).toBe(202);expect(registered.body.emailDelivery).toBe('sent');
    const raw=link;
    const profile=await client.query<{name:string;address:string;required:boolean;role:string}>(
      `SELECT u.full_name AS name,a.address_line AS address,u.email_verification_required AS required,r.role_code AS role
       FROM users u JOIN user_addresses a ON a.user_id=u.user_id JOIN user_roles ur ON ur.user_id=u.user_id JOIN roles r ON r.role_id=ur.role_id WHERE u.username=$1`,[input.username]);
    expect(profile.rows[0]).toMatchObject({name:input.name,address:input.address,required:true,role:'BUYER'});
    const stored=await client.query<{hash:string}>('SELECT otp_hash AS hash FROM email_verification_tokens WHERE user_id=(SELECT user_id FROM users WHERE username=$1)',[input.username]);expect(stored.rows[0]?.hash).toMatch(/^[a-f0-9]{64}$/);
    for(const field of ['username','email','phone','identityNumber'] as const){
      const another={...input,username:`different_${field}_${suffix}`,email:`${field}-${suffix}@example.invalid`,phone:`8${suffix}`,identityNumber:`DEV-DIFFERENT-${suffix}`,[field]:input[field]};
      const duplicate=await post('/register').send(another);expect(duplicate.status).toBe(409);expect(duplicate.body.code).toBe('ACCOUNT_EXISTS');
    }
    const pending=await post('/login').send({username:input.username,password:input.password});expect(pending.status).toBe(403);expect(pending.body.code).toBe('EMAIL_NOT_VERIFIED');
    expect(pending.body.verificationChallenge.resendToken).toEqual(expect.any(String));
    const challenge=pending.body.verificationChallenge.resendToken;
    const wrong=raw==='000000'?'000001':'000000';
    for(let i=0;i<5;i++)expect((await post('/verify-email').send({username:input.username,code:wrong})).status).toBe(400);
    const exhausted=await client.query<{attempts:number;revoked:boolean}>(
      'SELECT failed_attempts AS attempts,(revoked_at IS NOT NULL) AS revoked FROM email_verification_tokens WHERE user_id=(SELECT user_id FROM users WHERE username=$1)',[input.username]);
    expect(exhausted.rows[0]).toEqual({attempts:5,revoked:true});
    expect((await post('/verify-email').send({username:input.username,code:raw})).status).toBe(400);
    await expect(registration.resendWithChallenge(challenge)).rejects.toMatchObject({code:'VERIFICATION_RATE_LIMITED'});
    // Only age this transaction's disposable test token to exercise the real cooldown/success paths.
    await client.query("UPDATE email_verification_tokens SET created_at=clock_timestamp()-interval '61 seconds' WHERE user_id=(SELECT user_id FROM users WHERE username=$1)",[input.username]);
    expect((await registration.resendWithChallenge(challenge)).emailDelivery).toBe('sent');
    const latestRaw=link;expect(latestRaw).not.toBe(raw);
    expect((await post('/verify-email').send({username:input.username,code:raw})).status).toBe(400);
    expect((await post('/verify-email').send({username:input.username,code:latestRaw})).status).toBe(200);
    expect((await post('/verify-email').send({username:input.username,code:latestRaw})).status).toBe(400);
    await expect(registration.resendWithChallenge(challenge)).rejects.toMatchObject({code:'RESEND_CHALLENGE_INVALID'});
    const login=await post('/login').send({username:input.username.toUpperCase(),password:input.password});expect(login.status).toBe(200);expect(login.body.user.roles).toEqual(['BUYER']);
    const cookie=login.headers['set-cookie'][0].split(';')[0];
    const out=await post('/logout').set('Authorization',`Bearer ${login.body.accessToken}`).send({});expect(out.status).toBe(204);
    expect((await request(app).get('/api/v1/auth/me').set('Authorization',`Bearer ${login.body.accessToken}`)).status).toBe(401);
    expect((await post('/refresh').set('Cookie',cookie).send({})).status).toBe(401);
  },45000);
});
