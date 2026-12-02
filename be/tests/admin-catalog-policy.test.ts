import { describe, expect, it, vi } from 'vitest';
import type { Pool, PoolClient } from 'pg';
import { PgAdminCatalogRepository } from '../src/modules/catalog/admin-catalog-repository.js';

const repository = new PgAdminCatalogRepository({} as Pool);
function database(value: string) {
  return { query: vi.fn().mockResolvedValue({ rows: [{ value }] }) } as unknown as PoolClient;
}
describe('Admin catalog policy formats', () => {
  it.each([
    ['["DRAFT","ACTIVE","INACTIVE"]', 'DRAFT,ACTIVE,INACTIVE'],
    ['[" DRAFT ","ACTIVE"]', 'DRAFT,ACTIVE'],
    ['"DRAFT, ACTIVE, INACTIVE"', 'DRAFT, ACTIVE, INACTIVE'],
    ['DRAFT, ACTIVE, INACTIVE', 'DRAFT, ACTIVE, INACTIVE'],
  ])('reads the product status allowlist from %s', async (raw, expected) => {
    expect(await repository.policy(database(raw), 'PRODUCT_STATUSES', 'DRAFT, ACTIVE, INACTIVE')).toBe(expected);
  });
  it.each(['[]', '["ACTIVE",null]', '["ACTIVE",2]', '[""]', '{}', 'true'])('rejects malformed status policy %s', async raw => {
    await expect(repository.policy(database(raw), 'PRODUCT_STATUSES', 'DRAFT')).rejects.toMatchObject({ code: 'INVALID_POLICY' });
  });
  it('keeps strict types for other configuration keys', async () => {
    await expect(repository.policy(database('[5]'), 'MAX_PRODUCT_IMAGES', 5)).rejects.toMatchObject({ code: 'INVALID_POLICY' });
    expect(await repository.policy(database('5'), 'MAX_PRODUCT_IMAGES', 5)).toBe(5);
    expect(await repository.policy(database('true'), 'PRODUCT_AUCTION_ENABLED', true)).toBe(true);
  });
});
