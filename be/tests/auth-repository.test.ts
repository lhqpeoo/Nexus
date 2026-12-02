import { describe, expect, it, vi } from 'vitest';
import type pg from 'pg';
import { PgAuthStore } from '../src/modules/user/repositories/auth.repository.js';

function fixture(failRefresh = false) {
  const query = vi.fn(async (text: string, values?: unknown[]) => {
    // Parameterized pg queries use the extended protocol: one statement per query.
    if (values && text.split(';').filter(part => part.trim()).length > 1)
      throw new Error('cannot insert multiple commands into a prepared statement');
    if (failRefresh && text.startsWith('UPDATE refresh_tokens')) throw new Error('DB write failed');
    return { rows: [] };
  });
  const release = vi.fn();
  const pool = { connect: vi.fn(async () => ({ query, release })) } as unknown as pg.Pool;
  return { store: new PgAuthStore(pool), query, release };
}

describe('PostgreSQL session revocation', () => {
  it('revokes the session and refresh tokens with separate parameterized queries in one transaction', async () => {
    const { store, query, release } = fixture();
    await store.transaction(tx => tx.revoke('42'));
    expect(query.mock.calls).toEqual([
      ['BEGIN'],
      ['UPDATE user_sessions SET revoked_at = COALESCE(revoked_at, NOW()) WHERE session_id = $1::bigint', ['42']],
      ['UPDATE refresh_tokens SET revoked_at = COALESCE(revoked_at, NOW()) WHERE session_id = $1::bigint', ['42']],
      ['COMMIT'],
    ]);
    expect(release).toHaveBeenCalledOnce();
  });

  it('rolls back instead of reporting logout success when refresh-token revocation fails', async () => {
    const { store, query, release } = fixture(true);
    await expect(store.transaction(tx => tx.revoke('42'))).rejects.toThrow('DB write failed');
    expect(query.mock.calls.some(([text]) => text === 'COMMIT')).toBe(false);
    expect(query.mock.calls.at(-1)).toEqual(['ROLLBACK']);
    expect(release).toHaveBeenCalledOnce();
  });
});
