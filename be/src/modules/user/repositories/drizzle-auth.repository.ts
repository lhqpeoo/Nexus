import { and, asc, eq, inArray, isNull, sql } from 'drizzle-orm';
import type pg from 'pg';
import { createOrm, type OrmDatabase } from '../../../db/orm.js';
import {
  auditLogs,
  integrationOutbox,
  loginAttempts,
  permissions,
  refreshTokens,
  rolePermissions,
  roles,
  systemConfigs,
  userRoles,
  users,
  userSessions,
} from '../../../db/schema.js';
import type {
  ActiveRoleRow,
  AuthEvent,
  AuthStore,
  AuthTx,
  NewSession,
  Policy,
  Principal,
  RefreshRow,
  RequestMeta,
  SessionRow,
  UserRow,
} from '../types/auth.js';

class DrizzleAuthTx implements AuthTx {
  private readonly orm: OrmDatabase;

  constructor(private readonly client: pg.Pool | pg.PoolClient) {
    this.orm = createOrm(client);
  }

  async now() {
    const res = await this.orm.execute<{ now: Date | string }>(sql`SELECT NOW() AS now`);
    return new Date(res.rows[0]!.now);
  }

  async policy(): Promise<Policy> {
    const rows = await this.orm
      .select({ key: systemConfigs.configKey, value: systemConfigs.configValue })
      .from(systemConfigs)
      .where(
        and(
          inArray(systemConfigs.configKey, [
            'SESSION_TIMEOUT_MINUTES',
            'ACCESS_TOKEN_EXPIRY_MINUTES',
            'MAX_LOGIN_ATTEMPTS',
          ]),
          eq(systemConfigs.isSecret, false),
        ),
      );
    const values = new Map(rows.map((r) => [r.key, Number(JSON.parse(r.value))]));
    const get = (key: string) => {
      const value = values.get(key);
      if (!value || !Number.isSafeInteger(value) || value > 1440) {
        throw new Error('Invalid auth policy');
      }
      return value;
    };
    return {
      sessionMinutes: get('SESSION_TIMEOUT_MINUTES'),
      accessMinutes: get('ACCESS_TOKEN_EXPIRY_MINUTES'),
      maxAttempts: get('MAX_LOGIN_ATTEMPTS'),
    };
  }

  private async user(column: 'username' | 'user_id', value: string, lock = true): Promise<UserRow | null> {
    const baseQuery = this.orm
      .select({
        id: sql<string>`${users.userId}::text`,
        username: users.username,
        name: users.fullName,
        email: users.email,
        passwordHash: users.passwordHash,
        status: users.status,
        deleted: sql<boolean>`(${users.deletedAt} IS NOT NULL)`,
        failed: users.failedLoginAttempts,
        lockedUntil: users.lockedUntil,
        emailVerificationRequired: sql<boolean>`COALESCE((to_jsonb(users)->>'email_verification_required')::boolean, false)`,
        emailVerified: sql<boolean>`(to_jsonb(users)->>'email_verified_at') IS NOT NULL`,
      })
      .from(users)
      .where(
        column === 'username'
          ? sql`lower(btrim(${users.username})) = lower(${value})`
          : sql`${users.userId}::text = ${value}`,
      );
    const rows = lock ? await baseQuery.for('update') : await baseQuery;
    return rows[0] ?? null;
  }

  userByUsername(username: string) {
    return this.user('username', username, true);
  }

  userById(id: string, lock = true) {
    return this.user('user_id', id, lock);
  }

  async eligibleRoles(userId: string): Promise<ActiveRoleRow[]> {
    const rows = await this.orm
      .select({
        id: sql<string>`${roles.roleId}::text`,
        code: roles.roleCode,
      })
      .from(userRoles)
      .innerJoin(roles, eq(roles.roleId, userRoles.roleId))
      .innerJoin(rolePermissions, eq(rolePermissions.roleId, roles.roleId))
      .innerJoin(permissions, eq(permissions.permissionId, rolePermissions.permissionId))
      .where(
        and(
          eq(userRoles.userId, userId),
          isNull(roles.deletedAt),
          eq(permissions.permissionCode, 'AUTH.LOGIN'),
        ),
      )
      .groupBy(roles.roleId, roles.roleCode)
      .orderBy(
        sql`CASE ${roles.roleCode}
          WHEN 'BUYER' THEN 0
          WHEN 'SELLER' THEN 1
          WHEN 'SUPPORT' THEN 2
          WHEN 'ADMIN' THEN 3
          ELSE 4
        END`,
        asc(roles.roleCode),
      );
    return rows;
  }

  async principal(user: UserRow, activeRoleId: string | null): Promise<Principal> {
    const [roleRows, eligibleRoles, permissionRows] = await Promise.all([
      this.orm
        .select({
          id: sql<string>`${roles.roleId}::text`,
          role: roles.roleCode,
        })
        .from(userRoles)
        .innerJoin(roles, eq(roles.roleId, userRoles.roleId))
        .where(and(eq(userRoles.userId, user.id), isNull(roles.deletedAt)))
        .orderBy(asc(roles.roleCode)),
      this.eligibleRoles(user.id),
      activeRoleId
        ? this.orm
            .selectDistinct({ permission: permissions.permissionCode })
            .from(userRoles)
            .innerJoin(roles, and(eq(roles.roleId, userRoles.roleId), isNull(roles.deletedAt)))
            .innerJoin(rolePermissions, eq(rolePermissions.roleId, roles.roleId))
            .innerJoin(permissions, eq(permissions.permissionId, rolePermissions.permissionId))
            .where(and(eq(userRoles.userId, user.id), eq(userRoles.roleId, activeRoleId)))
            .orderBy(asc(permissions.permissionCode))
        : Promise.resolve([]),
    ]);

    return {
      id: user.id,
      username: user.username,
      name: user.name,
      email: user.email,
      roles: roleRows.map((r) => r.role),
      availableRoles: eligibleRoles.map((role) => role.code),
      activeRole: roleRows.find((r) => r.id === activeRoleId)?.role ?? null,
      permissions: permissionRows.map((r) => r.permission),
    };
  }

  async failedLogin(user: UserRow, maxAttempts: number, lockMinutes: number) {
    await this.orm
      .update(users)
      .set({
        failedLoginAttempts: sql`CASE WHEN ${users.lockedUntil} IS NOT NULL AND ${users.lockedUntil} <= NOW() THEN 1 ELSE ${users.failedLoginAttempts} + 1 END`,
        lockedUntil: sql`CASE WHEN (CASE WHEN ${users.lockedUntil} IS NOT NULL AND ${users.lockedUntil} <= NOW() THEN 1 ELSE ${users.failedLoginAttempts} + 1 END) >= ${maxAttempts} THEN NOW() + (${lockMinutes} || ' minutes')::interval ELSE NULL END`,
        updatedAt: sql`NOW()`,
      })
      .where(eq(users.userId, user.id));
  }

  async loginAttempt(
    userId: string | null,
    username: string,
    success: boolean,
    reason: string | null,
    meta: RequestMeta,
  ) {
    await this.orm.insert(loginAttempts).values({
      userId: userId ?? null,
      loginIdentifier: username,
      succeeded: success,
      failureReason: reason,
      ipAddress: meta.ip,
      userAgent: meta.userAgent,
      attemptedAt: sql`NOW()`,
    });
  }

  async newSession(input: NewSession) {
    const inserted = await this.orm
      .insert(userSessions)
      .values({
        userId: input.userId,
        activeRoleId: input.activeRoleId,
        tokenHash: input.sessionHash,
        expiresAt: input.expiresAt,
        ipAddress: input.meta.ip,
        userAgent: input.meta.userAgent,
        createdAt: sql`NOW()`,
      })
      .returning({ id: sql<string>`${userSessions.sessionId}::text` });

    await this.orm
      .update(users)
      .set({
        failedLoginAttempts: 0,
        lockedUntil: null,
        lastLoginAt: sql`NOW()`,
        updatedAt: sql`NOW()`,
      })
      .where(eq(users.userId, input.userId));

    const id = inserted[0]!.id;
    await this.insertRefresh(
      { id, userId: input.userId, activeRoleId: input.activeRoleId, expiresAt: input.expiresAt, revoked: false },
      input.refreshHash,
      input.meta,
    );
    return id;
  }

  async session(id: string, lock = true): Promise<SessionRow | null> {
    const baseQuery = this.orm
      .select({
        id: sql<string>`${userSessions.sessionId}::text`,
        userId: sql<string>`${userSessions.userId}::text`,
        activeRoleId: sql<string | null>`${userSessions.activeRoleId}::text`,
        expiresAt: userSessions.expiresAt,
        revoked: sql<boolean>`(${userSessions.revokedAt} IS NOT NULL)`,
      })
      .from(userSessions)
      .where(eq(userSessions.sessionId, id));
    const rows = lock ? await baseQuery.for('update') : await baseQuery;
    return rows[0] ?? null;
  }

  async setActiveRole(sessionId: string, activeRoleId: string) {
    const rows = await this.orm
      .update(userSessions)
      .set({ activeRoleId })
      .where(eq(userSessions.sessionId, sessionId))
      .returning({ id: sql<string>`${userSessions.sessionId}::text` });
    if (rows.length !== 1) throw new Error('Authenticated session disappeared before role switch');
  }

  async refresh(hash: string): Promise<RefreshRow | null> {
    const rows = await this.orm
      .select({
        id: sql<string>`${refreshTokens.refreshTokenId}::text`,
        userId: sql<string>`${refreshTokens.userId}::text`,
        sessionId: sql<string>`${refreshTokens.sessionId}::text`,
        expiresAt: refreshTokens.expiresAt,
        revoked: sql<boolean>`(${refreshTokens.revokedAt} IS NOT NULL)`,
      })
      .from(refreshTokens)
      .where(eq(refreshTokens.tokenHash, hash))
      .for('update');
    return rows[0] ?? null;
  }

  private async insertRefresh(session: SessionRow, hash: string, meta: RequestMeta) {
    const inserted = await this.orm
      .insert(refreshTokens)
      .values({
        userId: session.userId,
        sessionId: session.id,
        tokenHash: hash,
        issuedAt: sql`NOW()`,
        expiresAt: session.expiresAt,
        ipAddress: meta.ip,
        userAgent: meta.userAgent,
      })
      .returning({ id: sql<string>`${refreshTokens.refreshTokenId}::text` });
    return inserted[0]!.id;
  }

  async extendSession(sessionId: string, expiresAt: Date) {
    await this.orm.update(userSessions).set({ expiresAt }).where(eq(userSessions.sessionId, sessionId));
  }

  async rotate(oldId: string, session: SessionRow, hash: string, meta: RequestMeta) {
    const id = await this.insertRefresh(session, hash, meta);
    await this.orm
      .update(refreshTokens)
      .set({
        revokedAt: sql`NOW()`,
        replacedByTokenId: id,
      })
      .where(eq(refreshTokens.refreshTokenId, oldId));
  }

  async revoke(sessionId: string) {
    await this.orm
      .update(userSessions)
      .set({ revokedAt: sql`COALESCE(${userSessions.revokedAt}, NOW())` })
      .where(eq(userSessions.sessionId, sessionId));
    await this.orm
      .update(refreshTokens)
      .set({ revokedAt: sql`COALESCE(${refreshTokens.revokedAt}, NOW())` })
      .where(eq(refreshTokens.sessionId, sessionId));
  }

  async audit(
    userId: string,
    action: string,
    sessionId: string,
    meta: RequestMeta,
    event?: AuthEvent,
    eventData: Record<string, string> = {},
  ) {
    const payload = JSON.stringify({ userId, sessionId, ...eventData });
    await this.orm.insert(auditLogs).values({
      actorUserId: userId,
      action,
      entityType: 'USER_SESSION',
      entityId: sessionId,
      ipAddress: meta.ip,
      userAgent: meta.userAgent,
      createdAt: sql`NOW()`,
    });
    if (event) {
      await this.orm.insert(integrationOutbox).values({
        eventType: event,
        aggregateType: 'USER',
        aggregateId: userId,
        payload,
        correlationId: meta.traceId,
        createdAt: sql`NOW()`,
      });
    }
  }
}

export class DrizzleAuthStore implements AuthStore {
  private readonly orm: OrmDatabase;

  constructor(private readonly pool: pg.Pool) {
    this.orm = createOrm(pool);
  }

  async transaction<T>(work: (tx: AuthTx) => Promise<T>, readOnly = false): Promise<T> {
    if (readOnly) {
      return work(new DrizzleAuthTx(this.pool));
    }
    const client = await this.pool.connect();
    try {
      await client.query('BEGIN');
      const value = await work(new DrizzleAuthTx(client));
      await client.query('COMMIT');
      return value;
    } catch (error) {
      await client.query('ROLLBACK').catch(() => undefined);
      throw error;
    } finally {
      client.release();
    }
  }

  async refreshSession(hash: string) {
    const rows = await this.orm
      .select({ sid: sql<string | null>`${refreshTokens.sessionId}::text` })
      .from(refreshTokens)
      .where(eq(refreshTokens.tokenHash, hash));
    return rows[0]?.sid ?? null;
  }
}
