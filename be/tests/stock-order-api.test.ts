import { hash } from 'bcryptjs';
import request from 'supertest';
import { describe, expect, it, vi } from 'vitest';
import { createApp, logger } from '../src/app.js';
import { AuthService } from '../src/modules/user/services/auth.service.js';
import { AccessTokens } from '../src/shared/tokens.js';
import { MemoryStore } from './memory-store.js';
import type { OrderStockService } from '../src/modules/checkout/order-stock-service.js';
import type { AuctionCheckoutService } from '../src/modules/checkout/auction-checkout-service.js';
const origin = 'http://localhost:8443', id = '067438ab-7904-4527-923d-11da03e20748';
async function fixture() {
  logger.level = 'silent';
  const users = new MemoryStore(await hash('stock-password', 4));
  users.roles = ['SELLER', 'BUYER']; users.permissions.push('ORDER.LIST','ORDER.VIEW','ORDER.CREATE','ORDER.CANCEL','PRODUCT.LIST','PRODUCT.UPDATE');
  const auth = new AuthService(users, new AccessTokens('stock-api-secret-'.repeat(4)));
  const session = await auth.login('buyer', 'stock-password', { ip: '127.0.0.1', userAgent: 'test', traceId: 'test' });
  const stock = { queue: vi.fn().mockResolvedValue({ items: [] }), dispatch: vi.fn().mockResolvedValue({ status: 'SHIPPING' }), cancel: vi.fn().mockResolvedValue({ status: 'CANCELLED' }) };
  const auction = { options: vi.fn().mockResolvedValue({}), create: vi.fn().mockResolvedValue({ orders: [] }) };
  const app = createApp(auth, { origin, secure: false, orderStock: stock as unknown as OrderStockService, auctionCheckout: auction as unknown as AuctionCheckoutService });
  const api = (method: 'get'|'post', path: string) => request(app)[method]('/api/v1' + path).set('Authorization', `Bearer ${session.accessToken}`).set('Origin', origin).set('X-Nexus-Request','1');
  return { app, api, users, stock, auction };
}
describe('Stock order routes enforce live identity and strict commands', () => {
  it('requires authenticated Seller permissions and rejects caller ownership/state injection', async () => {
    const f = await fixture(), path = `/seller/inventory/orders/${id}/dispatch`, body = { version: 'a'.repeat(32), note: 'Confirmed actual dispatch' };
    expect((await request(f.app).get('/api/v1/seller/inventory/orders')).status).toBe(401);
    expect((await f.api('get','/seller/inventory/orders')).body.data.canDispatch).toBe(false);
    expect((await f.api('get','/seller/inventory/orders?sellerId=9')).status).toBe(400);
    expect((await f.api('post',path).set('Idempotency-Key',id).send({ ...body, sellerId: '9' })).status).toBe(400);
    expect((await f.api('post',path).send(body)).status).toBe(400);
    expect(f.stock.dispatch).not.toHaveBeenCalled();
    expect((await f.api('post',path).set('Idempotency-Key',id).send(body)).status).toBe(200);
    expect(f.stock.dispatch.mock.calls[0]?.[0]).toBe('1');
    f.users.permissions = ['AUTH.LOGIN','PRODUCT.LIST'];
    expect((await f.api('get','/seller/inventory/orders')).status).toBe(403);
    expect((await f.api('post',path).set('Idempotency-Key',id).send(body)).status).toBe(403);
  });
  it('Buyer cancellation validates reason and ignores client stock/price/status commands', async () => {
    const f = await fixture(), path = `/orders/${id}/cancel`;
    expect((await f.api('post',path).send({ reason: 'x' })).status).toBe(400);
    expect((await f.api('post',path).send({ reason: 'Cancel fixture', reservedQuantity: 0 })).status).toBe(400);
    expect(f.stock.cancel).not.toHaveBeenCalled();
    expect((await f.api('post',path).send({ reason: 'Cancel fixture' })).status).toBe(200);
    f.users.roles = ['SELLER'];
    expect((await f.api('post',path).send({ reason: 'Cancel fixture' })).status).toBe(403);
  });
  it('auction winner order accepts no injected final price, COD, owner or stock fields', async () => {
    const f = await fixture(), path = `/orders/auction/${id}`, body = { addressId: '2', shippingMethod: 'GHN', paymentMethod: 'STRIPE' };
    for (const extra of [{ finalPrice: '1' }, { sellerId: '9' }, { paymentMethod: 'COD' }, { skuId: id }]) {
      expect((await f.api('post',path).set('Idempotency-Key',id).send({ ...body, ...extra })).status).toBe(400);
    }
    expect(f.auction.create).not.toHaveBeenCalled();
    expect((await f.api('post',path).set('Idempotency-Key',id).send(body)).status).toBe(200);
    expect(f.auction.create.mock.calls[0]?.[0]).toBe('1');
    f.users.roles = ['SELLER']; expect((await f.api('get',path+'/options')).status).toBe(403);
  });
});
