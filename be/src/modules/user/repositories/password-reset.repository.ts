import type pg from 'pg';
import type { RequestMeta } from '../types/auth.js';
import type { PasswordResetOtp, PasswordResetStore, PasswordResetTx, PasswordResetUser } from '../types/password-reset.js';

class PgPasswordResetTx implements PasswordResetTx {
  constructor(private client: pg.PoolClient) {}

  async userByEmail(email: string, lockSessions: boolean): Promise<PasswordResetUser | null> {
    if (lockSessions) {
      // Auth/refresh/logout lock session before user. Concurrent session creation can
      // still race this snapshot; the store retries a bounded deadlock/lock timeout.
      await this.client.query(
        `SELECT s.session_id FROM user_sessions s
         WHERE s.revoked_at IS NULL AND s.user_id=(SELECT user_id FROM users WHERE lower(btrim(email))=$1)
         ORDER BY s.session_id FOR UPDATE OF s`, [email]);
    }
    const result = await this.client.query<PasswordResetUser>(
      `SELECT u.user_id::text AS id, u.email, u.password_hash AS "passwordHash",
        (u.deleted_at IS NULL AND u.status='ACTIVE') AS active,
        EXISTS (SELECT 1 FROM user_roles ur JOIN roles r ON r.role_id=ur.role_id AND r.deleted_at IS NULL
          JOIN role_permissions rp ON rp.role_id=r.role_id JOIN permissions p ON p.permission_id=rp.permission_id
          WHERE ur.user_id=u.user_id AND p.permission_code='PROFILE.RESET_PASSWORD') AS "canReset"
       FROM users u WHERE lower(btrim(u.email))=$1 FOR UPDATE OF u`, [email]);
    return result.rows[0] ?? null;
  }

  async standardPasswordPolicy() {
    const result = await this.client.query<{ value: string }>(
      `SELECT config_value AS value FROM system_configs WHERE config_key='PASSWORD_POLICY' AND is_secret=false`);
    return result.rows[0]?.value === '"STANDARD"';
  }

  async issue(userId: string, digest: string, tokenHash: string) {
    const recent = await this.client.query<{ count: number; tooSoon: boolean }>(
      `SELECT count(*)::int AS count,
        COALESCE(max(created_at)>(clock_timestamp() AT TIME ZONE 'UTC')-interval '60 seconds',false) AS "tooSoon"
       FROM password_reset_tokens WHERE user_id=$1::bigint
         AND created_at>(clock_timestamp() AT TIME ZONE 'UTC')-interval '1 hour'`, [userId]);
    if (recent.rows[0]!.tooSoon || recent.rows[0]!.count >= 5) return false;
    await this.client.query(
      `UPDATE password_reset_tokens SET revoked_at=clock_timestamp()
       WHERE user_id=$1::bigint AND used_at IS NULL AND revoked_at IS NULL`, [userId]);
    // Existing baseline timestamps are timestamp WITHOUT time zone: explicitly store UTC.
    await this.client.query(
      `INSERT INTO password_reset_tokens(user_id,token_hash,otp_hash,created_at,expires_at)
       VALUES($1::bigint,$2,$3,clock_timestamp() AT TIME ZONE 'UTC',
         (clock_timestamp() AT TIME ZONE 'UTC')+interval '5 minutes')`, [userId, tokenHash, digest]);
    return true;
  }

  async current(userId: string): Promise<PasswordResetOtp | null> {
    const result = await this.client.query<PasswordResetOtp>(
      `SELECT reset_id::text AS id,otp_hash AS digest,failed_attempts AS attempts
       FROM password_reset_tokens WHERE user_id=$1::bigint AND otp_hash IS NOT NULL
         AND used_at IS NULL AND revoked_at IS NULL AND failed_attempts<5
         AND expires_at>(clock_timestamp() AT TIME ZONE 'UTC')
       ORDER BY created_at DESC,reset_id DESC LIMIT 1 FOR UPDATE`, [userId]);
    return result.rows[0] ?? null;
  }

  async reject(otpId: string) {
    await this.client.query(
      `UPDATE password_reset_tokens SET failed_attempts=failed_attempts+1,
        revoked_at=CASE WHEN failed_attempts>=4 THEN clock_timestamp() ELSE revoked_at END
       WHERE reset_id=$1::bigint`, [otpId]);
  }

  async complete(userId: string, passwordHash: string, meta: RequestMeta) {
    await this.client.query(
      `UPDATE users SET password_hash=$2,updated_at=clock_timestamp() AT TIME ZONE 'UTC' WHERE user_id=$1::bigint`, [userId, passwordHash]);
    await this.client.query(
      `UPDATE password_reset_tokens SET used_at=clock_timestamp() AT TIME ZONE 'UTC'
       WHERE user_id=$1::bigint AND used_at IS NULL AND revoked_at IS NULL`, [userId]);
    await this.client.query(
      `UPDATE user_sessions SET revoked_at=clock_timestamp() AT TIME ZONE 'UTC'
       WHERE user_id=$1::bigint AND revoked_at IS NULL`, [userId]);
    await this.client.query(
      `UPDATE refresh_tokens SET revoked_at=clock_timestamp() AT TIME ZONE 'UTC'
       WHERE user_id=$1::bigint AND revoked_at IS NULL`, [userId]);
    await this.client.query(
      `INSERT INTO audit_logs(actor_user_id,action,entity_type,entity_id,ip_address,user_agent,created_at)
       VALUES($1::bigint,'PROFILE.RESET_PASSWORD','USER',$1::text,$2,$3,clock_timestamp() AT TIME ZONE 'UTC')`,
      [userId, meta.ip, meta.userAgent]);
    await this.client.query(
      `INSERT INTO integration_outbox(event_type,aggregate_type,aggregate_id,payload,correlation_id,created_at)
       VALUES('UserPasswordReset','USER',$1,$2,$3,clock_timestamp() AT TIME ZONE 'UTC')`,
      [userId, JSON.stringify({ userId }), meta.traceId]);
  }
}

export class PgPasswordResetStore implements PasswordResetStore {
  constructor(private pool: pg.Pool) {}

  async transaction<T>(work: (tx: PasswordResetTx) => Promise<T>): Promise<T> {
    for (let attempt = 0; ; attempt++) {
      const client = await this.pool.connect();
      try {
        await client.query('BEGIN');
        await client.query("SET LOCAL lock_timeout = '3s'");
        await client.query("SET LOCAL statement_timeout = '10s'");
        const result = await work(new PgPasswordResetTx(client));
        await client.query('COMMIT');
        return result;
      } catch (error) {
        await client.query('ROLLBACK').catch(() => undefined);
        if (attempt >= 2 || !['40P01', '55P03'].includes((error as { code?: string }).code ?? '')) throw error;
      } finally { client.release(); }
    }
  }
}
