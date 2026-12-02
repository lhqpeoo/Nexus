import { hash } from 'bcryptjs';
import request from 'supertest';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createApp, logger } from '../src/app.js';
import { AuthService } from '../src/modules/user/services/auth.service.js';
import { AccessTokens } from '../src/shared/tokens.js';
import { MemoryStore } from './memory-store.js';
import { inventoryAdjustment, SellerInventoryService } from '../src/modules/fulfillment/seller-inventory-service.js';
import type { AdjustInventoryInput, InventoryItem, SellerInventoryStore } from '../src/modules/fulfillment/seller-inventory-types.js';
const origin = 'http://localhost:8443', id = '067438ab-7904-4527-923d-11da03e20748', key = 'ce8cbbf2-710b-4d02-846e-b18697e116b8';
const input: AdjustInventoryInput = { action: 'INBOUND', quantity: 1, reason: 'Additional stock', expectedVersion: 'a'.repeat(32) };
beforeEach(() => { logger.level = 'silent'; });
async function fixture() {
  const users = new MemoryStore(await hash('inventory-password', 4)); users.roles = ['SELLER']; users.permissions.push('PRODUCT.LIST', 'PRODUCT.UPDATE');
  const auth = new AuthService(users, new AccessTokens('inventory-test-secret-'.repeat(3)));
  const session = await auth.login('buyer', 'inventory-password', { ip: '127.0.0.1', userAgent: 'test', traceId: 'test' });
  const store: SellerInventoryStore = { overview: vi.fn().mockResolvedValue({ skuCount: 0 }), list: vi.fn().mockResolvedValue({ items: [] }), detail: vi.fn().mockResolvedValue(null), movements: vi.fn().mockResolvedValue(null), options: vi.fn().mockResolvedValue({ warehouses: [] }), transaction: vi.fn() };
  const service = new SellerInventoryService(store);
  const app = createApp(auth, { origin, secure: false, sellerInventory: service });
  const api = (method: 'get' | 'post', path: string) => request(app)[method]('/api/v1/seller/inventory' + path)
    .set('Authorization', `Bearer ${session.accessToken}`).set('Origin', origin).set('X-Nexus-Request', '1');
  return { app, api, store, service, users, token: session.accessToken };
}
describe('Seller inventory API and invariants', () => {
  it('requires live session, SELLER and existing exact read/write permissions', async () => {
    const f = await fixture(); expect((await request(f.app).get('/api/v1/seller/inventory')).status).toBe(401);
    f.users.roles = ['BUYER']; expect((await f.api('get', '')).status).toBe(403);
    f.users.roles = ['SELLER']; f.users.permissions = ['AUTH.LOGIN', 'PRODUCT.LIST'];
    expect((await f.api('get', '/options')).body.data.canAdjust).toBe(false);
    expect((await f.api('post', `/${id}/adjustments`).set('Idempotency-Key', key).send(input)).status).toBe(403);
    expect(f.store.transaction).not.toHaveBeenCalled();
  });
  it('rejects owner injection, invalid UUID/filter/page, fractional and invalid quantities before any write', async () => {
    const f = await fixture();
    for (const query of ['?sellerId=2', '?warehouseId=12', '?page=0', '?status=LOW_STOCK']) expect((await f.api('get', query)).status).toBe(400);
    expect((await f.api('get', '/123')).status).toBe(400);
    for (const body of [{ ...input, quantity: 1.5 }, { ...input, quantity: 0 }, { ...input, reason: '' }, { ...input, totalQuantity: 5 }, { ...input, action: 'RELEASE_RESERVED' }]) {
      const response = await f.api('post', `/${id}/adjustments`).set('Idempotency-Key', key).send(body);
      expect(response.status).toBe(400); expect(response.body.errors.length).toBeGreaterThan(0);
    }
    expect((await f.api('post', `/${id}/adjustments`).send(input)).status).toBe(400);
    expect(f.store.transaction).not.toHaveBeenCalled();
  });
  it('uses owner from JWT, detail API is separate and does not expose another seller inventory', async () => {
    const f = await fixture(); expect((await f.api('get', '')).status).toBe(200);
    expect(f.store.list).toHaveBeenCalledWith('1', expect.objectContaining({ page: 1, status: 'ALL' }));
    expect((await f.api('get', `/${id}`)).status).toBe(404); expect(f.store.detail).toHaveBeenCalledWith('1', id);
    expect((await f.api('get', `/${id}/movements`)).status).toBe(404);
    expect((await f.api('get', '/overview')).status).toBe(200);
    expect(f.store.overview).toHaveBeenCalledWith('1');
  });
  it('rejects CSRF and hides SQL or credential errors', async () => {
    const f = await fixture(); expect((await request(f.app).post(`/api/v1/seller/inventory/${id}/adjustments`).set('Authorization', `Bearer ${f.token}`).send(input)).status).toBe(403);
    vi.mocked(f.store.list).mockRejectedValue(new Error('database password=private'));
    const response = await f.api('get', ''); expect(response.status).toBe(503); expect(JSON.stringify(response.body)).not.toContain('private');
  });
  it('protects reserved stock and enforces bounds for intake, output, damage and restoration', () => {
    const row = { totalQuantity: 10, reservedQuantity: 2, unavailableQuantity: 1, availableQuantity: 7 };
    expect(inventoryAdjustment(row, { ...input, action: 'OUTBOUND', quantity: 7 })).toEqual({ total: 3, unavailable: 1 });
    expect(() => inventoryAdjustment(row, { ...input, action: 'OUTBOUND', quantity: 8 })).toThrow(/giữ chỗ/);
    expect(() => inventoryAdjustment(row, { ...input, action: 'MARK_UNAVAILABLE', quantity: 8 })).toThrow();
    expect(() => inventoryAdjustment(row, { ...input, action: 'RESTORE', quantity: 2 })).toThrow();
    expect(() => inventoryAdjustment(row, { ...input, quantity: 2147483647 })).toThrow();
    expect(() => inventoryAdjustment(row, { ...input, quantity: -1 })).toThrow();
    expect(inventoryAdjustment(row, { ...input, action: 'MARK_UNAVAILABLE', quantity: 2 })).toEqual({ total: 10, unavailable: 3 });
    expect(inventoryAdjustment(row, { ...input, action: 'RESTORE', quantity: 1 })).toEqual({ total: 10, unavailable: 0 });
  });
});
