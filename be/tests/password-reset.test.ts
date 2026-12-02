import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { compare, hash } from 'bcryptjs';
import request from 'supertest';
import { createApp, logger } from '../src/app.js';
import { AccessTokens } from '../src/shared/tokens.js';
import { AuthService } from '../src/modules/user/services/auth.service.js';
import { PasswordResetService, resetRequestMessage } from '../src/modules/user/services/password-reset.service.js';
import { forgotPasswordDto, resetPasswordDto } from '../src/modules/user/dto/password-reset.dto.js';
import { MemoryStore } from './memory-store.js';
import { PasswordResetMemoryStore } from './password-reset-memory-store.js';

const secret = 'password-reset-test-only-'.repeat(4);
const oldPassword = 'Old-password-123';
const newPassword = 'New-password-456';
const meta = { ip: '127.0.0.1', userAgent: 'reset test', traceId: 'test-reset' };
let originalHash: string;
let auth: MemoryStore; let store: PasswordResetMemoryStore; let tokens: AccessTokens;
let service: PasswordResetService; let login: AuthService; let configured: boolean; let deliveredCode: string;
const send = vi.fn();
const deliveryFailure = vi.fn();
const payload = (code = deliveredCode) => ({ email: auth.user.email, code, password: newPassword, confirmPassword: newPassword });
beforeAll(async () => { originalHash = await hash(oldPassword, 12); logger.level = 'silent'; });
beforeEach(() => {
  auth = new MemoryStore(originalHash); auth.permissions.push('PROFILE.RESET_PASSWORD');
  store = new PasswordResetMemoryStore(auth); tokens = new AccessTokens(secret); configured = true; deliveredCode = '';
  send.mockReset().mockImplementation(async (_email: string, code: string) => { deliveredCode = code; });
  deliveryFailure.mockReset();
  service = new PasswordResetService(store, { configured: () => configured, sendPasswordReset: send }, tokens, deliveryFailure);
  login = new AuthService(auth, tokens);
});

describe('Password reset OTP lifecycle', () => {
  it('sends a six-digit code but persists only purpose/account/password-bound hashes', async () => {
    expect(await service.request(auth.user.email)).toEqual({ message: resetRequestMessage });
    expect(send).toHaveBeenCalledWith(auth.user.email, expect.stringMatching(/^[0-9]{6}$/), 5);
    expect(store.otps[0].digest).toHaveLength(64); expect(store.otps[0].tokenHash).toHaveLength(64);
    expect(store.otps[0].expires.getTime() - store.otps[0].created.getTime()).toBe(300000);
    expect(store.otps[0].digest).not.toBe(tokens.emailOtpHash(auth.user.username, deliveredCode));
    expect(store.otps[0].digest).not.toBe(tokens.passwordResetOtpHash('999', auth.user.email, originalHash, deliveredCode));
    expect(JSON.stringify(await service.request('absent@example.invalid'))).not.toContain(deliveredCode);
  });
  it('uses the same generic response for absent, deleted, disabled, unauthorized, throttled and SMTP-failed requests', async () => {
    const expected = { message: resetRequestMessage };
    expect(await service.request('absent@example.invalid')).toEqual(expected);
    auth.user.deleted = true; expect(await service.request(auth.user.email)).toEqual(expected); auth.user.deleted = false;
    auth.user.status = 'INACTIVE'; expect(await service.request(auth.user.email)).toEqual(expected); auth.user.status = 'ACTIVE';
    auth.permissions = []; expect(await service.request(auth.user.email)).toEqual(expected); auth.permissions = ['PROFILE.RESET_PASSWORD'];
    expect(send).not.toHaveBeenCalled();
    send.mockRejectedValueOnce(new Error('SMTP internal diagnostic'));
    expect(await service.request(auth.user.email)).toEqual(expected);
    expect(await service.request(auth.user.email)).toEqual(expected); expect(send).toHaveBeenCalledTimes(1);
    expect(deliveryFailure).toHaveBeenCalledOnce(); expect(deliveryFailure).toHaveBeenCalledWith();
  });
  it('fails safely without SMTP configuration before issuing a code', async () => {
    configured = false;
    await expect(service.request(auth.user.email)).rejects.toMatchObject({ code: 'EMAIL_NOT_CONFIGURED' });
    expect(store.otps).toHaveLength(0);
  });
  it('enforces the durable 60-second cooldown and five issuances per hour', async () => {
    await service.request(auth.user.email);
    await Promise.all([service.request(auth.user.email), service.request(auth.user.email)]);
    expect(send).toHaveBeenCalledTimes(1);
    for (let i = 0; i < 5; i++) { auth.time = new Date(auth.time.getTime() + 60001); await service.request(auth.user.email); }
    expect(send).toHaveBeenCalledTimes(5); expect(store.otps).toHaveLength(5);
    auth.time = new Date(auth.time.getTime() + 3600000); await service.request(auth.user.email);
    expect(send).toHaveBeenCalledTimes(6);
  });
  it('persists five wrong attempts and rejects the correct code once exhausted', async () => {
    await service.request(auth.user.email);
    const wrong = deliveredCode === '000000' ? '000001' : '000000';
    for (let i = 0; i < 5; i++) await expect(service.reset(payload(wrong), meta)).rejects.toMatchObject({ code: 'PASSWORD_RESET_INVALID' });
    expect(store.otps[0]).toMatchObject({ attempts: 5, revoked: true });
    await expect(service.reset(payload(), meta)).rejects.toMatchObject({ code: 'PASSWORD_RESET_INVALID' });
    expect(auth.user.passwordHash).toBe(originalHash);
  });
  it('expires exactly at five minutes and does not accept codes for a different email', async () => {
    await service.request(auth.user.email);
    await expect(service.reset({ ...payload(), email: 'other@example.invalid' }, meta)).rejects.toMatchObject({ code: 'PASSWORD_RESET_INVALID' });
    auth.time = new Date(auth.time.getTime() + 300000);
    await expect(service.reset(payload(), meta)).rejects.toMatchObject({ code: 'PASSWORD_RESET_INVALID' });
  });
  it('invalidates older codes on resend and allows only one concurrent reset', async () => {
    await service.request(auth.user.email); const first = deliveredCode;
    auth.time = new Date(auth.time.getTime() + 60001); await service.request(auth.user.email);
    expect(store.otps[0].revoked).toBe(true);
    if (first !== deliveredCode) await expect(service.reset(payload(first), meta)).rejects.toMatchObject({ code: 'PASSWORD_RESET_INVALID' });
    const results = await Promise.allSettled([service.reset(payload(), meta), service.reset(payload(), meta)]);
    expect(results.filter(r => r.status === 'fulfilled')).toHaveLength(1);
    expect(auth.events.filter(e => e === 'UserPasswordReset')).toHaveLength(1);
  });
  it('updates the password and revokes all sessions/refresh tokens without changing lockout or email verification', async () => {
    const sessions = await Promise.all([login.login('buyer', oldPassword, meta), login.login('buyer', oldPassword, meta)]);
    await service.request(auth.user.email);
    auth.user.lockedUntil = new Date(auth.time.getTime() + 600000); auth.user.failed = 5;
    auth.user.emailVerificationRequired = true; auth.user.emailVerified = false;
    await service.reset(payload(), meta);
    expect(await compare(newPassword, auth.user.passwordHash)).toBe(true);
    expect(await compare(oldPassword, auth.user.passwordHash)).toBe(false);
    expect(auth.user).toMatchObject({ failed: 5, emailVerified: false, emailVerificationRequired: true });
    expect(auth.user.lockedUntil).not.toBeNull();
    for (const session of sessions) {
      await expect(login.authenticate(session.accessToken)).rejects.toMatchObject({ status: 401 });
      await expect(login.refresh(session.refreshToken, meta)).rejects.toMatchObject({ status: 401 });
    }
    expect(auth.audits).toContain('PROFILE.RESET_PASSWORD'); expect(auth.events).toContain('UserPasswordReset');
    expect(store.otps[0].used).toBe(true);
    await expect(service.reset(payload(), meta)).rejects.toMatchObject({ code: 'PASSWORD_RESET_INVALID' });
  });
  it('rejects the old password and permits login with the new one after reset', async () => {
    await service.request(auth.user.email); await service.reset(payload(), meta);
    await expect(login.login('buyer', oldPassword, meta)).rejects.toMatchObject({ code: 'INVALID_CREDENTIALS' });
    expect((await login.login('buyer', newPassword, meta)).user.id).toBe(auth.user.id);
  });
  it.each(['deleted', 'disabled', 'permission', 'passwordChanged'] as const)('rechecks eligibility after issuance: %s', async kind => {
    await service.request(auth.user.email);
    if (kind === 'deleted') auth.user.deleted = true;
    if (kind === 'disabled') auth.user.status = 'INACTIVE';
    if (kind === 'permission') auth.permissions = [];
    if (kind === 'passwordChanged') auth.user.passwordHash = 'different-password-hash';
    await expect(service.reset(payload(), meta)).rejects.toMatchObject({ code: 'PASSWORD_RESET_INVALID' });
    expect(auth.events).not.toContain('UserPasswordReset');
  });
  it('refuses an unsupported password policy without consuming a correct OTP', async () => {
    await service.request(auth.user.email); store.passwordPolicy = 'UNSUPPORTED';
    await expect(service.reset(payload(), meta)).rejects.toMatchObject({ code: 'PASSWORD_RESET_POLICY_INVALID' });
    expect(store.otps[0].used).toBe(false); expect(auth.user.passwordHash).toBe(originalHash);
  });
  it.each(['password', 'sessions', 'audit', 'outbox'] as const)('rolls back every effect on %s failure', async stage => {
    await login.login('buyer', oldPassword, meta); await service.request(auth.user.email); store.failAt = stage;
    await expect(service.reset(payload(), meta)).rejects.toThrow();
    expect(auth.user.passwordHash).toBe(originalHash); expect(store.otps[0].used).toBe(false);
    expect([...auth.sessions.values()].every(s => !s.revoked)).toBe(true);
    expect([...auth.tokens.values()].every(t => !t.revoked)).toBe(true);
    expect(auth.events).not.toContain('UserPasswordReset');
  });
});

describe('Password reset HTTP contracts', () => {
  function app() { return createApp(login, { origin: 'https://nexus.example.invalid', secure: true, passwordReset: service }); }
  const post = (instance: ReturnType<typeof app>, path: string) => request(instance).post(`/api/v1/auth/${path}`).set('Origin', 'https://nexus.example.invalid').set('X-Nexus-Request', '1');
  it('normalizes email and rejects weak/mismatched/oversized UTF-8 passwords, malformed OTPs and extra fields', () => {
    expect(forgotPasswordDto.parse({ email: ' BUYER@example.invalid ' }).email).toBe('buyer@example.invalid');
    for (const changes of [{ password: 'weak', confirmPassword: 'weak' }, { confirmPassword: 'mismatch' }, { code: '12345' }, { code: 'abcdef' }, { role: 'ADMIN' }, { password: 'Aa1' + 'ế'.repeat(24), confirmPassword: 'Aa1' + 'ế'.repeat(24) }])
      expect(resetPasswordDto.safeParse({ ...payload('012345'), ...changes }).success).toBe(false);
  });
  it('accepts an anonymous request without exposing OTP or issuing a session, then resets with the mailed OTP', async () => {
    const instance = app();
    const first = await post(instance, 'forgot-password').send({ email: auth.user.email.toUpperCase() });
    expect(first.status).toBe(202); expect(first.body).toEqual({ message: resetRequestMessage }); expect(first.headers['set-cookie']).toBeUndefined();
    const result = await post(instance, 'reset-password').send(payload());
    expect(result.status).toBe(200); expect(Object.keys(result.body)).toEqual(['message']);
    expect(result.headers['set-cookie']).toBeUndefined(); expect(auth.sessions.size).toBe(0);
  });
  it('rejects missing Origin/header, malformed input and GET mutations', async () => {
    const instance = app();
    expect((await request(instance).post('/api/v1/auth/forgot-password').send({ email: auth.user.email })).status).toBe(403);
    expect((await post(instance, 'forgot-password').send({ email: 'invalid' })).status).toBe(400);
    expect((await post(instance, 'reset-password').send({ ...payload('123456'), confirmPassword: 'wrong' })).status).toBe(400);
    expect((await request(instance).get('/api/v1/auth/reset-password')).status).toBe(404);
    expect(send).not.toHaveBeenCalled();
  });
  it('uses a bounded IP limiter with the standard error shape', async () => {
    const instance = app();
    for (let i = 0; i < 30; i++) expect((await post(instance, 'forgot-password').send({ email: 'absent@example.invalid' })).status).toBe(202);
    const result = await post(instance, 'forgot-password').send({ email: auth.user.email });
    expect(result.status).toBe(429); expect(result.body).toMatchObject({ code: 'RATE_LIMITED', traceId: expect.any(String) });
  });
});
