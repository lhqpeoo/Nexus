import 'dotenv/config';
import { hash } from 'bcryptjs';
import { readEnv } from '../config/env.js';
import { createPool } from './pool.js';
import { logger } from '../app.js';

async function seed() {
  const env = readEnv(process.env);
  if (env.NODE_ENV !== 'development') throw new Error('DEV environment only');
  const password = process.env.DEV_ACCOUNT_PASSWORD;
  if (!password || password.length < 12 || Buffer.byteLength(password, 'utf8') > 72) throw new Error('Set DEV_ACCOUNT_PASSWORD (12+ characters, at most 72 UTF-8 bytes) locally');
  const passwordHash = await hash(password, 12);
  const pool = createPool(env);
  const client = await pool.connect();
  try {
    const config = await client.query<{ value: string }>("SELECT config_value AS value FROM system_configs WHERE config_key='SYSTEM_ENV'");
    if (JSON.parse(config.rows[0]?.value ?? 'null') !== 'DEV') throw new Error('Database is not DEV');
    await client.query('BEGIN');
    for (const [index, role] of ['ADMIN', 'BUYER', 'SELLER', 'SUPPORT'].entries()) {
      const username = `nexus_${role.toLowerCase()}_dev`;
      const result = await client.query<{ id: string }>(
        'SELECT user_id::text AS id FROM users WHERE username = $1 FOR UPDATE',
        [username]
      );
      if (result.rows.length) { logger.info({ username, status: 'skipped' }, 'DEV account already exists; left unchanged'); continue; }
      const roleResult = await client.query<{ id: string }>(
        'SELECT role_id::text AS id FROM roles WHERE role_code = $1 AND deleted_at IS NULL',
        [role]
      );
      const roleId = roleResult.rows[0]?.id;
      if (!roleId) throw new Error('Missing baseline role: ' + role);
      const userRes = await client.query<{ id: string }>(
        `INSERT INTO users(username, email, phone, identity_number, full_name, password_hash, gender, status, created_at, updated_at)
         VALUES($1, $2, $3, $4, $5, $6, 'UNSPECIFIED', 'ACTIVE', NOW(), NOW())
         RETURNING user_id::text AS id`,
        [username, `${username}@example.invalid`, `DEV-NEXUS-000${index + 1}`, `DEV-NEXUS-${role}`, `Nexus ${role} DEV`, passwordHash]
      );
      const newUserId = userRes.rows[0]!.id;
      await client.query('INSERT INTO user_roles(user_id, role_id, assigned_at) VALUES($1::bigint, $2::bigint, NOW())', [newUserId, roleId]);
      await client.query('INSERT INTO audit_logs(actor_user_id, action, entity_type, entity_id, created_at) VALUES(NULL, $1, $2, $3, NOW())', ['DEV_ACCOUNT_SEEDED', 'USER', newUserId]);
      logger.info({ username, role, status: 'staged' }, 'DEV account prepared');
    }
    await client.query('COMMIT');
    logger.info({ status: 'committed' }, 'DEV seed complete');
  } catch (error) {
    await client.query('ROLLBACK').catch(() => undefined);
    throw error;
  } finally {
    client.release();
    await pool.end();
  }
}
seed().catch(() => { logger.error({ code: 'DEV_SEED_FAILED' }, 'Check DEV configuration, password, baseline roles, and account uniqueness. No existing account is overwritten.'); process.exitCode = 1; });
