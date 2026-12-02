import pg from 'pg';
import type { ActiveRoleRow, AuthEvent, AuthStore, AuthTx, NewSession, Policy, Principal, RefreshRow, RequestMeta, SessionRow, UserRow } from '../types/auth.js';

class PgAuthTx implements AuthTx {
  constructor(private client: pg.Pool | pg.PoolClient) {}

  async now() {
    const res = await this.client.query<{ now: Date }>('SELECT NOW() AS now');
    return res.rows[0]!.now;
  }

  async policy(): Promise<Policy> {
    const result = await this.client.query<{ key: string; value: string }>(
      `SELECT config_key AS "key", config_value AS value FROM system_configs
       WHERE config_key IN ('SESSION_TIMEOUT_MINUTES','ACCESS_TOKEN_EXPIRY_MINUTES','MAX_LOGIN_ATTEMPTS') AND is_secret = false`
    );
    const values = new Map(result.rows.map(r => [r.key, Number(JSON.parse(r.value))]));
    const get = (key: string) => {
      const value = values.get(key);
      if (!value || !Number.isSafeInteger(value) || value > 1440) throw new Error('Invalid auth policy');
      return value;
    };
    return { sessionMinutes: get('SESSION_TIMEOUT_MINUTES'), accessMinutes: get('ACCESS_TOKEN_EXPIRY_MINUTES'), maxAttempts: get('MAX_LOGIN_ATTEMPTS') };
  }

  private async user(column: 'username' | 'user_id', value: string, lock = true): Promise<UserRow | null> {
    const result = await this.client.query<UserRow>(
      `SELECT user_id::text AS id, username, full_name AS name, email, password_hash AS "passwordHash",
        status, (deleted_at IS NOT NULL) AS deleted,
        failed_login_attempts AS failed, locked_until AS "lockedUntil",
        COALESCE((to_jsonb(users)->>'email_verification_required')::boolean,false) AS "emailVerificationRequired",
        (to_jsonb(users)->>'email_verified_at') IS NOT NULL AS "emailVerified"
      FROM users WHERE ${column === 'username' ? 'lower(btrim(username)) = lower($1)' : 'user_id::text = $1'}${lock ? ' FOR UPDATE' : ''}`,
      [value]
    );
    return result.rows[0] ?? null;
  }

  userByUsername(username: string) { return this.user('username', username, true); }
  userById(id: string, lock = true) { return this.user('user_id', id, lock); }

  async eligibleRoles(userId: string): Promise<ActiveRoleRow[]> {
    const result = await this.client.query<ActiveRoleRow>(
      `SELECT r.role_id::text AS id, r.role_code AS code
       FROM user_roles ur
       JOIN roles r ON r.role_id = ur.role_id AND r.deleted_at IS NULL
       JOIN role_permissions rp ON rp.role_id = r.role_id
       JOIN permissions p ON p.permission_id = rp.permission_id
       WHERE ur.user_id = $1::bigint AND p.permission_code = 'AUTH.LOGIN'
       GROUP BY r.role_id, r.role_code
       ORDER BY CASE r.role_code
         WHEN 'BUYER' THEN 0
         WHEN 'SELLER' THEN 1
         WHEN 'SUPPORT' THEN 2
         WHEN 'ADMIN' THEN 3
         ELSE 4
       END, r.role_code`,
      [userId]
    );
    return result.rows;
  }

  async principal(user: UserRow, activeRoleId: string | null): Promise<Principal> {
    const [roles, availableRoles, permissions] = await Promise.all([
      this.client.query<{ id: string; role: string }>(
        `SELECT r.role_id::text AS id, r.role_code AS role FROM user_roles ur JOIN roles r ON r.role_id = ur.role_id
         WHERE ur.user_id = $1::bigint AND r.deleted_at IS NULL ORDER BY r.role_code`,
        [user.id]
      ),
      this.eligibleRoles(user.id),
      activeRoleId
        ? this.client.query<{ permission: string }>(
        `SELECT DISTINCT p.permission_code AS permission FROM user_roles ur
         JOIN roles r ON r.role_id = ur.role_id AND r.deleted_at IS NULL
         JOIN role_permissions rp ON rp.role_id = r.role_id
         JOIN permissions p ON p.permission_id = rp.permission_id
         WHERE ur.user_id = $1::bigint AND ur.role_id = $2::bigint ORDER BY p.permission_code`,
        [user.id, activeRoleId]
      )
        : Promise.resolve({ rows: [] as { permission: string }[] }),
    ]);
    return {
      id: user.id,
      username: user.username,
      name: user.name,
      email: user.email,
      roles: roles.rows.map(r => r.role),
      availableRoles: availableRoles.map((role) => role.code),
      activeRole: roles.rows.find((r) => r.id === activeRoleId)?.role ?? null,
      permissions: permissions.rows.map(r => r.permission),
    };
  }

  async failedLogin(user: UserRow, maxAttempts: number, lockMinutes: number) {
    await this.client.query(
      `UPDATE users SET
         failed_login_attempts = CASE WHEN locked_until IS NOT NULL AND locked_until <= NOW() THEN 1 ELSE failed_login_attempts + 1 END,
         locked_until = CASE WHEN (CASE WHEN locked_until IS NOT NULL AND locked_until <= NOW() THEN 1 ELSE failed_login_attempts + 1 END) >= $2
           THEN NOW() + ($3 || ' minutes')::interval ELSE NULL END,
         updated_at = NOW()
       WHERE user_id = $1::bigint`,
      [user.id, maxAttempts, lockMinutes]
    );
  }

  async loginAttempt(userId: string | null, username: string, success: boolean, reason: string | null, meta: RequestMeta) {
    await this.client.query(
      `INSERT INTO login_attempts(user_id, login_identifier, succeeded, failure_reason, ip_address, user_agent, attempted_at)
       VALUES($1, $2, $3, $4, $5, $6, NOW())`,
      [userId ? userId : null, username, success, reason, meta.ip, meta.userAgent]
    );
  }

  async newSession(input: NewSession) {
    const result = await this.client.query<{ id: string }>(
      `INSERT INTO user_sessions(user_id, active_role_id, token_hash, expires_at, ip_address, user_agent, created_at)
       VALUES($1::bigint, $2::bigint, $3, $4, $5, $6, NOW())
       RETURNING session_id::text AS id`,
      [input.userId, input.activeRoleId, input.sessionHash, input.expiresAt, input.meta.ip, input.meta.userAgent]
    );
    await this.client.query(
      `UPDATE users SET failed_login_attempts = 0, locked_until = NULL, last_login_at = NOW(), updated_at = NOW() WHERE user_id = $1::bigint`,
      [input.userId]
    );
    const id = result.rows[0]!.id;
    await this.insertRefresh({ id, userId: input.userId, activeRoleId: input.activeRoleId, expiresAt: input.expiresAt, revoked: false }, input.refreshHash, input.meta);
    return id;
  }

  async session(id: string, lock = true): Promise<SessionRow | null> {
    const result = await this.client.query<SessionRow>(
      `SELECT session_id::text AS id, user_id::text AS "userId",
       active_role_id::text AS "activeRoleId", expires_at AS "expiresAt",
       (revoked_at IS NOT NULL) AS revoked
       FROM user_sessions WHERE session_id = $1::bigint${lock ? ' FOR UPDATE' : ''}`,
      [id]
    );
    return result.rows[0] ?? null;
  }

  async setActiveRole(sessionId: string, activeRoleId: string) {
    const result = await this.client.query(
      'UPDATE user_sessions SET active_role_id = $2::bigint WHERE session_id = $1::bigint',
      [sessionId, activeRoleId]
    );
    if (result.rowCount !== 1) throw new Error('Authenticated session disappeared before role switch');
  }

  async refresh(hash: string): Promise<RefreshRow | null> {
    const result = await this.client.query<RefreshRow>(
      `SELECT refresh_token_id::text AS id, user_id::text AS "userId",
       session_id::text AS "sessionId", expires_at AS "expiresAt",
       (revoked_at IS NOT NULL) AS revoked
       FROM refresh_tokens WHERE token_hash = $1 FOR UPDATE`,
      [hash]
    );
    return result.rows[0] ?? null;
  }

  private async insertRefresh(session: SessionRow, hash: string, meta: RequestMeta) {
    const result = await this.client.query<{ id: string }>(
      `INSERT INTO refresh_tokens(user_id, session_id, token_hash, issued_at, expires_at, ip_address, user_agent)
       VALUES($1::bigint, $2::bigint, $3, NOW(), $4, $5, $6)
       RETURNING refresh_token_id::text AS id`,
      [session.userId, session.id, hash, session.expiresAt, meta.ip, meta.userAgent]
    );
    return result.rows[0]!.id;
  }

  async extendSession(sessionId: string, expiresAt: Date) {
    await this.client.query('UPDATE user_sessions SET expires_at = $2 WHERE session_id = $1::bigint', [sessionId, expiresAt]);
  }

  async rotate(oldId: string, session: SessionRow, hash: string, meta: RequestMeta) {
    const id = await this.insertRefresh(session, hash, meta);
    await this.client.query(
      `UPDATE refresh_tokens SET revoked_at = NOW(), replaced_by_token_id = $2::bigint WHERE refresh_token_id = $1::bigint`,
      [oldId, id]
    );
  }

  async revoke(sessionId: string) {
    await this.client.query(
      'UPDATE user_sessions SET revoked_at = COALESCE(revoked_at, NOW()) WHERE session_id = $1::bigint',
      [sessionId]
    );
    await this.client.query(
      'UPDATE refresh_tokens SET revoked_at = COALESCE(revoked_at, NOW()) WHERE session_id = $1::bigint',
      [sessionId]
    );
  }

  async audit(userId: string, action: string, sessionId: string, meta: RequestMeta, event?: AuthEvent, eventData: Record<string, string> = {}) {
    const payload = JSON.stringify({ userId, sessionId, ...eventData });
    await this.client.query(
      `INSERT INTO audit_logs(actor_user_id, action, entity_type, entity_id, ip_address, user_agent, created_at)
       VALUES($1::bigint, $2, 'USER_SESSION', $3, $4, $5, NOW())`,
      [userId, action, sessionId, meta.ip, meta.userAgent]
    );
    if (event) {
      await this.client.query(
        `INSERT INTO integration_outbox(event_type, aggregate_type, aggregate_id, payload, correlation_id, created_at)
         VALUES($1, 'USER', $2, $3, $4, NOW())`,
        [event, userId, payload, meta.traceId]
      );
    }
  }
}

export class PgAuthStore implements AuthStore {
  constructor(private pool: pg.Pool) {}

  async transaction<T>(work: (tx: AuthTx) => Promise<T>, readOnly = false): Promise<T> {
    if (readOnly) {
      return work(new PgAuthTx(this.pool));
    }
    const client = await this.pool.connect();
    try {
      await client.query('BEGIN');
      const value = await work(new PgAuthTx(client));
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
    const result = await this.pool.query<{ sid: string | null }>(
      'SELECT session_id::text AS sid FROM refresh_tokens WHERE token_hash = $1',
      [hash]
    );
    return result.rows[0]?.sid ?? null;
  }
}

export { PgAuthStore as SqlAuthStore };
