import { beforeEach, describe, expect, it, vi } from 'vitest';
import request from 'supertest';
import { compare } from 'bcryptjs';
import { createApp, logger } from '../src/app.js';
import { AuthService } from '../src/modules/user/services/auth.service.js';
import { RegistrationService } from '../src/modules/user/services/registration.service.js';
import { registrationDto } from '../src/modules/user/dto/registration.dto.js';
import { AccessTokens, tokenHash } from '../src/shared/tokens.js';
import { readEnv } from '../src/config/env.js';
import { MemoryStore } from './memory-store.js';
import { RegistrationMemoryStore } from './registration-memory-store.js';

const origin='http://localhost:8443';
const meta={ip:'127.0.0.1',userAgent:'test',traceId:'test-registration'};
const input={username:'newbuyer',name:'Nguyễn Văn An',email:'buyer@example.invalid',phone:'0901234567',identityNumber:'123456789012',gender:'UNSPECIFIED' as const,dateOfBirth:'2000-01-01',address:'123 Đường Nguyễn Huệ, TP. Hồ Chí Minh',password:'Safe-password-123',confirmPassword:'Safe-password-123'};
let auth:MemoryStore;let store:RegistrationMemoryStore;let service:RegistrationService;let authService:AuthService;let tokens:AccessTokens;
let mail:{configured:()=>boolean;send:ReturnType<typeof vi.fn>};
beforeEach(()=>{
  logger.level='silent';auth=new MemoryStore('unused');store=new RegistrationMemoryStore(auth);
  mail={configured:()=>true,send:vi.fn(async()=>undefined)};
  tokens=new AccessTokens('test-secret-for-registration-'.repeat(4));
  service=new RegistrationService(store,mail,tokens);authService=new AuthService(auth,tokens);
});
const token=()=>String(mail.send.mock.calls.at(-1)![1]);
const verify=(code:string,metaArg=meta)=>service.verify(input.username,code,metaArg);
const app=()=>createApp(authService,{origin,secure:true,registration:service});
const post=(target:ReturnType<typeof app>,path:string)=>request(target).post('/api/v1/auth'+path).set('Origin',origin).set('X-Nexus-Request','1');

describe('Registration and email verification',()=>{
  it('mails a six-digit OTP, stores a keyed digest and expires it after five minutes',async()=>{
    const result=await service.register(input,meta);
    expect(token()).toMatch(/^[0-9]{6}$/);
    expect(mail.send.mock.calls[0]![2]).toBe(5);
    expect(store.tokens[0]!.otpDigest).toBe(tokens.emailOtpHash(input.username,token()));
    expect(store.tokens[0]!.otpDigest).not.toBe(tokenHash(token()));
    expect(result.verificationChallenge?.resendToken).toEqual(expect.any(String));
    auth.time=new Date(auth.time.getTime()+5*60000);
    await expect(verify(token())).rejects.toMatchObject({code:'VERIFICATION_INVALID'});
  });
  it('durably revokes an OTP after five wrong attempts and allows a fresh code after resend',async()=>{
    await service.register(input,meta);const correct=token();const wrong=correct==='000000'?'000001':'000000';
    for(let i=0;i<5;i++)await expect(verify(wrong)).rejects.toMatchObject({code:'VERIFICATION_INVALID'});
    expect(store.tokens[0]!.attempts).toBe(5);expect(store.tokens[0]!.revoked).toBe(true);
    await expect(verify(correct)).rejects.toMatchObject({code:'VERIFICATION_INVALID'});
    auth.time=new Date(auth.time.getTime()+61000);await service.resend(input.username,input.password);
    await verify(token());expect(auth.user.emailVerified).toBe(true);
  });
  it('scopes OTPs to the account and accepts the correct code after four wrong attempts',async()=>{
    await service.register(input,meta);const correct=token();const wrong=correct==='000000'?'000001':'000000';
    await expect(service.verify('another-user',correct,meta)).rejects.toMatchObject({code:'VERIFICATION_INVALID'});
    expect(store.tokens[0]!.attempts).toBe(0);
    for(let i=0;i<4;i++)await expect(verify(wrong)).rejects.toMatchObject({code:'VERIFICATION_INVALID'});
    await verify(correct);expect(auth.user.emailVerified).toBe(true);
  });
  it('rejects old link payloads and malformed OTPs at the API boundary',async()=>{
    const target=app();
    for(const payload of [{token:'a'.repeat(43)},{username:input.username,code:123456},{username:input.username,code:'12345'},{username:input.username,code:'abcdef'}])
      expect((await post(target,'/verify-email').send(payload)).status).toBe(400);
  });
  it('resends from a pending login challenge without asking for credentials again and keeps cooldown',async()=>{
    await service.register(input,meta);auth.time=new Date(auth.time.getTime()+61000);
    const target=app();
    const login=await post(target,'/login').send({username:input.username,password:input.password});
    expect(login.status).toBe(403);const challenge=login.body.verificationChallenge;
    expect(challenge.resendToken).toEqual(expect.any(String));expect(Date.parse(challenge.expiresAt)).toBeGreaterThan(Date.now());
    expect(login.body.accessToken).toBeUndefined();expect(login.headers['set-cookie']).toBeUndefined();expect(auth.sessions.size).toBe(0);
    expect(JSON.stringify(challenge)).not.toContain(auth.user.passwordHash);expect(JSON.stringify(challenge)).not.toContain(input.password);
    const resent=await post(target,'/resend-verification').send({resendToken:challenge.resendToken});
    expect(resent.status).toBe(202);expect(resent.body.emailDelivery).toBe('sent');expect(mail.send).toHaveBeenCalledTimes(2);
    const repeat=await post(target,'/resend-verification').send({resendToken:challenge.resendToken});expect(repeat.status).toBe(429);
    await expect(authService.authenticate(challenge.resendToken)).rejects.toMatchObject({status:401});
    await verify(token(),meta);
    expect((await post(target,'/resend-verification').send({resendToken:challenge.resendToken})).status).toBe(401);
  });
  it('does not issue a resend challenge after incorrect credentials or for a locked account',async()=>{
    await service.register(input,meta);const target=app();
    const wrong=await post(target,'/login').send({username:input.username,password:'wrong'});expect(wrong.status).toBe(401);expect(wrong.body.verificationChallenge).toBeUndefined();
    auth.user.lockedUntil=new Date(auth.time.getTime()+60000);
    const locked=await post(target,'/login').send({username:input.username,password:input.password});expect(locked.status).toBe(401);expect(locked.body.verificationChallenge).toBeUndefined();
  });
  it('rejects expired, forged, foreign-purpose and password-invalidated resend challenges',async()=>{
    await service.register(input,meta);
    const expired=await tokens.issueEmailResend(auth.user.id,auth.user.passwordHash,new Date(Date.now()-1000));
    await expect(service.resendWithChallenge(expired)).rejects.toMatchObject({code:'RESEND_CHALLENGE_INVALID'});
    const access=await tokens.issue(auth.user.id,'1',new Date(Date.now()+60000));
    await expect(service.resendWithChallenge(access)).rejects.toMatchObject({code:'RESEND_CHALLENGE_INVALID'});
    const valid=await tokens.issueEmailResend(auth.user.id,auth.user.passwordHash,new Date(Date.now()+300000));
    const parts=valid.split('.');parts[1]=Buffer.from(JSON.stringify({sub:'999',proof:'a'.repeat(43)})).toString('base64url');
    await expect(service.resendWithChallenge(parts.join('.'))).rejects.toMatchObject({code:'RESEND_CHALLENGE_INVALID'});
    store.users.get(input.username)!.passwordHash='changed-password-hash';
    await expect(service.resendWithChallenge(valid)).rejects.toMatchObject({code:'RESEND_CHALLENGE_INVALID'});
    expect(mail.send).toHaveBeenCalledTimes(1);
  });
  it('rechecks locked/deleted account eligibility and rejects switching challenge recipient',async()=>{
    await service.register(input,meta);const target=app();
    const challenge=await tokens.issueEmailResend(auth.user.id,auth.user.passwordHash,new Date(Date.now()+300000));
    const mixed=await post(target,'/resend-verification').send({resendToken:challenge,username:'another-user',password:input.password});expect(mixed.status).toBe(400);
    store.users.get(input.username)!.active=false;
    await expect(service.resendWithChallenge(challenge)).rejects.toMatchObject({code:'RESEND_CHALLENGE_INVALID'});
    expect(mail.send).toHaveBeenCalledTimes(1);
  });
  it('persists Unicode profile, hashes password/token and emits UserRegistered without opening a session',async()=>{
    const result=await service.register(input,meta);
    expect(result.emailDelivery).toBe('sent');expect(store.profiles[0]!.address).toBe(input.address);
    expect(auth.user.name).toBe(input.name);expect(await compare(input.password,auth.user.passwordHash)).toBe(true);
    expect(auth.user.passwordHash).not.toBe(input.password);expect(store.tokens[0]!.digest).toBeTruthy();
    expect(store.tokens[0]!.digest).not.toBe(token());expect(auth.events).toEqual(['UserRegistered']);expect(auth.sessions.size).toBe(0);
    expect(JSON.stringify(result)).not.toContain(token());expect(JSON.stringify(result)).not.toContain(input.password);
  });
  it('blocks login, refresh and access before verification, then allows login and logout',async()=>{
    const target=app();const registered=await post(target,'/register').send(input);expect(registered.status).toBe(202);
    expect(registered.headers['set-cookie']).toBeUndefined();
    const pending=await post(target,'/login').send({username:input.username,password:input.password});expect(pending.status).toBe(403);expect(pending.body.code).toBe('EMAIL_NOT_VERIFIED');
    const verified=await post(target,'/verify-email').send({username:input.username,code:token()});expect(verified.status).toBe(200);
    const login=await post(target,'/login').send({username:input.username,password:input.password});expect(login.status).toBe(200);expect(login.body.user.roles).toEqual(['BUYER']);
    const cookie=login.headers['set-cookie'][0].split(';')[0];
    const logout=await post(target,'/logout').set('Authorization',`Bearer ${login.body.accessToken}`).send({});expect(logout.status).toBe(204);
    expect((await post(target,'/refresh').set('Cookie',cookie).send({})).status).toBe(401);
    expect((await request(target).get('/api/v1/auth/me').set('Authorization',`Bearer ${login.body.accessToken}`)).status).toBe(401);
  });
  it('existing accounts retain their login behavior while pending users cannot refresh or authenticate',async()=>{
    await service.register(input,meta);auth.user.emailVerified=true;
    const first=await authService.login(input.username,input.password,meta);auth.user.emailVerified=false;
    await expect(authService.authenticate(first.accessToken)).rejects.toMatchObject({status:401});
    await expect(authService.refresh(first.refreshToken,meta)).rejects.toMatchObject({status:401});
  });
  it('refuses to create an account when SMTP is unconfigured',async()=>{
    mail.configured=()=>false;await expect(service.register(input,meta)).rejects.toMatchObject({status:503,code:'EMAIL_NOT_CONFIGURED'});
    expect(store.profiles).toHaveLength(0);expect(mail.send).not.toHaveBeenCalled();
  });
  it('honors disabled registration and rejects incompatible role/password policy',async()=>{
    store.policy.allowed=false;await expect(service.register(input,meta)).rejects.toMatchObject({status:403});
    store.policy.allowed=true;store.policy.role='ADMIN';await expect(service.register(input,meta)).rejects.toMatchObject({status:503});
    store.policy.role='BUYER';store.policy.passwordPolicy='UNKNOWN';await expect(service.register(input,meta)).rejects.toMatchObject({status:503});
    expect(store.profiles).toHaveLength(0);
  });
  it('rejects a future date of birth without creating a user',async()=>{
    await expect(service.register({...input,dateOfBirth:'2099-01-01'},meta)).rejects.toMatchObject({status:400});expect(store.profiles).toHaveLength(0);
  });
  it('rolls back profile, role, token and event when audit fails',async()=>{
    store.failAudit=true;await expect(service.register(input,meta)).rejects.toThrow('Audit failed');
    expect(store.profiles).toHaveLength(0);expect(store.tokens).toHaveLength(0);expect(auth.events).toHaveLength(0);expect(mail.send).not.toHaveBeenCalled();
  });
  it('preserves pending registration on SMTP failure and permits a credential-protected resend',async()=>{
    mail.send.mockRejectedValueOnce(new Error('smtp secret must not leak'));
    const result=await service.register(input,meta);expect(result.emailDelivery).toBe('failed');expect(JSON.stringify(result)).not.toContain('smtp secret');expect(store.profiles).toHaveLength(1);
    auth.time=new Date(auth.time.getTime()+61000);
    expect((await service.resend(input.username,input.password)).emailDelivery).toBe('unknown');expect(mail.send).toHaveBeenCalledTimes(2);
    await verify(token(),meta);expect(auth.user.emailVerified).toBe(true);
  });
  it('rejects expired, fabricated, replayed and superseded tokens',async()=>{
    await service.register(input,meta);const old=token();
    await expect(verify('a'.repeat(43),meta)).rejects.toMatchObject({status:400});
    auth.time=new Date(auth.time.getTime()+61000);await service.resend(input.username,input.password);
    await expect(verify(old,meta)).rejects.toMatchObject({status:400});
    const next=token();auth.time=new Date(auth.time.getTime()+31*60000);
    await expect(verify(next,meta)).rejects.toMatchObject({status:400});
    await service.resend(input.username,input.password);const fresh=token();await verify(fresh,meta);
    await expect(verify(fresh,meta)).rejects.toMatchObject({status:400});
  });
  it('consumes one concurrent verification and rolls back consumption if audit fails',async()=>{
    await service.register(input,meta);store.failAudit=true;
    await expect(verify(token(),meta)).rejects.toThrow();expect(auth.user.emailVerified).toBe(false);expect(store.tokens[0]!.consumed).toBe(false);
    store.failAudit=false;const results=await Promise.allSettled([verify(token(),meta),verify(token(),meta)]);
    expect(results.filter(result=>result.status==='fulfilled')).toHaveLength(1);expect(auth.audits.filter(action=>action==='USER.EMAIL.VERIFY')).toHaveLength(1);
  });
  it('requires credentials for resend and enforces a durable cooldown',async()=>{
    await service.register(input,meta);
    const unknown=await service.resend('missing','wrong');const wrong=await service.resend(input.username,'wrong');expect(unknown).toEqual(wrong);expect(mail.send).toHaveBeenCalledTimes(1);
    await expect(service.resend(input.username,input.password)).rejects.toMatchObject({status:429});
    expect(store.tokens).toHaveLength(1);
  });
  it.each(['username','email','phone','identityNumber'] as const)('rejects duplicate %s without sending another email',async(field)=>{
    await service.register(input,meta);
    const another={...input,username:'different',email:'other@example.invalid',phone:'0907654321',identityNumber:'987654321012',[field]:input[field]};
    await expect(service.register(another,meta)).rejects.toMatchObject({status:409});expect(store.profiles).toHaveLength(1);expect(mail.send).toHaveBeenCalledTimes(1);
  });
});

describe('Registration transport and configuration',()=>{
  it('normalizes email/username and validates password, confirmation, profile and unknown role fields',()=>{
    expect(registrationDto.parse({...input,email:' BUYER@EXAMPLE.INVALID ',username:' NewBuyer '}).email).toBe(input.email);
    expect(registrationDto.safeParse({...input,role:'ADMIN'}).success).toBe(false);
    for(const change of [{password:'weak',confirmPassword:'weak'},{confirmPassword:'mismatch'},{name:''},{email:'bad'},{phone:'letters'},{dateOfBirth:'2000-02-30'},{password:'Á'.repeat(40)+'aA1',confirmPassword:'Á'.repeat(40)+'aA1'}])
      expect(registrationDto.safeParse({...input,...change}).success).toBe(false);
  });
  it('blocks cross-origin requests, missing/invalid fields and GET token consumption',async()=>{
    const target=app();expect((await request(target).post('/api/v1/auth/register').send(input)).status).toBe(403);
    expect((await post(target,'/register').send({...input,role:'ADMIN'})).status).toBe(400);
    expect((await post(target,'/verify-email').send({token:'bad'})).status).toBe(400);
    expect((await request(target).get('/api/v1/auth/verify-email?token='+ 'a'.repeat(43))).status).toBe(404);
  });
  it('bounds public registration requests',async()=>{
    const target=app();for(let i=0;i<5;i++)await post(target,'/register').send({});
    const response=await post(target,'/register').send({});expect(response.status).toBe(429);expect(response.body.code).toBe('RATE_LIMITED');
  });
  it('permits fully absent SMTP but rejects partial configuration without exposing secrets',()=>{
    const base={JWT_SECRET:'test-secret-'.repeat(6)};
    expect(readEnv({...base,SMTP_HOST:'',SMTP_USER:'',SMTP_PASSWORD:'',SMTP_FROM:''}).SMTP_HOST).toBeUndefined();
    expect(()=>readEnv({...base,SMTP_PASSWORD:'private-secret'})).toThrow('SMTP_HOST');
    expect(()=>readEnv({...base,SMTP_PASSWORD:'private-secret'})).not.toThrow('private-secret');
  });
});
