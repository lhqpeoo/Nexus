import { and, asc, desc, eq, isNotNull, isNull, lt, sql } from 'drizzle-orm';
import type pg from 'pg';
import { createOrm, type OrmDatabase } from '../../../db/orm.js';
import {
  auditLogs,
  integrationOutbox,
  passwordResetTokens,
  refreshTokens,
  systemConfigs,
  users,
  userSessions,
} from '../../../db/schema.js';
import type { RequestMeta } from '../types/auth.js';
import type {
  PasswordResetOtp,
  PasswordResetStore,
  PasswordResetTx,
  PasswordResetUser,
} from '../types/password-reset.js';

class DrizzlePasswordResetTx implements PasswordResetTx {
  private readonly orm: OrmDatabase;

  constructor(private readonly client: pg.PoolClient) {
    this.orm = createOrm(client);
  }

  async userByEmail(email: string, lockSessions: boolean): Promise<PasswordResetUser | null> {
    if (lockSessions) {
      await this.orm
        .select({ sessionId: userSessions.sessionId })
        .from(userSessions)
        .where(
          and(
            isNull(userSessions.revokedAt),
            sql`${userSessions.userId} = (SELECT user_id FROM users WHERE lower(btrim(email)) = ${email})`,
          ),
        )
        .orderBy(asc(userSessions.sessionId))
        .for('update', { of: userSessions });
    }
    const rows = await this.orm
      .select({
        id: sql<string>`${users.userId}::text`,
        email: users.email,
        passwordHash: users.passwordHash,
        active: sql<boolean>`(${users.deletedAt} IS NULL AND ${users.status} = 'ACTIVE')`,
        canReset: sql<boolean>`EXISTS (
          SELECT 1 FROM user_roles ur
          JOIN roles r ON r.role_id = ur.role_id AND r.deleted_at IS NULL
          JOIN role_permissions rp ON rp.role_id = r.role_id
          JOIN permissions p ON p.permission_id = rp.permission_id
          WHERE ur.user_id = ${users.userId} AND p.permission_code = 'PROFILE.RESET_PASSWORD'
        )`,
      })
      .from(users)
      .where(sql`lower(btrim(${users.email})) = ${email}`)
      .for('update', { of: users });
    return rows[0] ?? null;
  }

  async standardPasswordPolicy() {
    const rows = await this.orm
      .select({ value: systemConfigs.configValue })
      .from(systemConfigs)
      .where(
        and(eq(systemConfigs.configKey, 'PASSWORD_POLICY'), eq(systemConfigs.isSecret, false)),
      );
    return rows[0]?.value === '"STANDARD"';
  }

  async issue(userId: string, digest: string, tokenHash: string) {
    const recentRows = await this.orm
      .select({
        count: sql<number>`count(*)::int`,
        tooSoon: sql<boolean>`COALESCE(max(${passwordResetTokens.createdAt}) > (clock_timestamp() AT TIME ZONE 'UTC') - interval '60 seconds', false)`,
      })
      .from(passwordResetTokens)
      .where(
        and(
          eq(passwordResetTokens.userId, userId),
          sql`${passwordResetTokens.createdAt} > (clock_timestamp() AT TIME ZONE 'UTC') - interval '1 hour'`,
        ),
      );
    if (recentRows[0]!.tooSoon || recentRows[0]!.count >= 5) return false;

    await this.orm
      .update(passwordResetTokens)
      .set({ revokedAt: sql`clock_timestamp()` })
      .where(
        and(
          eq(passwordResetTokens.userId, userId),
          isNull(passwordResetTokens.usedAt),
          isNull(passwordResetTokens.revokedAt),
        ),
      );

    await this.orm.insert(passwordResetTokens).values({
      userId,
      tokenHash,
      otpHash: digest,
      createdAt: sql`clock_timestamp() AT TIME ZONE 'UTC'`,
      expiresAt: sql`(clock_timestamp() AT TIME ZONE 'UTC') + interval '5 minutes'`,
    });
    return true;
  }

  async current(userId: string): Promise<PasswordResetOtp | null> {
    const rows = await this.orm
      .select({
        id: sql<string>`${passwordResetTokens.resetId}::text`,
        digest: sql<string>`${passwordResetTokens.otpHash}`,
        attempts: passwordResetTokens.failedAttempts,
      })
      .from(passwordResetTokens)
      .where(
        and(
          eq(passwordResetTokens.userId, userId),
          isNotNull(passwordResetTokens.otpHash),
          isNull(passwordResetTokens.usedAt),
          isNull(passwordResetTokens.revokedAt),
          lt(passwordResetTokens.failedAttempts, 5),
          sql`${passwordResetTokens.expiresAt} > (clock_timestamp() AT TIME ZONE 'UTC')`,
        ),
      )
      .orderBy(desc(passwordResetTokens.createdAt), desc(passwordResetTokens.resetId))
      .limit(1)
      .for('update');
    return rows[0] ?? null;
  }

  async reject(otpId: string) {
    await this.orm
      .update(passwordResetTokens)
      .set({
        failedAttempts: sql`${passwordResetTokens.failedAttempts} + 1`,
        revokedAt: sql`CASE WHEN ${passwordResetTokens.failedAttempts} >= 4 THEN clock_timestamp() ELSE ${passwordResetTokens.revokedAt} END`,
      })
      .where(eq(passwordResetTokens.resetId, otpId));
  }

  async complete(userId: string, passwordHash: string, meta: RequestMeta) {
    await this.orm
      .update(users)
      .set({
        passwordHash,
        updatedAt: sql`clock_timestamp() AT TIME ZONE 'UTC'`,
      })
      .where(eq(users.userId, userId));

    await this.orm
      .update(passwordResetTokens)
      .set({ usedAt: sql`clock_timestamp() AT TIME ZONE 'UTC'` })
      .where(
        and(
          eq(passwordResetTokens.userId, userId),
          isNull(passwordResetTokens.usedAt),
          isNull(passwordResetTokens.revokedAt),
        ),
      );

    await this.orm
      .update(userSessions)
      .set({ revokedAt: sql`clock_timestamp() AT TIME ZONE 'UTC'` })
      .where(and(eq(userSessions.userId, userId), isNull(userSessions.revokedAt)));

    await this.orm
      .update(refreshTokens)
      .set({ revokedAt: sql`clock_timestamp() AT TIME ZONE 'UTC'` })
      .where(and(eq(refreshTokens.userId, userId), isNull(refreshTokens.revokedAt)));

    await this.orm.insert(auditLogs).values({
      actorUserId: userId,
      action: 'PROFILE.RESET_PASSWORD',
      entityType: 'USER',
      entityId: userId,
      ipAddress: meta.ip,
      userAgent: meta.userAgent,
      createdAt: sql`clock_timestamp() AT TIME ZONE 'UTC'`,
    });

    await this.orm.insert(integrationOutbox).values({
      eventType: 'UserPasswordReset',
      aggregateType: 'USER',
      aggregateId: userId,
      payload: JSON.stringify({ userId }),
      correlationId: meta.traceId,
      createdAt: sql`clock_timestamp() AT TIME ZONE 'UTC'`,
    });
  }
}

export class DrizzlePasswordResetStore implements PasswordResetStore {
  constructor(private readonly pool: pg.Pool) {}

  async transaction<T>(work: (tx: PasswordResetTx) => Promise<T>): Promise<T> {
    for (let attempt = 0; ; attempt++) {
      const client = await this.pool.connect();
      try {
        await client.query('BEGIN');
        await client.query("SET LOCAL lock_timeout = '3s'");
        await client.query("SET LOCAL statement_timeout = '10s'");
        const result = await work(new DrizzlePasswordResetTx(client));
        await client.query('COMMIT');
        return result;
      } catch (error) {
        await client.query('ROLLBACK').catch(() => undefined);
        if (attempt >= 2 || !['40P01', '55P03'].includes((error as { code?: string }).code ?? '')) {
          throw error;
        }
      } finally {
        client.release();
      }
    }
  }
}
