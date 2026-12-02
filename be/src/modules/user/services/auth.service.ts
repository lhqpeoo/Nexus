import { compare, hash } from 'bcryptjs';
import { AppError, EmailNotVerifiedError, unauthorized } from '../../../shared/errors.js';
import { AccessTokens, opaqueToken, tokenHash } from '../../../shared/tokens.js';
import type { AuthStore, AuthTx, Principal, RequestMeta, SessionRow, UserRow } from '../types/auth.js';

export interface AuthResult { accessToken: string; accessExpiresAt: string; sessionExpiresAt: string; user: Principal; refreshToken: string }
export interface SwitchRoleResult { user: Principal; sessionExpiresAt: string }
const invalidLogin = () => new AppError(401, 'INVALID_CREDENTIALS', 'Tên đăng nhập hoặc mật khẩu không đúng.');
const active = (user: UserRow | null): user is UserRow => !!user && !user.deleted && user.status === 'ACTIVE' && (!user.emailVerificationRequired || !!user.emailVerified);
export class AuthService {
  private dummyHash = hash(opaqueToken(), 12);
  private inflightAuth = new Map<string, Promise<{ user: Principal; sessionId: string; sessionExpiresAt: string }>>();
  constructor(private store: AuthStore, private tokens: AccessTokens, private lockMinutes = 15) {}
  private async result(tx: AuthTx, user: Principal, session: SessionRow, refreshToken: string): Promise<AuthResult> {
    const now = await tx.now();
    const policy = await tx.policy();
    const end = new Date(Math.min(session.expiresAt.getTime(), now.getTime() + policy.accessMinutes * 60000));
    return { user, refreshToken, accessToken: await this.tokens.issue(user.id, session.id, end), accessExpiresAt: end.toISOString(), sessionExpiresAt: session.expiresAt.toISOString() };
  }
  async login(username: string, password: string, meta: RequestMeta): Promise<AuthResult> {
    const result = await this.store.transaction(async tx => {
      const user = await tx.userByUsername(username);
      const now = await tx.now();
      const policy = await tx.policy();
      const validHash = user && /^\$2[aby]\$\d\d\$/.test(user.passwordHash);
      const matches = await compare(password, validHash ? user.passwordHash : await this.dummyHash);
      const locked = !!user?.lockedUntil && user.lockedUntil > now;
      if (user && !user.deleted && user.status === 'ACTIVE' && user.emailVerificationRequired && !user.emailVerified && !locked && validHash && matches) {
        await tx.loginAttempt(user.id,username,false,'EMAIL_NOT_VERIFIED',meta);
        const expiresAt = new Date(now.getTime()+5*60000);
        const resendToken = await this.tokens.issueEmailResend(user.id,user.passwordHash,expiresAt);
        return new EmailNotVerifiedError({resendToken,expiresAt:expiresAt.toISOString()});
      }
      if (!active(user) || locked || !validHash || !matches) {
        if (active(user) && !locked) await tx.failedLogin(user, policy.maxAttempts, this.lockMinutes);
        await tx.loginAttempt(user?.id ?? null, username, false, locked ? 'LOCKED' : 'INVALID_CREDENTIALS', meta);
        return invalidLogin();
      }
      const activeRole = (await tx.eligibleRoles(user.id))[0];
      if (!activeRole) {
        await tx.loginAttempt(user.id, username, false, 'PERMISSION_DENIED', meta);
        return new AppError(403, 'PERMISSION_DENIED', 'Tài khoản chưa được cấp quyền đăng nhập.');
      }
      const principal = await tx.principal(user, activeRole.id);
      if (!principal.permissions.includes('AUTH.LOGIN')) {
        await tx.loginAttempt(user.id, username, false, 'PERMISSION_DENIED', meta);
        return new AppError(403, 'PERMISSION_DENIED', 'Tài khoản chưa được cấp quyền đăng nhập.');
      }
      const refreshToken = opaqueToken();
      const expiresAt = new Date(now.getTime() + policy.sessionMinutes * 60000);
      const id = await tx.newSession({ userId: user.id, activeRoleId: activeRole.id, sessionHash: tokenHash(opaqueToken()), refreshHash: tokenHash(refreshToken), expiresAt, meta });
      await tx.loginAttempt(user.id, username, true, null, meta);
      await tx.audit(user.id, 'AUTH.LOGIN', id, meta, 'UserLoggedIn');
      return this.result(tx, principal, { id, userId: user.id, activeRoleId: activeRole.id, expiresAt, revoked: false }, refreshToken);
    });
    if (result instanceof AppError) throw result;
    return result;
  }
  async refresh(rawToken: string, meta: RequestMeta, activityAgeMs?: number): Promise<AuthResult> {
    const digest = tokenHash(rawToken);
    const sessionId = await this.store.refreshSession(digest);
    if (!sessionId) throw unauthorized();
    const result = await this.store.transaction(async tx => {
      // Always lock session before token/user: serialize rotation, logout and access checks.
      const session = await tx.session(sessionId);
      const token = await tx.refresh(digest);
      const now = await tx.now();
      if (!session || !token || session.revoked || session.expiresAt <= now || token.expiresAt <= now || token.userId !== session.userId) return unauthorized();
      if (token.revoked) {
        await tx.revoke(session.id);
        await tx.audit(session.userId, 'AUTH.REFRESH_REUSE', session.id, meta);
        return unauthorized();
      }
      const user = await tx.userById(session.userId);
      if (!active(user) || (user.lockedUntil && user.lockedUntil > now)) { await tx.revoke(session.id); return unauthorized(); }
      const eligibleRoles = await tx.eligibleRoles(user.id);
      const activeRole = eligibleRoles.find((role) => role.id === session.activeRoleId) ?? eligibleRoles[0];
      if (!activeRole) {
        await tx.revoke(session.id);
        return unauthorized();
      }
      if (activeRole.id !== session.activeRoleId) {
        await tx.setActiveRole(session.id, activeRole.id);
      }
      const principal = await tx.principal(user, activeRole.id);
      if (!principal.permissions.includes('AUTH.LOGIN')) { await tx.revoke(session.id); return unauthorized(); }
      if (activityAgeMs !== undefined) {
        const { sessionMinutes } = await tx.policy();
        const expiresAt = new Date(now.getTime() + sessionMinutes * 60000 - activityAgeMs);
        if (expiresAt > session.expiresAt) {
          await tx.extendSession(session.id, expiresAt);
          session.expiresAt = expiresAt;
        }
      }
      const next = opaqueToken();
      await tx.rotate(token.id, session, tokenHash(next), meta);
      return this.result(tx, principal, session, next);
    });
    if (result instanceof AppError) throw result;
    return result;
  }
  async authenticate(accessToken: string) {
    const existing = this.inflightAuth.get(accessToken);
    if (existing) return existing;
    const promise = (async () => {
      const claim = await this.tokens.verify(accessToken);
      return this.store.transaction(async tx => {
        const session = await tx.session(claim.sessionId, false);
        const now = await tx.now();
        if (!session || session.revoked || session.expiresAt <= now || session.userId !== claim.userId) throw unauthorized();
        const user = await tx.userById(session.userId, false);
        if (!active(user) || (user.lockedUntil && user.lockedUntil > now)) throw unauthorized();
        const principal = await tx.principal(user, session.activeRoleId);
        if (!principal.permissions.includes('AUTH.LOGIN')) throw unauthorized();
        return { user: principal, sessionId: session.id, sessionExpiresAt: session.expiresAt.toISOString() };
      }, true);
    })();
    this.inflightAuth.set(accessToken, promise);
    try {
      return await promise;
    } finally {
      this.inflightAuth.delete(accessToken);
    }
  }
  async logout(accessToken: string, meta: RequestMeta) {
    const claim = await this.tokens.verify(accessToken);
    await this.store.transaction(async tx => {
      const session = await tx.session(claim.sessionId);
      if (!session || session.revoked || session.expiresAt <= await tx.now() || session.userId !== claim.userId) throw unauthorized();
      const user = await tx.userById(session.userId);
      if (!active(user)) throw unauthorized();
      const principal = await tx.principal(user, session.activeRoleId);
      if (!principal.permissions.includes('AUTH.LOGOUT')) throw new AppError(403, 'PERMISSION_DENIED', 'Bạn chưa được cấp quyền đăng xuất.');
      await tx.revoke(session.id);
      await tx.audit(user.id, 'AUTH.LOGOUT', session.id, meta, 'UserLoggedOut');
    });
  }

  async switchRole(accessToken: string, roleCode: string, meta: RequestMeta): Promise<SwitchRoleResult> {
    const claim = await this.tokens.verify(accessToken);
    return this.store.transaction(async (tx) => {
      const session = await tx.session(claim.sessionId);
      if (!session || session.revoked || session.expiresAt <= await tx.now() || session.userId !== claim.userId) {
        throw unauthorized();
      }
      const user = await tx.userById(session.userId);
      if (!active(user) || (user.lockedUntil && user.lockedUntil > await tx.now())) {
        throw unauthorized();
      }
      const activeRole = (await tx.eligibleRoles(user.id)).find((role) => role.code === roleCode);
      if (!activeRole) {
        throw new AppError(403, 'ROLE_DENIED', 'Bạn không được cấp vai trò này hoặc vai trò không có quyền đăng nhập.');
      }
      const principal = await tx.principal(user, activeRole.id);
      if (!principal.permissions.includes('AUTH.LOGIN')) {
        throw new AppError(403, 'ROLE_DENIED', 'Vai trò này hiện không có quyền đăng nhập.');
      }
      await tx.setActiveRole(session.id, activeRole.id);
      await tx.audit(user.id, 'AUTH.SWITCH_ROLE', session.id, meta, 'UserRoleSwitched', {
        activeRole: activeRole.code,
      });
      return { user: principal, sessionExpiresAt: session.expiresAt.toISOString() };
    });
  }
}
