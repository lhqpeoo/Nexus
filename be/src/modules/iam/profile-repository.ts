import type pg from 'pg';
import type { RequestMeta } from '../user/types/auth.js';
import type { ProfileUpdateInput, SubmitRatingInput } from './profile-dto.js';
import { getRatingImage, getUserReputationSummary, submitUserOrderRating } from './profile-reputation-repository.js';
import type { RatingImage } from './profile-rating-images.js';
import type { Profile, ProfileAccount, ProfileActor, ProfileStore, ProfileTx } from './profile-types.js';

class PgProfileTx implements ProfileTx {
  constructor(private client: pg.PoolClient) {}
  async account(actor: ProfileActor): Promise<ProfileAccount | null> {
    // Match auth's session-before-user lock order. Lock every session before revocation.
    await this.client.query('SELECT session_id FROM user_sessions WHERE user_id=$1::bigint AND revoked_at IS NULL ORDER BY session_id FOR UPDATE', [actor.userId]);
    const result = await this.client.query<Profile & { passwordHash: string }>(
      `SELECT u.user_id::text AS "userId",u.username,u.full_name AS "fullName",u.email,u.phone,
       u.identity_number AS "identityNumber",u.gender,u.date_of_birth::text AS "dateOfBirth",u.password_hash AS "passwordHash"
       FROM users u WHERE u.user_id=$1::bigint AND u.deleted_at IS NULL AND u.status='ACTIVE'
       AND (u.locked_until IS NULL OR u.locked_until<=clock_timestamp())
       AND (NOT u.email_verification_required OR u.email_verified_at IS NOT NULL)
       AND EXISTS(SELECT 1 FROM user_sessions s WHERE s.session_id=$2::bigint AND s.user_id=u.user_id
         AND s.revoked_at IS NULL AND s.expires_at>clock_timestamp()) FOR UPDATE OF u`, [actor.userId, actor.sessionId]);
    const row = result.rows[0];
    if (!row) return null;
    const addresses = await this.client.query<NonNullable<Profile['address']>>(
      `SELECT recipient_name AS "recipientName",phone,address_line AS "addressLine",COALESCE(ward,'') AS ward,
       COALESCE(district,'') AS district,COALESCE(province,'') AS province FROM user_addresses
       WHERE user_id=$1::bigint AND is_default=true ORDER BY address_id LIMIT 1`, [actor.userId]);
    const access = await this.client.query<{ role: string; permission: string | null }>(
      `SELECT r.role_code AS role,p.permission_code AS permission FROM user_roles ur
       JOIN roles r ON r.role_id=ur.role_id AND r.deleted_at IS NULL
       LEFT JOIN role_permissions rp ON rp.role_id=r.role_id LEFT JOIN permissions p ON p.permission_id=rp.permission_id
       WHERE ur.user_id=$1::bigint`, [actor.userId]);
    const { passwordHash, ...profile } = row;
    return { profile: { ...profile, address: addresses.rows[0] ?? null }, passwordHash,
      roles: [...new Set(access.rows.map(value => value.role))],
      permissions: access.rows.flatMap(value => value.permission ? [value.permission] : []) };
  }
  async standardPasswordPolicy() {
    const result = await this.client.query<{ value: string }>("SELECT config_value AS value FROM system_configs WHERE config_key='PASSWORD_POLICY' AND is_secret=false");
    return result.rows[0]?.value === '"STANDARD"';
  }
  async update(userId: string, input: ProfileUpdateInput) {
    await this.client.query("UPDATE users SET full_name=$2,gender=$3,date_of_birth=$4,updated_at=clock_timestamp() AT TIME ZONE 'UTC' WHERE user_id=$1::bigint",
      [userId,input.fullName,input.gender,input.dateOfBirth]);
    const a = input.address;
    const result = await this.client.query(
      `UPDATE user_addresses SET recipient_name=$2,phone=$3,address_line=$4,ward=$5,district=$6,province=$7
       WHERE address_id=(SELECT address_id FROM user_addresses WHERE user_id=$1::bigint AND is_default=true ORDER BY address_id LIMIT 1)`,
      [userId,a.recipientName,a.phone,a.addressLine,a.ward,a.district,a.province]);
    if (result.rowCount) return;
    await this.client.query(`INSERT INTO user_addresses(user_id,recipient_name,phone,address_line,ward,district,province,is_default)
      VALUES($1::bigint,$2,$3,$4,$5,$6,$7,true)`, [userId,a.recipientName,a.phone,a.addressLine,a.ward,a.district,a.province]);
  }
  async changePassword(userId: string, passwordHash: string) {
    await this.client.query("UPDATE users SET password_hash=$2,updated_at=clock_timestamp() AT TIME ZONE 'UTC' WHERE user_id=$1::bigint", [userId,passwordHash]);
    await this.client.query('UPDATE user_sessions SET revoked_at=clock_timestamp() WHERE user_id=$1::bigint AND revoked_at IS NULL', [userId]);
    await this.client.query('UPDATE refresh_tokens SET revoked_at=clock_timestamp() WHERE user_id=$1::bigint AND revoked_at IS NULL', [userId]);
    await this.client.query('UPDATE password_reset_tokens SET revoked_at=clock_timestamp() WHERE user_id=$1::bigint AND used_at IS NULL AND revoked_at IS NULL', [userId]);
    await this.client.query('UPDATE email_verification_tokens SET revoked_at=clock_timestamp() WHERE user_id=$1::bigint AND consumed_at IS NULL AND revoked_at IS NULL', [userId]);
  }
  async record(userId: string, action: string, event: string, meta: RequestMeta) {
    await this.client.query(`INSERT INTO audit_logs(actor_user_id,action,entity_type,entity_id,ip_address,user_agent)
      VALUES($1::bigint,$2,'USER',$1::text,$3,$4)`, [userId,action,meta.ip,meta.userAgent]);
    await this.client.query(`INSERT INTO integration_outbox(event_type,aggregate_type,aggregate_id,payload,correlation_id)
      VALUES($1,'USER',$2,$3,$4)`, [event,userId,JSON.stringify({userId}),meta.traceId]);
  }
}
export class PgProfileStore implements ProfileStore {
  constructor(private pool: pg.Pool) {}
  async transaction<T>(work: (tx: ProfileTx) => Promise<T>): Promise<T> {
    for (let attempt = 0; ; attempt++) {
      const client = await this.pool.connect();
      try {
        await client.query('BEGIN');
        await client.query("SET LOCAL lock_timeout='3s'");
        await client.query("SET LOCAL statement_timeout='10s'");
        const result = await work(new PgProfileTx(client));
        await client.query('COMMIT');
        return result;
      } catch (error) {
        await client.query('ROLLBACK').catch(() => undefined);
        if (attempt >= 2 || !['40P01','55P03'].includes((error as { code?: string }).code ?? '')) throw error;
      } finally { client.release(); }
    }
  }
  getReputation(userId: string, roleHint?: 'BUYER' | 'SELLER') {
    return getUserReputationSummary(this.pool, userId, roleHint);
  }
  submitRating(userId: string, input: SubmitRatingInput, meta: RequestMeta, images?: RatingImage[]) {
    return submitUserOrderRating(this.pool, userId, input, meta, images);
  }

  getRatingImage(userId: string, imageId: string) {
    return getRatingImage(this.pool, userId, imageId);
  }
}
