import { randomUUID } from 'node:crypto';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { hash } from 'bcryptjs';
import request from 'supertest';
import { MemoryStore } from './memory-store.js';
import { AuthService } from '../src/modules/user/services/auth.service.js';
import { AccessTokens } from '../src/shared/tokens.js';
import { createApp, logger } from '../src/app.js';
import { SellerProductService } from '../src/modules/catalog/seller-product-service.js';
import { createSellerProductDto } from '../src/modules/catalog/seller-product-dto.js';

const body = { productName: 'Sản phẩm mới', description: 'Mô tả sản phẩm', categoryId: '1', warehouseId: '1', basePrice: '250000', quantity: 5, weightGrams: 500, images: [] };
const origin = 'http://localhost:8443';
const meta = { ip: '127.0.0.1', userAgent: 'seller-test', traceId: 'seller-test' };
beforeEach(() => { logger.level = 'silent'; });
async function fixture() {
  const store = new MemoryStore(await hash('product-test-password', 4));
  store.roles = ['SELLER']; store.permissions.push('PRODUCT.CREATE', 'PRODUCT.LIST');
  const auth = new AuthService(store, new AccessTokens('seller-test-token-secret-'.repeat(3)));
  const session = await auth.login('buyer', 'product-test-password', meta);
  const service = new SellerProductService({ async transaction() { throw new Error('SQL secret must stay hidden'); } });
  const create = vi.spyOn(service, 'create').mockResolvedValue({ productId: '101', productName: body.productName,
    categoryId: '1', categoryName: 'Danh mục từ database', basePrice: body.basePrice, quantity: 5, status: 'ACTIVE', imageUrl: null,
    createdAt: new Date().toISOString(), skuId: '201', skuCode: 'AUTO-SKU', warehouseId: '1' });
  const list = vi.spyOn(service, 'list').mockResolvedValue({ items: [], totalItems: 0, page: 1, pageSize: 12, totalPages: 0 });
  const app = createApp(auth, { origin, secure: false, sellerProducts: service });
  const api = (method: 'get' | 'post', path = '') => request(app)[method]('/api/v1/seller/products' + path)
    .set('Authorization', `Bearer ${session.accessToken}`).set('Origin', origin).set('X-Nexus-Request', '1').set('Idempotency-Key', randomUUID());
  return { app, api, store, session, create, list };
}
describe('Seller product API guards and validation', () => {
  it('requires authenticated SELLER and operation-specific permission', async () => {
    const { app, api, store, create } = await fixture();
    expect((await request(app).get('/api/v1/seller/products')).status).toBe(401);
    store.roles = ['BUYER']; expect((await api('post').send(body)).status).toBe(403);
    store.roles = ['SELLER']; store.permissions = store.permissions.filter(p => p !== 'PRODUCT.CREATE');
    expect((await api('post').send(body)).status).toBe(403);
    expect((await api('get', '/options')).status).toBe(403); expect(create).not.toHaveBeenCalled();
  });
  it('uses the authenticated seller, rejects injected ownership, and envelopes field errors', async () => {
    const { api, create, list, session } = await fixture();
    const response = await api('post').send(body); expect(response.status).toBe(201); expect(response.body.data.productId).toBe('101');
    expect(create.mock.calls[0]![0]).toBe(session.user.id);
    expect((await api('post').send({ ...body, sellerId: '999' })).status).toBe(400);
    const invalid = await api('post').send({ ...body, quantity: -1 });
    expect(invalid.status).toBe(400); expect(invalid.body.errors.some((e: { field: string }) => e.field === 'quantity')).toBe(true);
    await api('get', '?sellerId=999'); expect(list.mock.calls[0]![0]).toBe(session.user.id);
  });
  it('rejects CSRF and invalid idempotency keys before writing', async () => {
    const { app, api, create } = await fixture();
    expect((await request(app).post('/api/v1/seller/products').set('Origin', 'https://other.example').send(body)).status).toBe(403);
    expect((await api('post').set('Idempotency-Key', 'invalid').send(body)).status).toBe(400);
    expect(create).not.toHaveBeenCalled();
  });
  it('hides unexpected database errors', async () => {
    const { api, create } = await fixture(); create.mockRejectedValueOnce(new Error('SQL secret'));
    const response = await api('post').send(body); expect(response.status).toBe(503); expect(JSON.stringify(response.body)).not.toContain('SQL secret');
  });
  it('accepts exact large VND strings and draft zero values; rejects invalid product data', () => {
    expect(createSellerProductDto.parse({ ...body, basePrice: '999999999999' }).basePrice).toBe('999999999999');
    expect(createSellerProductDto.parse({ ...body, basePrice: '0', quantity: 0, status: 'DRAFT' }).images).toEqual([]);
    for (const change of [{ basePrice: 250000 }, { basePrice: '1.5' }, { basePrice: '-1' }, { basePrice: '0' }, { quantity: 0 },
      { quantity: 1.5 }, { quantity: 2147483648 }, { weightGrams: 0 }, { categoryId: '9223372036854775808' }, { description: '' },
      { categoryId: 'abc' }, { warehouseId: '1.5' }, { basePrice: '1000000000000' }, { images: [{ imageUrl: 'not-a-url' }] },
      { conditionType: 'OTHER' }, { images: [{ imageUrl: 'file:///private/photo.jpg' }] }, { images: Array(6).fill({ imageUrl: 'https://example.com/a.jpg' }) }]) {
      expect(createSellerProductDto.safeParse({ ...body, ...change }).success, JSON.stringify(change)).toBe(false);
    }
  });
});
