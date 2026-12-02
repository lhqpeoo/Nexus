import { and, asc, eq, isNull, sql } from 'drizzle-orm';
import type pg from 'pg';
import { createOrm, type OrmDatabase } from '../../db/orm.js';
import {
  auditLogs,
  emailVerificationTokens,
  integrationOutbox,
  passwordResetTokens,
  permissions,
  refreshTokens,
  rolePermissions,
  roles,
  systemConfigs,
  userAddresses,
  userRoles,
  users,
  userSessions,
} from '../../db/schema.js';
import type { RequestMeta } from '../user/types/auth.js';
import type { ProfileUpdateInput, SubmitRatingInput } from './profile-dto.js';
import { PgProfileStore } from './profile-repository.js';
import type { RatingImage } from './profile-rating-images.js';
import type {
  Profile,
  ProfileAccount,
  ProfileActor,
  ProfileStore,
  ProfileTx,
} from './profile-types.js';

class DrizzleProfileTx implements ProfileTx {
  private readonly orm: OrmDatabase;

  constructor(private readonly client: pg.PoolClient) {
    this.orm = createOrm(client);
  }

  async account(actor: ProfileActor): Promise<ProfileAccount | null> {
    await this.orm
      .select({ sessionId: userSessions.sessionId })
      .from(userSessions)
      .where(and(eq(userSessions.userId, actor.userId), isNull(userSessions.revokedAt)))
      .orderBy(asc(userSessions.sessionId))
      .for('update');

    const userRows = await this.orm
      .select({
        userId: sql<string>`${users.userId}::text`,
        username: users.username,
        fullName: users.fullName,
        email: users.email,
        phone: sql<string>`${users.phone}`,
        identityNumber: sql<string>`${users.identityNumber}`,
        gender: sql<string>`${users.gender}`,
        dateOfBirth: sql<string>`${users.dateOfBirth}::text`,
        passwordHash: users.passwordHash,
      })
      .from(users)
      .where(
        and(
          eq(users.userId, actor.userId),
          isNull(users.deletedAt),
          eq(users.status, 'ACTIVE'),
          sql`(${users.lockedUntil} IS NULL OR ${users.lockedUntil} <= clock_timestamp())`,
          sql`(NOT ${users.emailVerificationRequired} OR ${users.emailVerifiedAt} IS NOT NULL)`,
          sql`EXISTS (
            SELECT 1 FROM user_sessions s
            WHERE s.session_id = ${actor.sessionId}::bigint
              AND s.user_id = ${users.userId}
              AND s.revoked_at IS NULL
              AND s.expires_at > clock_timestamp()
          )`,
        ),
      )
      .for('update', { of: users });

    const row = userRows[0];
    if (!row) return null;

    const addressRows = await this.orm
      .select({
        recipientName: userAddresses.recipientName,
        phone: userAddresses.phone,
        addressLine: userAddresses.addressLine,
        ward: sql<string>`COALESCE(${userAddresses.ward}, '')`,
        district: sql<string>`COALESCE(${userAddresses.district}, '')`,
        province: sql<string>`COALESCE(${userAddresses.province}, '')`,
      })
      .from(userAddresses)
      .where(and(eq(userAddresses.userId, actor.userId), eq(userAddresses.isDefault, true)))
      .orderBy(asc(userAddresses.addressId))
      .limit(1);

    const accessRows = await this.orm
      .select({
        role: roles.roleCode,
        permission: permissions.permissionCode,
      })
      .from(userRoles)
      .innerJoin(roles, and(eq(roles.roleId, userRoles.roleId), isNull(roles.deletedAt)))
      .leftJoin(rolePermissions, eq(rolePermissions.roleId, roles.roleId))
      .leftJoin(permissions, eq(permissions.permissionId, rolePermissions.permissionId))
      .where(eq(userRoles.userId, actor.userId));

    const { passwordHash, ...profile } = row;
    return {
      profile: {
        ...profile,
        gender: profile.gender as Profile['gender'],
        address: (addressRows[0] as NonNullable<Profile['address']>) ?? null,
      },
      passwordHash,
      roles: [...new Set(accessRows.map((value) => value.role))],
      permissions: accessRows.flatMap((value) => (value.permission ? [value.permission] : [])),
    };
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

  async update(userId: string, input: ProfileUpdateInput) {
    await this.orm
      .update(users)
      .set({
        fullName: input.fullName,
        gender: input.gender,
        dateOfBirth: input.dateOfBirth,
        updatedAt: sql`clock_timestamp() AT TIME ZONE 'UTC'`,
      })
      .where(eq(users.userId, userId));

    const a = input.address;
    const updated = await this.orm
      .update(userAddresses)
      .set({
        recipientName: a.recipientName,
        phone: a.phone,
        addressLine: a.addressLine,
        ward: a.ward,
        district: a.district,
        province: a.province,
      })
      .where(
        sql`${userAddresses.addressId} = (
          SELECT address_id FROM user_addresses
          WHERE user_id = ${userId}::bigint AND is_default = true
          ORDER BY address_id LIMIT 1
        )`,
      )
      .returning({ addressId: userAddresses.addressId });

    if (updated.length > 0) return;

    await this.orm.insert(userAddresses).values({
      userId,
      recipientName: a.recipientName,
      phone: a.phone,
      addressLine: a.addressLine,
      ward: a.ward,
      district: a.district,
      province: a.province,
      isDefault: true,
    });
  }

  async changePassword(userId: string, passwordHash: string) {
    await this.orm
      .update(users)
      .set({
        passwordHash,
        updatedAt: sql`clock_timestamp() AT TIME ZONE 'UTC'`,
      })
      .where(eq(users.userId, userId));

    await this.orm
      .update(userSessions)
      .set({ revokedAt: sql`clock_timestamp()` })
      .where(and(eq(userSessions.userId, userId), isNull(userSessions.revokedAt)));

    await this.orm
      .update(refreshTokens)
      .set({ revokedAt: sql`clock_timestamp()` })
      .where(and(eq(refreshTokens.userId, userId), isNull(refreshTokens.revokedAt)));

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

    await this.orm
      .update(emailVerificationTokens)
      .set({ revokedAt: sql`clock_timestamp()` })
      .where(
        and(
          eq(emailVerificationTokens.userId, userId),
          isNull(emailVerificationTokens.consumedAt),
          isNull(emailVerificationTokens.revokedAt),
        ),
      );
  }

  async record(userId: string, action: string, event: string, meta: RequestMeta) {
    await this.orm.insert(auditLogs).values({
      actorUserId: userId,
      action,
      entityType: 'USER',
      entityId: userId,
      ipAddress: meta.ip,
      userAgent: meta.userAgent,
    });
    await this.orm.insert(integrationOutbox).values({
      eventType: event,
      aggregateType: 'USER',
      aggregateId: userId,
      payload: JSON.stringify({ userId }),
      correlationId: meta.traceId,
    });
  }
}

export class DrizzleProfileStore implements ProfileStore {
  private readonly pgDelegate: PgProfileStore;

  constructor(private readonly pool: pg.Pool) {
    this.pgDelegate = new PgProfileStore(pool);
  }

  getReputation(userId: string, roleHint?: 'BUYER' | 'SELLER') {
    return this.pgDelegate.getReputation(userId, roleHint);
  }

  submitRating(userId: string, input: SubmitRatingInput, meta: RequestMeta, images?: RatingImage[]) {
    return this.pgDelegate.submitRating(userId, input, meta, images);
  }

  getRatingImage(userId: string, imageId: string) {
    return this.pgDelegate.getRatingImage(userId, imageId);
  }

  async transaction<T>(work: (tx: ProfileTx) => Promise<T>): Promise<T> {
    for (let attempt = 0; ; attempt++) {
      const client = await this.pool.connect();
      try {
        await client.query('BEGIN');
        await client.query("SET LOCAL lock_timeout='3s'");
        await client.query("SET LOCAL statement_timeout='10s'");
        const result = await work(new DrizzleProfileTx(client));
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
