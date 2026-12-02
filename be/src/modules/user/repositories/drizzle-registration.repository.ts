import { and, desc, eq, inArray, isNotNull, isNull, lt, sql } from 'drizzle-orm';
import type pg from 'pg';
import { createOrm, type OrmDatabase } from '../../../db/orm.js';
import {
  auditLogs,
  emailVerificationTokens,
  integrationOutbox,
  reputationSummaries,
  roles,
  systemConfigs,
  userAddresses,
  userRoles,
  users,
} from '../../../db/schema.js';
import { AppError } from '../../../shared/errors.js';
import type { RegistrationInput } from '../dto/registration.dto.js';
import type { RequestMeta } from '../types/auth.js';
import type {
  RegistrationPolicy,
  RegistrationStore,
  RegistrationTx,
  RegistrationUser,
} from '../types/registration.js';

class DrizzleRegistrationTx implements RegistrationTx {
  private readonly orm: OrmDatabase;

  constructor(private readonly client: pg.PoolClient) {
    this.orm = createOrm(client);
  }

  async now() {
    const res = await this.orm.execute<{ now: Date | string }>(sql`SELECT clock_timestamp() AS now`);
    return new Date(res.rows[0]!.now);
  }

  async policy(): Promise<RegistrationPolicy> {
    const rows = await this.orm
      .select({ key: systemConfigs.configKey, value: systemConfigs.configValue })
      .from(systemConfigs)
      .where(
        and(
          inArray(systemConfigs.configKey, [
            'ALLOW_SELF_REGISTRATION',
            'DEFAULT_USER_ROLE',
            'PASSWORD_POLICY',
          ]),
          eq(systemConfigs.isSecret, false),
        ),
      );
    const values = new Map(rows.map((row) => [row.key, JSON.parse(row.value) as unknown]));
    const allowed = values.get('ALLOW_SELF_REGISTRATION');
    const role = values.get('DEFAULT_USER_ROLE');
    const passwordPolicy = values.get('PASSWORD_POLICY');
    if (
      typeof allowed !== 'boolean' ||
      typeof role !== 'string' ||
      typeof passwordPolicy !== 'string'
    ) {
      throw new Error('Invalid registration policy');
    }
    return { allowed, role, passwordPolicy };
  }

  async createUser(
    input: Omit<RegistrationInput, 'password' | 'confirmPassword'>,
    passwordHash: string,
    meta: RequestMeta,
  ): Promise<RegistrationUser> {
    const roleRows = await this.orm
      .select({ id: sql<string>`${roles.roleId}::text` })
      .from(roles)
      .where(
        and(
          eq(roles.roleCode, 'BUYER'),
          isNull(roles.deletedAt),
          sql`EXISTS (
            SELECT 1 FROM role_permissions rp
            JOIN permissions p ON p.permission_id = rp.permission_id
            WHERE rp.role_id = ${roles.roleId} AND p.permission_code = 'AUTH.LOGIN'
          )`,
        ),
      )
      .for('share', { of: roles });

    if (!roleRows[0]) throw new Error('Missing BUYER login role');

    const createdRows = await this.orm
      .insert(users)
      .values({
        username: input.username,
        fullName: input.name,
        email: input.email,
        phone: input.phone,
        identityNumber: input.identityNumber,
        gender: input.gender,
        dateOfBirth: input.dateOfBirth,
        passwordHash,
        reputationScore: '85.00',
        trustLevel: 'HIGH',
        emailVerificationRequired: true,
      })
      .returning({ id: sql<string>`${users.userId}::text` });

    const id = createdRows[0]!.id;
    await this.orm
      .insert(reputationSummaries)
      .values({
        userId: id,
        reputationScore: '85.00',
        trustLevel: 'HIGH',
      })
      .onConflictDoUpdate({
        target: reputationSummaries.userId,
        set: {
          reputationScore: '85.00',
          trustLevel: 'HIGH',
          updatedAt: sql`clock_timestamp()`,
        },
      });
    await this.orm.insert(userRoles).values({
      userId: id,
      roleId: roleRows[0].id,
    });
    await this.orm.insert(userAddresses).values({
      userId: id,
      recipientName: input.name,
      phone: input.phone,
      addressLine: input.address,
      isDefault: true,
    });
    await this.audit(id, 'USER.CREATE', meta);
    await this.orm.insert(integrationOutbox).values({
      eventType: 'UserRegistered',
      aggregateType: 'USER',
      aggregateId: id,
      payload: JSON.stringify({ userId: id }),
      correlationId: meta.traceId,
    });

    return {
      id,
      username: input.username,
      email: input.email,
      passwordHash,
      active: true,
      verificationRequired: true,
      verified: false,
    };
  }

  async pendingUser(username: string) {
    return this.findUser('username', username);
  }

  async pendingUserById(userId: string) {
    return this.findUser('user_id', userId);
  }

  private async findUser(column: 'username' | 'user_id', value: string): Promise<RegistrationUser | null> {
    const rows = await this.orm
      .select({
        id: sql<string>`${users.userId}::text`,
        username: users.username,
        email: users.email,
        passwordHash: users.passwordHash,
        active: sql<boolean>`(${users.deletedAt} IS NULL AND ${users.status} = 'ACTIVE' AND (${users.lockedUntil} IS NULL OR ${users.lockedUntil} <= clock_timestamp()))`,
        verificationRequired: users.emailVerificationRequired,
        verified: sql<boolean>`(${users.emailVerifiedAt} IS NOT NULL)`,
      })
      .from(users)
      .where(
        column === 'username'
          ? sql`lower(btrim(${users.username})) = lower(${value})`
          : eq(users.userId, value),
      )
      .for('update');
    return rows[0] ?? null;
  }

  async issueToken(userId: string, digest: string, minutes: number, otpDigest: string) {
    await this.orm
      .select({ userId: users.userId })
      .from(users)
      .where(eq(users.userId, userId))
      .for('update');

    const recentRows = await this.orm
      .select({
        count: sql<number>`count(*)::int`,
        tooSoon: sql<boolean>`COALESCE(max(${emailVerificationTokens.createdAt}) > clock_timestamp() - interval '60 seconds', false)`,
      })
      .from(emailVerificationTokens)
      .where(
        and(
          eq(emailVerificationTokens.userId, userId),
          sql`${emailVerificationTokens.createdAt} > clock_timestamp() - interval '1 hour'`,
        ),
      );

    if (recentRows[0]!.tooSoon || recentRows[0]!.count >= 5) {
      throw new AppError(
        429,
        'VERIFICATION_RATE_LIMITED',
        'Vui lòng đợi ít nhất 60 giây; mỗi tài khoản được gửi tối đa 5 email xác minh mỗi giờ.',
      );
    }

    await this.orm
      .update(emailVerificationTokens)
      .set({ revokedAt: sql`clock_timestamp()` })
      .where(
        and(
          eq(emailVerificationTokens.userId, userId),
          isNull(emailVerificationTokens.revokedAt),
          isNull(emailVerificationTokens.consumedAt),
        ),
      );

    await this.orm.insert(emailVerificationTokens).values({
      userId,
      tokenHash: digest,
      expiresAt: sql`clock_timestamp() + (${minutes}::int * interval '1 minute')`,
      otpHash: otpDigest,
    });
  }

  async verifyOtp(username: string, otpDigest: string, meta: RequestMeta) {
    const candidate = await this.pendingUser(username);
    if (!candidate || !candidate.active || !candidate.verificationRequired || candidate.verified) {
      return false;
    }
    const id = candidate.id;
    const currentRows = await this.orm
      .select({
        verification_id: emailVerificationTokens.verificationId,
        otp_hash: emailVerificationTokens.otpHash,
        failed_attempts: emailVerificationTokens.failedAttempts,
      })
      .from(emailVerificationTokens)
      .where(
        and(
          eq(emailVerificationTokens.userId, id),
          isNotNull(emailVerificationTokens.otpHash),
          isNull(emailVerificationTokens.consumedAt),
          isNull(emailVerificationTokens.revokedAt),
          sql`${emailVerificationTokens.expiresAt} > clock_timestamp()`,
          lt(emailVerificationTokens.failedAttempts, 5),
        ),
      )
      .orderBy(
        desc(emailVerificationTokens.createdAt),
        desc(emailVerificationTokens.verificationId),
      )
      .limit(1)
      .for('update');

    const row = currentRows[0];
    if (!row) return false;
    if (row.otp_hash !== otpDigest) {
      await this.orm
        .update(emailVerificationTokens)
        .set({
          failedAttempts: sql`${emailVerificationTokens.failedAttempts} + 1`,
          revokedAt: sql`CASE WHEN ${emailVerificationTokens.failedAttempts} >= 4 THEN clock_timestamp() ELSE ${emailVerificationTokens.revokedAt} END`,
        })
        .where(eq(emailVerificationTokens.verificationId, row.verification_id));
      return false;
    }

    await this.orm
      .update(emailVerificationTokens)
      .set({ consumedAt: sql`clock_timestamp()` })
      .where(eq(emailVerificationTokens.verificationId, row.verification_id));

    await this.orm
      .update(users)
      .set({
        emailVerifiedAt: sql`clock_timestamp()`,
        updatedAt: sql`NOW()`,
      })
      .where(eq(users.userId, id));

    await this.orm
      .update(emailVerificationTokens)
      .set({ revokedAt: sql`clock_timestamp()` })
      .where(
        and(
          eq(emailVerificationTokens.userId, id),
          isNull(emailVerificationTokens.consumedAt),
          isNull(emailVerificationTokens.revokedAt),
        ),
      );

    await this.audit(id, 'USER.EMAIL.VERIFY', meta);
    return true;
  }

  private async audit(id: string, action: string, meta: RequestMeta) {
    await this.orm.insert(auditLogs).values({
      actorUserId: id,
      action,
      entityType: 'USER',
      entityId: id,
      ipAddress: meta.ip,
      userAgent: meta.userAgent,
    });
  }
}

export class DrizzleRegistrationStore implements RegistrationStore {
  constructor(private readonly pool: pg.Pool) {}

  async transaction<T>(work: (tx: RegistrationTx) => Promise<T>): Promise<T> {
    const client = await this.pool.connect();
    try {
      await client.query('BEGIN');
      const result = await work(new DrizzleRegistrationTx(client));
      await client.query('COMMIT');
      return result;
    } catch (error) {
      await client.query('ROLLBACK').catch(() => undefined);
      const code = (error as { code?: string }).code;
      if (code === '23505') {
        throw new AppError(
          409,
          'ACCOUNT_EXISTS',
          'Tên đăng nhập, email, số điện thoại hoặc số giấy tờ đã được sử dụng.',
        );
      }
      throw error;
    } finally {
      client.release();
    }
  }
}
