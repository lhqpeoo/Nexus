import { describe, expect, it, vi } from 'vitest';
import type pg from 'pg';
import { PgPasswordResetStore } from '../src/modules/user/repositories/password-reset.repository.js';

function fixture(failure?: string, deadlocks = 0) {
  const query = vi.fn(async (sql: string, values?: unknown[]) => {
    if (values && sql.split(';').filter(p => p.trim()).length > 1) throw new Error('Multiple prepared statements');
    if (sql.startsWith('SELECT u.user_id')) return { rows: [{ id: '42', email: 'buyer@example.invalid', passwordHash: 'private-hash', active: true, canReset: true }] };
    if (sql.startsWith('SELECT count(*)')) return { rows: [{ count: 0, tooSoon: false }] };
    if (sql.startsWith('SELECT config_value')) return { rows: [{ value: '"STANDARD"' }] };
    if (sql.startsWith('SELECT reset_id')) return { rows: [{ id: '7', digest: 'a'.repeat(64), attempts: 0 }] };
    if (failure && sql.startsWith(failure)) throw new Error('Write failed');
    if (sql.startsWith('UPDATE users') && deadlocks-- > 0) throw Object.assign(new Error('Deadlock'), { code: '40P01' });
    return { rows: [] };
  });
  const release = vi.fn();
  const pool = { connect: vi.fn(async () => ({ query, release })) } as unknown as pg.Pool;
  return { store: new PgPasswordResetStore(pool), query, release };
}
const meta = { ip: '127.0.0.1', userAgent: 'test', traceId: 'correlation' };
describe('PostgreSQL reset transaction contract', () => {
  it('locks sessions before the account and parameterizes untrusted email', async () => {
    const { store, query } = fixture(); const email = "x' OR 1=1 --";
    await store.transaction(tx => tx.userByEmail(email, true));
    const selects = query.mock.calls.filter(([sql]) => sql.startsWith('SELECT'));
    expect(selects[0][0]).toContain('FOR UPDATE OF s'); expect(selects[1][0]).toContain('FOR UPDATE OF u');
    expect(selects.every(([sql, values]) => !sql.includes(email) && values?.[0] === email)).toBe(true);
    expect(selects[1][0]).toContain("p.permission_code='PROFILE.RESET_PASSWORD'");
  });
  it('issues/revokes OTPs with UTC timestamps under the account lock', async () => {
    const { store, query } = fixture();
    await store.transaction(async tx => { await tx.userByEmail('buyer@example.invalid', false); expect(await tx.issue('42', 'a'.repeat(64), 'b'.repeat(64))).toBe(true); });
    const insert = query.mock.calls.find(([sql]) => sql.startsWith('INSERT INTO password_reset_tokens'))!;
    expect(insert[1]).toEqual(['42', 'b'.repeat(64), 'a'.repeat(64)]);
    expect(insert[0]).toContain("AT TIME ZONE 'UTC'"); expect(insert[0]).toContain("interval '5 minutes'");
    expect(query.mock.calls.find(([sql]) => sql.startsWith('SELECT count(*)'))?.[0]).toContain("interval '1 hour'");
  });
  it('does not issue or invalidate another code during cooldown', async () => {
    const { store, query } = fixture();
    query.mockImplementation(async () => ({ rows: [{ count: 1, tooSoon: true }] }));
    expect(await store.transaction(tx => tx.issue('42', 'a'.repeat(64), 'b'.repeat(64)))).toBe(false);
    expect(query.mock.calls.some(([sql]) => /UPDATE|INSERT/.test(sql))).toBe(false);
  });
  it('requires unused/unrevoked/unexpired OTPs and persists failed attempts', async () => {
    const { store, query } = fixture();
    await store.transaction(async tx => { await tx.current('42'); await tx.reject('7'); expect(await tx.standardPasswordPolicy()).toBe(true); });
    const select = query.mock.calls.find(([sql]) => sql.startsWith('SELECT reset_id'))![0];
    for (const clause of ['otp_hash IS NOT NULL', 'used_at IS NULL', 'revoked_at IS NULL', 'failed_attempts<5', 'FOR UPDATE']) expect(select).toContain(clause);
    expect(query.mock.calls.find(([sql]) => sql.startsWith('UPDATE password_reset_tokens'))![0]).toContain('failed_attempts>=4');
    expect(query.mock.calls.at(-1)).toEqual(['COMMIT']);
  });
  it('atomically consumes reset codes, changes password, revokes all sessions and appends safe audit/outbox payloads', async () => {
    const { store, query, release } = fixture();
    await store.transaction(tx => tx.complete('42', 'new-private-hash', meta));
    const writes = query.mock.calls.filter(([sql]) => /^(UPDATE|INSERT)/.test(sql));
    expect(writes.map(([sql]) => sql.split(/\s+/).slice(0, 3).join(' '))).toEqual([
      'UPDATE users SET', 'UPDATE password_reset_tokens SET', 'UPDATE user_sessions SET', 'UPDATE refresh_tokens SET', 'INSERT INTO audit_logs(actor_user_id,action,entity_type,entity_id,ip_address,user_agent,created_at)', 'INSERT INTO integration_outbox(event_type,aggregate_type,aggregate_id,payload,correlation_id,created_at)',
    ]);
    expect(writes[0][1]).toEqual(['42', 'new-private-hash']);
    expect(writes[4][0]).toContain('PROFILE.RESET_PASSWORD'); expect(writes[5][0]).toContain('UserPasswordReset');
    expect(writes[5][1]).toEqual(['42', '{"userId":"42"}', 'correlation']);
    expect(JSON.stringify(writes.slice(1))).not.toContain('new-private-hash');
    expect(writes[0][0]).not.toMatch(/locked_until|email_verified_at|failed_login_attempts/);
    expect(query.mock.calls.at(-1)).toEqual(['COMMIT']); expect(release).toHaveBeenCalledOnce();
  });
  it.each(['UPDATE users', 'UPDATE refresh_tokens', 'INSERT INTO audit_logs', 'INSERT INTO integration_outbox'])('rolls back on %s failure', async prefix => {
    const { store, query, release } = fixture(prefix);
    await expect(store.transaction(tx => tx.complete('42', 'new-hash', meta))).rejects.toThrow('Write failed');
    expect(query.mock.calls.some(([sql]) => sql === 'COMMIT')).toBe(false);
    expect(query.mock.calls.at(-1)).toEqual(['ROLLBACK']); expect(release).toHaveBeenCalledOnce();
  });
  it('retries a complete transaction after deadlock and stops after three attempts', async () => {
    const retry = fixture(undefined, 1);
    await retry.store.transaction(tx => tx.complete('42', 'new-hash', meta));
    expect(retry.release).toHaveBeenCalledTimes(2); expect(retry.query.mock.calls.filter(([sql]) => sql === 'COMMIT')).toHaveLength(1);
    const bounded = fixture(undefined, 3);
    await expect(bounded.store.transaction(tx => tx.complete('42', 'new-hash', meta))).rejects.toMatchObject({ code: '40P01' });
    expect(bounded.release).toHaveBeenCalledTimes(3); expect(bounded.query.mock.calls.some(([sql]) => sql === 'COMMIT')).toBe(false);
  });
});
