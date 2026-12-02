import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { createServer } from 'vite';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
let server, types, Detail, Preferences, Page, service, api, streamNotifications, apiModule;
before(async () => {
  server = await createServer({ configFile: false, envDir: false, optimizeDeps: { noDiscovery: true, include: [] }, server: { middlewareMode: true, hmr: false }, esbuild: { jsx: 'automatic' } });
  types = await server.ssrLoadModule('/src/features/fulfillment-notify/types/seller-notification-types.ts');
  ({ SellerNotificationDetail: Detail } = await server.ssrLoadModule('/src/features/fulfillment-notify/components/SellerNotificationDetail.tsx'));
  ({ SellerNotificationPreferences: Preferences } = await server.ssrLoadModule('/src/features/fulfillment-notify/components/SellerNotificationPreferences.tsx'));
  ({ SellerNotificationsPage: Page } = await server.ssrLoadModule('/src/features/fulfillment-notify/components/SellerNotificationsPage.tsx'));
  ({ sellerNotificationService: service, streamSellerNotifications: streamNotifications } = await server.ssrLoadModule('/src/features/fulfillment-notify/services/seller-notification-service.ts'));
  apiModule = await server.ssrLoadModule('/src/api/api-client.ts'); ({ apiClient: api } = apiModule);
});
after(async () => { await server?.close(); });
test('notification stream stops after a repeated 401 instead of endlessly refreshing credentials', async () => {
  const originalFetch = globalThis.fetch, originalPost = api.post, controller = new AbortController();
  let requests = 0, refreshes = 0; const connected = [];
  globalThis.fetch = async () => {
    requests++; if (requests > 3) controller.abort(); // Bound the test even if the regression returns.
    return new Response('', { status: 401 });
  };
  api.post = async (path) => { assert.equal(path, '/auth/refresh'); refreshes++; return { data: { accessToken: 'test-only-stream-token' } }; };
  try {
    await assert.rejects(streamNotifications(controller.signal, () => {}, value => connected.push(value)), e => e.status === 401 && e.code === 'NOTIFICATION_SESSION_INVALID');
    assert.equal(requests, 2); assert.equal(refreshes, 1); assert.equal(connected.at(-1), false);
  } finally { controller.abort(); globalThis.fetch = originalFetch; api.post = originalPost; apiModule.setSession(null); }
});
test('notification stream rejects revoked permissions without retrying or refreshing', async () => {
  const originalFetch = globalThis.fetch, originalPost = api.post, controller = new AbortController();
  let requests = 0, refreshes = 0;
  globalThis.fetch = async () => { requests++; return new Response('', { status: 403 }); };
  api.post = async () => { refreshes++; throw new Error('Must not refresh'); };
  try {
    await assert.rejects(streamNotifications(controller.signal, () => {}, () => {}), e => e.status === 403);
    assert.equal(requests, 1); assert.equal(refreshes, 0);
  } finally { controller.abort(); globalThis.fetch = originalFetch; api.post = originalPost; }
});
const id = '067438ab-7904-4527-923d-11da03e20748';
const item = { notificationId: id, notificationType: 'ProductCreated', group: 'PRODUCT', channel: 'PUSH',
  title: 'Sản phẩm đã tạo', content: '<script>unsafe</script>', status: 'SENT', mandatory: false,
  createdAt: '2026-10-30T06:00:00.000Z', sentAt: '2026-10-30T06:00:01.000Z', readAt: null, retryCount: 0, relatedUrl: `#/seller/products/${id}` };
test('only allows links to UUID Seller product or auction detail routes', () => {
  assert.equal(types.safeNotificationLink(item.relatedUrl), item.relatedUrl);
  for (const value of ['javascript:alert(1)', 'https://evil.test', '#/admin/users', '#/seller/products/12', null]) assert.equal(types.safeNotificationLink(value), null);
});
test('detail escapes untrusted content and clearly distinguishes inbox delivery from read state', () => {
  const html = renderToStaticMarkup(createElement(Detail, { item, onClose() {} }));
  assert.ok(html.includes('&lt;script&gt;unsafe&lt;/script&gt;'));
  assert.ok(html.includes('Đã lưu trong ứng dụng')); assert.ok(html.includes('Chưa đọc'));
  assert.ok(html.includes(item.relatedUrl));
  const noLink = renderToStaticMarkup(createElement(Detail, { item: { ...item, relatedUrl: 'https://evil.test' }, onClose() {} }));
  assert.ok(!noLink.includes('https://evil.test'));
  const adjusted = renderToStaticMarkup(createElement(Detail, { item: { ...item, notificationType: 'InventoryAdjusted', group: 'INVENTORY',
    inventoryAdjustment: { action: 'OUTBOUND', quantity: 2, reason: '<script>reason</script>\nKiểm kê thiếu hàng' } }, onClose() {} }));
  assert.ok(adjusted.includes('Lý do điều chỉnh')); assert.ok(adjusted.includes('Kiểm kê thiếu hàng'));
  assert.ok(adjusted.includes('&lt;script&gt;reason&lt;/script&gt;')); assert.ok(!adjusted.includes('<script>reason</script>'));
});
test('preferences disable mandatory order settings and unavailable email without inventing active email delivery', () => {
  const settings = { preferences: types.notificationGroups.flatMap(group => ['PUSH', 'EMAIL'].map(channel => ({ group, channel, enabled: true }))),
    emailAvailable: false, pushAvailable: true, canManage: true, retryLimit: 3 };
  const html = renderToStaticMarkup(createElement(Preferences, { settings, busy: false, error: '', onSave() {}, onClose() {} }));
  assert.ok(html.includes('Email chưa được bật')); assert.ok(html.includes('Bắt buộc'));
  assert.equal((html.match(/type="checkbox"/g) ?? []).length, 14);
  assert.equal((html.match(/disabled=""/g) ?? []).length, 8);
});
test('initial page shows loading, real count placeholders and disables mark-all without a loaded unread count', () => {
  const html = renderToStaticMarkup(createElement(Page, { connected: false, onChanged() {} }));
  assert.ok(html.includes('Đang tải thông báo')); assert.ok(html.includes('Đang kết nối lại'));
  assert.ok(!html.includes('Luxury Saigon')); assert.ok(!html.includes('ORD-4491'));
  assert.match(html, /disabled=""[^>]*>Đánh dấu tất cả đã đọc/);
});
test('notification service uses only Seller APIs, encodes IDs and persists preference payload', async () => {
  const calls = [];
  const originals = { get: api.get, patch: api.patch, put: api.put };
  for (const method of ['get', 'patch', 'put']) api[method] = async (...args) => { calls.push([method, ...args]); return { data: { data: { ok: true } } }; };
  try {
    await service.list({ page: 1, q: 'túi', group: 'PRODUCT', read: 'UNREAD' });
    await service.detail(id); await service.read(id); await service.read();
    await service.saveSettings([{ group: 'ORDER', channel: 'PUSH', enabled: true }]);
    assert.equal(calls[0][1], '/seller/notifications');
    assert.deepEqual(calls[0][2].params, { page: 1, q: 'túi', group: 'PRODUCT', read: 'UNREAD' });
    assert.equal(calls[2][1], `/seller/notifications/${id}/read`);
    assert.equal(calls[3][1], '/seller/notifications/read-all');
    assert.deepEqual(calls[4][2], { preferences: [{ group: 'ORDER', channel: 'PUSH', enabled: true }] });
  } finally { Object.assign(api, originals); }
});
