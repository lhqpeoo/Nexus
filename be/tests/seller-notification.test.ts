import { hash } from 'bcryptjs';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import request from 'supertest';
import { createApp, logger } from '../src/app.js';
import { AuthService } from '../src/modules/user/services/auth.service.js';
import { AccessTokens } from '../src/shared/tokens.js';
import { MemoryStore } from './memory-store.js';
import { SellerNotificationService, inventoryNotificationAdjustment } from '../src/modules/notification/seller-notification-service.js';
import { notificationGroups, type SellerNotificationStore } from '../src/modules/notification/seller-notification-types.js';
import { sellerNotificationEvents } from '../src/modules/notification/seller-notification-events.js';

const origin = 'http://localhost:8443', id = '067438ab-7904-4527-923d-11da03e20748';
beforeEach(() => { logger.level = 'silent'; });
async function fixture() {
  const users = new MemoryStore(await hash('notification-password', 4));
  users.roles = ['SELLER']; users.permissions.push('NOTIFICATION.VIEW', 'NOTIFICATION.MANAGE_PREFERENCE');
  const auth = new AuthService(users, new AccessTokens('notification-test-secret-'.repeat(3)));
  const session = await auth.login('buyer', 'notification-password', { ip: '127.0.0.1', userAgent: 'test', traceId: 'test' });
  const summary = { unreadCount: 1, totalItems: 1, version: 'v1' };
  const store: SellerNotificationStore = {
    list: vi.fn().mockResolvedValue({ ...summary, items: [], page: 1, pageSize: 10, totalPages: 1, filteredItems: 0 }),
    summary: vi.fn().mockResolvedValue(summary), detail: vi.fn().mockResolvedValue(null), adjustmentContext: vi.fn().mockResolvedValue(null), markRead: vi.fn().mockResolvedValue(true),
    preferences: vi.fn().mockResolvedValue([]), savePreferences: vi.fn().mockResolvedValue(undefined),
    policy: vi.fn().mockResolvedValue({ emailEnabled: true, pushEnabled: true, retryLimit: 3 }),
  };
  const service = new SellerNotificationService(store);
  const app = createApp(auth, { origin, secure: false, sellerNotifications: service });
  const api = (method: 'get' | 'patch' | 'put', path: string) => request(app)[method]('/api/v1/seller/notifications' + path)
    .set('Authorization', `Bearer ${session.accessToken}`).set('Origin', origin).set('X-Nexus-Request', '1');
  return { app, api, store, users, service, token: session.accessToken };
}
const preferences = () => notificationGroups.flatMap(group => (['PUSH', 'EMAIL'] as const).map(channel => ({ group, channel, enabled: true })));
describe('Seller notifications', () => {
  it('reads adjustment reasons from structured events or the exact legacy message without inventing missing details', () => {
    const payload = { action: 'OUTBOUND', quantity: 2 };
    expect(inventoryNotificationAdjustment({ payload: JSON.stringify(payload), message: 'Xuất kho: 2. Kiểm kê thiếu hàng' })).toEqual({ ...payload, reason: 'Kiểm kê thiếu hàng' });
    expect(inventoryNotificationAdjustment({ payload: JSON.stringify({ ...payload, reason: 'Lý do mới' }), message: 'Xuất kho: 2. Lý do cũ' })?.reason).toBe('Lý do mới');
    expect(inventoryNotificationAdjustment({ payload: JSON.stringify(payload), message: 'Unrelated event text' })?.reason).toBeNull();
    for (const invalid of ['broken JSON', 'null', '[]', '{"action":"__proto__","quantity":1}', '{"action":"OUTBOUND","quantity":-1}'])
      expect(inventoryNotificationAdjustment({ payload: invalid, message: 'Xuất kho: 2. Không được suy đoán' })).toBeNull();
  });
  it('enriches only an owned inventory notification detail and never asks for adjustment data after an ownership failure', async () => {
    const f = await fixture();
    vi.mocked(f.store.detail).mockResolvedValue({ notificationId: id, notificationType: 'InventoryAdjusted' } as Awaited<ReturnType<SellerNotificationStore['detail']>>);
    vi.mocked(f.store.adjustmentContext).mockResolvedValue({ payload: JSON.stringify({ action: 'RESTORE', quantity: 1, reason: 'Đã kiểm tra xong' }), message: null });
    expect((await f.api('get', `/${id}`)).body.data.inventoryAdjustment).toEqual({ action: 'RESTORE', quantity: 1, reason: 'Đã kiểm tra xong' });
    expect(f.store.adjustmentContext).toHaveBeenCalledWith('1', id);
    vi.mocked(f.store.adjustmentContext).mockClear(); vi.mocked(f.store.detail).mockResolvedValue(null);
    expect((await f.api('get', `/${id}`)).status).toBe(404);
    expect(f.store.adjustmentContext).not.toHaveBeenCalled();
  });
  it('requires authentication, SELLER and exact permissions for history and settings', async () => {
    const f = await fixture();
    expect((await request(f.app).get('/api/v1/seller/notifications')).status).toBe(401);
    f.users.roles = ['BUYER']; expect((await f.api('get', '')).status).toBe(403);
    f.users.roles = ['SELLER']; f.users.permissions = ['AUTH.LOGIN', 'NOTIFICATION.VIEW'];
    expect((await f.api('get', '/preferences')).body.data.canManage).toBe(false);
    expect((await f.api('put', '/preferences').send({ preferences: preferences() })).status).toBe(403);
    f.users.permissions = ['AUTH.LOGIN']; expect((await f.api('get', '/summary')).status).toBe(403);
  });
  it('derives ownership from JWT, rejects owner injection, validates UUID and filters', async () => {
    const f = await fixture();
    expect((await f.api('get', '?userId=2')).status).toBe(400);
    expect((await f.api('get', '?group=INVALID')).status).toBe(400);
    expect((await f.api('get', '?page=0')).status).toBe(400);
    expect((await f.api('patch', '/123/read')).status).toBe(400);
    expect((await f.api('get', '')).status).toBe(200);
    expect(f.store.list).toHaveBeenCalledWith('1', expect.objectContaining({ page: 1, read: 'ALL' }));
    expect((await f.api('get', `/${id}`)).status).toBe(404);
    expect(f.store.detail).toHaveBeenCalledWith('1', id);
  });
  it('marks only the authenticated inbox and treats repeated reads as idempotent', async () => {
    const f = await fixture();
    expect((await f.api('patch', `/${id}/read`)).status).toBe(200);
    expect((await f.api('patch', `/${id}/read`)).status).toBe(200);
    expect(f.store.markRead).toHaveBeenCalledWith('1', id);
    expect((await f.api('patch', '/read-all')).status).toBe(200);
    expect(f.store.markRead).toHaveBeenCalledWith('1', undefined);
    vi.mocked(f.store.markRead).mockResolvedValue(false);
    expect((await f.api('patch', `/${id}/read`)).status).toBe(404);
  });
  it('never allows disabling transactional notifications or submitting duplicate/missing preference pairs', async () => {
    const f = await fixture(), value = preferences();
    expect((await f.api('put', '/preferences').send({ preferences: value.map(p => p.group === 'ORDER' ? { ...p, enabled: false } : p) })).status).toBe(400);
    expect((await f.api('put', '/preferences').send({ preferences: [...value.slice(1), value[1]] })).status).toBe(400);
    expect((await f.api('put', '/preferences').send({ preferences: value.slice(1) })).status).toBe(400);
    const saved = await f.api('put', '/preferences').send({ preferences: value });
    expect(saved.status).toBe(200); expect(saved.body.data.emailAvailable).toBe(false);
    expect(f.store.savePreferences).toHaveBeenCalledWith('1', value);
  });
  it('rejects CSRF, hides internal database errors and does not route Buyer outbid events to Seller', async () => {
    const f = await fixture();
    const csrf = await request(f.app).patch('/api/v1/seller/notifications/read-all').set('Authorization', `Bearer ${f.token}`);
    expect(csrf.status).toBe(403); expect(f.store.markRead).not.toHaveBeenCalled();
    vi.mocked(f.store.list).mockRejectedValue(new Error('SQL password=private'));
    const response = await f.api('get', '');
    expect(response.status).toBe(503); expect(JSON.stringify(response.body)).not.toContain('private');
    expect(sellerNotificationEvents.Outbid).toBeUndefined();
  });
});
