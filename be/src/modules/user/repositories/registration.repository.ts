import type pg from 'pg';
import { AppError } from '../../../shared/errors.js';
import type { RegistrationInput } from '../dto/registration.dto.js';
import type { RequestMeta } from '../types/auth.js';
import type { RegistrationPolicy, RegistrationStore, RegistrationTx, RegistrationUser } from '../types/registration.js';

class PgRegistrationTx implements RegistrationTx {
  constructor(private client: pg.PoolClient) {}
  async now() { return (await this.client.query<{ now: Date }>('SELECT clock_timestamp() AS now')).rows[0]!.now; }
  async policy(): Promise<RegistrationPolicy> {
    const result = await this.client.query<{ key: string; value: string }>(
      `SELECT config_key AS key, config_value AS value FROM system_configs
       WHERE config_key IN ('ALLOW_SELF_REGISTRATION','DEFAULT_USER_ROLE','PASSWORD_POLICY') AND is_secret=false`
    );
    const values = new Map(result.rows.map(row => [row.key, JSON.parse(row.value) as unknown]));
    const allowed = values.get('ALLOW_SELF_REGISTRATION');
    const role = values.get('DEFAULT_USER_ROLE');
    const passwordPolicy = values.get('PASSWORD_POLICY');
    if (typeof allowed !== 'boolean' || typeof role !== 'string' || typeof passwordPolicy !== 'string') throw new Error('Invalid registration policy');
    return { allowed, role, passwordPolicy };
  }
  async createUser(input: Omit<RegistrationInput, 'password' | 'confirmPassword'>, passwordHash: string, meta: RequestMeta): Promise<RegistrationUser> {
    const role = await this.client.query<{ id: string }>(
      `SELECT r.role_id::text AS id FROM roles r WHERE role_code='BUYER' AND deleted_at IS NULL
       AND EXISTS (SELECT 1 FROM role_permissions rp JOIN permissions p ON p.permission_id=rp.permission_id
                   WHERE rp.role_id=r.role_id AND p.permission_code='AUTH.LOGIN') FOR SHARE OF r`
    );
    if (!role.rows[0]) throw new Error('Missing BUYER login role');
    const created = await this.client.query<{ id: string }>(
      `INSERT INTO users(username,full_name,email,phone,identity_number,gender,date_of_birth,password_hash,reputation_score,trust_level,email_verification_required)
       VALUES($1,$2,$3,$4,$5,$6,$7,$8,85.00,'HIGH',true) RETURNING user_id::text AS id`,
      [input.username,input.name,input.email,input.phone,input.identityNumber,input.gender,input.dateOfBirth,passwordHash]
    );
    const id = created.rows[0]!.id;
    await this.client.query(
      `INSERT INTO reputation_summaries(user_id,reputation_score,trust_level,updated_at)
       VALUES($1::bigint,85.00,'HIGH',clock_timestamp())
       ON CONFLICT (user_id) DO UPDATE SET reputation_score=EXCLUDED.reputation_score,trust_level=EXCLUDED.trust_level,updated_at=clock_timestamp()`,
      [id]
    );
    await this.client.query('INSERT INTO user_roles(user_id,role_id) VALUES($1::bigint,$2::bigint)', [id,role.rows[0].id]);
    await this.client.query(
      'INSERT INTO user_addresses(user_id,recipient_name,phone,address_line,is_default) VALUES($1::bigint,$2,$3,$4,true)',
      [id,input.name,input.phone,input.address]
    );
    await this.audit(id,'USER.CREATE',meta);
    await this.client.query(
      `INSERT INTO integration_outbox(event_type,aggregate_type,aggregate_id,payload,correlation_id)
       VALUES('UserRegistered','USER',$1,$2,$3)`,
      [id,JSON.stringify({ userId: id }),meta.traceId]
    );
    return { id, username: input.username, email: input.email, passwordHash, active: true, verificationRequired: true, verified: false };
  }
  async pendingUser(username: string) {
    return this.findUser('username',username);
  }
  async pendingUserById(userId: string) {
    return this.findUser('user_id',userId);
  }
  private async findUser(column: 'username' | 'user_id', value: string) {
    const result = await this.client.query<RegistrationUser>(
      `SELECT user_id::text AS id,username,email,password_hash AS "passwordHash",
       (deleted_at IS NULL AND status='ACTIVE' AND (locked_until IS NULL OR locked_until<=clock_timestamp())) AS active,email_verification_required AS "verificationRequired",
       (email_verified_at IS NOT NULL) AS verified FROM users
       WHERE ${column==='username'?'lower(btrim(username))=lower($1)':'user_id=$1::bigint'} FOR UPDATE`, [value]
    );
    return result.rows[0] ?? null;
  }
  async issueToken(userId: string, digest: string, minutes: number, otpDigest: string) {
    // All issuance paths lock the user first. Bound resend frequency durably across processes.
    await this.client.query('SELECT user_id FROM users WHERE user_id=$1::bigint FOR UPDATE', [userId]);
    const recent = await this.client.query<{ count: number; tooSoon: boolean }>(
      `SELECT count(*)::int AS count, COALESCE(max(created_at)>clock_timestamp()-interval '60 seconds',false) AS "tooSoon"
       FROM email_verification_tokens WHERE user_id=$1::bigint AND created_at>clock_timestamp()-interval '1 hour'`, [userId]
    );
    if (recent.rows[0]!.tooSoon || recent.rows[0]!.count >= 5)
      throw new AppError(429,'VERIFICATION_RATE_LIMITED','Vui lòng đợi ít nhất 60 giây; mỗi tài khoản được gửi tối đa 5 email xác minh mỗi giờ.');
    await this.client.query('UPDATE email_verification_tokens SET revoked_at=clock_timestamp() WHERE user_id=$1::bigint AND revoked_at IS NULL AND consumed_at IS NULL', [userId]);
    await this.client.query(
      `INSERT INTO email_verification_tokens(user_id,token_hash,expires_at,otp_hash)
       VALUES($1::bigint,$2,clock_timestamp()+($3::int * interval '1 minute'),$4)`, [userId,digest,minutes,otpDigest]
    );
  }
  async verifyOtp(username: string, otpDigest: string, meta: RequestMeta) {
    // Serialize issuance and attempts on the account. Invalid attempts must COMMIT.
    const candidate = await this.pendingUser(username);
    if (!candidate || !candidate.active || !candidate.verificationRequired || candidate.verified) return false;
    const id = candidate.id;
    const current = await this.client.query<{ verification_id: string; otp_hash: string; failed_attempts: number }>(
      `SELECT verification_id,otp_hash,failed_attempts FROM email_verification_tokens
       WHERE user_id=$1::bigint AND otp_hash IS NOT NULL AND consumed_at IS NULL AND revoked_at IS NULL
         AND expires_at>clock_timestamp() AND failed_attempts<5
       ORDER BY created_at DESC,verification_id DESC LIMIT 1 FOR UPDATE`, [id]
    );
    const row = current.rows[0];
    if (!row) return false;
    if (row.otp_hash !== otpDigest) {
      await this.client.query(`UPDATE email_verification_tokens SET failed_attempts=failed_attempts+1,
        revoked_at=CASE WHEN failed_attempts>=4 THEN clock_timestamp() ELSE revoked_at END
        WHERE verification_id=$1`, [row.verification_id]);
      return false;
    }
    await this.client.query('UPDATE email_verification_tokens SET consumed_at=clock_timestamp() WHERE verification_id=$1', [row.verification_id]);
    await this.client.query('UPDATE users SET email_verified_at=clock_timestamp(),updated_at=NOW() WHERE user_id=$1::bigint', [id]);
    await this.client.query('UPDATE email_verification_tokens SET revoked_at=clock_timestamp() WHERE user_id=$1::bigint AND consumed_at IS NULL AND revoked_at IS NULL', [id]);
    await this.audit(id,'USER.EMAIL.VERIFY',meta);
    return true;
  }
  private async audit(id: string, action: string, meta: RequestMeta) {
    await this.client.query(
      `INSERT INTO audit_logs(actor_user_id,action,entity_type,entity_id,ip_address,user_agent)
       VALUES($1::bigint,$2,'USER',$1::text,$3,$4)`, [id,action,meta.ip,meta.userAgent]
    );
  }
}
export class PgRegistrationStore implements RegistrationStore {
  constructor(private pool: pg.Pool) {}
  async transaction<T>(work: (tx: RegistrationTx) => Promise<T>): Promise<T> {
    const client = await this.pool.connect();
    try {
      await client.query('BEGIN');
      const result = await work(new PgRegistrationTx(client));
      await client.query('COMMIT');
      return result;
    } catch (error) {
      await client.query('ROLLBACK').catch(() => undefined);
      const code = (error as { code?: string }).code;
      if (code === '23505') throw new AppError(409,'ACCOUNT_EXISTS','Tên đăng nhập, email, số điện thoại hoặc số giấy tờ đã được sử dụng.');
      throw error;
    } finally { client.release(); }
  }
}
