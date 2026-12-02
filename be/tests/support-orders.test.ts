import { randomUUID } from 'node:crypto';
import { describe, expect, it, vi } from 'vitest';
import request from 'supertest';
import { createApp, logger } from '../src/app.js';
import { AdminService } from '../src/modules/admin/admin-service.js';
import type { AdminOrderService } from '../src/modules/admin/admin-order-service.js';
import type { AdminRepository } from '../src/modules/admin/admin-types.js';
import type { OrderReceiptService } from '../src/modules/commerce/order-receipt-service.js';
import type { AuthService } from '../src/modules/user/services/auth.service.js';

function setup() {
  logger.level = 'silent';
  const actor = { id: '93', roles: ['SUPPORT'], permissions: ['ORDER.LIST', 'ORDER.VIEW', 'ORDER.CANCEL', 'ORDER.REFUND'] };
  const auth = { authenticate: vi.fn(async () => ({ user: actor })) } as unknown as AuthService;
  const orders = {
    list: vi.fn(async () => ({ items: [], totalItems: 0 })),
    detail: vi.fn(async (_id: string, canCancel: boolean) => ({ actions: { canCancel } })),
    cancel: vi.fn(async () => ({ status: 'CANCELLED' })),
  };
  const receipt = { receiptId: randomUUID(), number: 'RC-93', issuedAt: '2026-11-26T00:00:00Z' };
  const receipts = { forOrder: vi.fn(async () => receipt), document: vi.fn(async () => receipt) };
  const app = createApp(auth, { origin: 'http://localhost:8443', secure: false,
    admin: new AdminService({} as AdminRepository, orders as unknown as AdminOrderService,
      receipts as unknown as OrderReceiptService) });
  const id = randomUUID(), refundId = randomUUID();
  const api = (method: 'get' | 'post', path = '') => request(app)[method](`/api/v1/admin/orders${path}`)
    .set('Authorization', 'Bearer staff-test-token').set('Origin', 'http://localhost:8443').set('X-Nexus-Request', '1');
  return { actor, orders, api, id, refundId, receipt, receipts, app };
}
const cancel = { reason: 'Khách yêu cầu hủy đơn', version: 'a'.repeat(32) };

describe('Support orders use live staff permissions and the existing guarded order workflow', () => {
  it('lists real service data, returns details and passes the Support actor for cancellation', async () => {
    const { api, id, orders } = setup();
    expect((await api('get')).body).toMatchObject({ items: [], totalItems: 0 });
    expect((await api('get', `/${id}`)).body.actions.canCancel).toBe(true);
    expect((await api('post', `/${id}/cancel`).send(cancel)).status).toBe(200);
    expect(orders.cancel).toHaveBeenLastCalledWith('93', id, cancel, expect.any(String), 'Support');
  });

  it('separates list, detail, receipt and cancellation permissions even for Support', async () => {
    const { actor, api, id, orders, receipt, receipts } = setup();
    actor.permissions = ['ORDER.LIST'];
    expect((await api('get')).status).toBe(200);
    expect((await api('get', `/${id}`)).status).toBe(403);
    expect((await api('get', `/${id}/receipt`)).status).toBe(403);
    actor.permissions = ['ORDER.VIEW'];
    expect((await api('get')).status).toBe(403);
    expect((await api('get', `/${id}`)).body.actions.canCancel).toBe(false);
    expect((await api('get', `/${id}/receipt`)).body).toEqual({ receipt });
    expect(receipts.forOrder).toHaveBeenCalledWith(id);
    expect((await api('post', `/${id}/cancel`).send(cancel)).status).toBe(403);
    actor.permissions = ['ORDER.CANCEL'];
    expect((await api('post', `/${id}/cancel`).send(cancel)).status).toBe(403);
    expect(orders.cancel).not.toHaveBeenCalled();
  });

  it('removes refund actions while keeping the authenticated receipt document route', async () => {
    const { api, id, refundId, app, receipts, receipt } = setup();
    for (const suffix of ['', `/${refundId}/decision`, `/${refundId}/complete`]) {
      expect((await api('post', `/${id}/refunds${suffix}`).send({})).status).toBe(404);
    }
    const document = await request(app).get(`/api/v1/receipts/${receipt.receiptId}`).set('Authorization', 'Bearer staff-test-token');
    expect(document.body).toEqual(receipt);
    expect(receipts.document).toHaveBeenCalledWith(receipt.receiptId, expect.objectContaining({ id: '93' }));
  });

  it.each(['BUYER', 'SELLER'])('does not turn %s into staff through forged permissions', async role => {
    const { actor, api, id, orders } = setup();
    actor.roles = [role];
    expect((await api('get')).status).toBe(403);
    expect((await api('get', `/${id}`)).status).toBe(403);
    expect((await api('post', `/${id}/cancel`).send(cancel)).status).toBe(403);
    expect(orders.list).not.toHaveBeenCalled();
  });

  it('validates UUIDs and cancellation input before calling services', async () => {
    const { api, id, orders, receipts } = setup();
    expect((await api('get', '/123')).status).toBe(400);
    expect((await api('get', '/123/receipt')).status).toBe(400);
    expect((await api('post', `/${id}/cancel`).send({ ...cancel, reason: ' ' })).status).toBe(400);
    expect((await api('post', `/${id}/cancel`).send({ ...cancel, status: 'COMPLETED' })).status).toBe(400);
    expect(orders.cancel).not.toHaveBeenCalled();
    expect(receipts.forOrder).not.toHaveBeenCalled();
  });
});
