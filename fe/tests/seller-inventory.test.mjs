import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { createServer } from 'vite';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
let server, types, service, api, Cards, Dialog, Movements, Page, Metric, Panel;
before(async () => {
  server = await createServer({ configFile: false, envDir: false, optimizeDeps: { noDiscovery: true, include: [] }, server: { middlewareMode: true, hmr: false, ws: false }, esbuild: { jsx: 'automatic' } });
  types = await server.ssrLoadModule('/src/features/fulfillment-notify/types/seller-inventory-types.ts');
  ({ sellerInventoryService: service } = await server.ssrLoadModule('/src/features/fulfillment-notify/services/seller-inventory-service.ts'));
  ({ apiClient: api } = await server.ssrLoadModule('/src/api/api-client.ts'));
  ({ InventoryQuantityCards: Cards } = await server.ssrLoadModule('/src/features/fulfillment-notify/components/InventoryQuantityCards.tsx'));
  ({ InventoryAdjustmentDialog: Dialog } = await server.ssrLoadModule('/src/features/fulfillment-notify/components/InventoryAdjustmentDialog.tsx'));
  ({ InventoryMovementList: Movements } = await server.ssrLoadModule('/src/features/fulfillment-notify/components/InventoryMovementList.tsx'));
  ({ SellerInventoryPage: Page } = await server.ssrLoadModule('/src/features/fulfillment-notify/components/SellerInventoryPage.tsx'));
  ({ InventoryDashboardMetric: Metric } = await server.ssrLoadModule('/src/features/fulfillment-notify/components/InventoryDashboardMetric.tsx'));
  ({ InventoryDashboardPanel: Panel } = await server.ssrLoadModule('/src/features/fulfillment-notify/components/InventoryDashboardPanel.tsx'));
});
after(async () => { await server?.close(); });
const id = '067438ab-7904-4527-923d-11da03e20748';
const item = { inventoryId: id, skuId: id, skuCode: 'WATCH-01', variantName: 'Tiêu chuẩn', skuStatus: 'ACTIVE', productId: id, productName: 'Đồng hồ test', productStatus: 'ACTIVE', imageUrl: null,
  warehouseId: id, warehouseCode: 'WH_TEST', warehouseName: 'Kho test', warehouseStatus: 'ACTIVE', totalQuantity: 10, reservedQuantity: 2, unavailableQuantity: 1, availableQuantity: 7, updatedAt: '2026-10-30T06:00:00.000Z', version: 'a'.repeat(32) };
test('validates whole positive quantities and reasons and protects reserved/unavailable stock before submit', () => {
  assert.equal(types.validateInventoryAdjustment('OUTBOUND', '7', 'Kiểm kê thực tế', item), '');
  for (const qty of ['', '0', '-1', '1.5', 'abc', '2147483648']) assert.ok(types.validateInventoryAdjustment('INBOUND', qty, 'Kiểm kê thực tế', item));
  assert.ok(types.validateInventoryAdjustment('OUTBOUND', '8', 'Kiểm kê thực tế', item));
  assert.ok(types.validateInventoryAdjustment('MARK_UNAVAILABLE', '8', 'Hàng hư hỏng', item));
  assert.ok(types.validateInventoryAdjustment('RESTORE', '2', 'Hàng đã sửa xong', item));
  assert.ok(types.validateInventoryAdjustment('INBOUND', '1', '  ', item));
  assert.ok(types.validateInventoryAdjustment('INBOUND', '2147483647', 'Hàng nhập thêm', item));
});
test('aggregate counts preserve integer precision instead of rounding large values', () => {
  const expected = BigInt('9007199254740993').toLocaleString('vi-VN');
  assert.equal(types.inventoryQuantity('9007199254740993'), expected);
  const html = renderToStaticMarkup(createElement(Cards, { quantities: { totalQuantity: '9007199254740993', availableQuantity: '0', reservedQuantity: '1', unavailableQuantity: '2' } }));
  assert.ok(html.includes(expected)); assert.ok(html.includes('Đang giữ chỗ')); assert.equal(types.inventoryQuantity(undefined), '—');
});
test('dashboard computes availability from true totals without a fabricated low-stock threshold', () => {
  const data = { skuCount: 3, availableSkuCount: 2, emptySkuCount: 1, totalQuantity: '10', availableQuantity: '7', reservedQuantity: '2', unavailableQuantity: '1' };
  assert.equal(types.inventoryAvailablePercent(data), 70);
  assert.equal(types.inventoryAvailablePercent({ ...data, totalQuantity: '0', availableQuantity: '0' }), 0);
  assert.equal(types.inventoryAvailablePercent({ ...data, totalQuantity: '100000000000000000000', availableQuantity: '75000000000000000000' }), 75);
  const metric = renderToStaticMarkup(createElement(Metric, { data, loading: false, error: '' }));
  assert.ok(metric.includes('SKU CÓ THỂ BÁN')); assert.ok(!metric.includes('SKU SẮP HẾT'));
  const panel = renderToStaticMarkup(createElement(Panel, { data, loading: false, error: '', onRetry() {} }));
  assert.ok(panel.includes('70')); assert.ok(panel.includes('Đang giữ chỗ')); assert.ok(!panel.includes('4,291')); assert.ok(!panel.includes('94%'));
});
test('adjustment form uses change amounts, reasons and four actions, without editable reserved stock', () => {
  const html = renderToStaticMarkup(createElement(Dialog, { item, onClose() {}, onSaved() {}, onReload() {} }));
  assert.ok(html.includes('Số lượng thay đổi')); assert.ok(html.includes('Lý do'));
  assert.equal((html.match(/<option /g) ?? []).length, 4);
  assert.ok(html.includes('không phải tổng tồn mới'));
  assert.ok(!html.includes('name="reservedQuantity"'));
});
test('ledger escapes content, exposes no editing and renders No Data when empty', () => {
  const props = { loading: false, error: '', onPage() {}, onRetry() {} };
  assert.ok(renderToStaticMarkup(createElement(Movements, { ...props, data: { items: [], page: 1, totalPages: 1, totalItems: 0 } })).includes('No Data'));
  const html = renderToStaticMarkup(createElement(Movements, { ...props, data: { items: [{ movementId: id, movementType: 'ADJUSTMENT', quantityDelta: 0, note: '<script>bad</script>', createdAt: item.updatedAt }], page: 1, totalPages: 1, totalItems: 1 } }));
  assert.ok(html.includes('&lt;script&gt;bad&lt;/script&gt;')); assert.ok(!html.includes('>Xóa<')); assert.ok(!html.includes('>Sửa<'));
});
test('inventory entry uses the new name, loads real data and supports a separate detail route', () => {
  const list = renderToStaticMarkup(createElement(Page, {}));
  assert.ok(list.includes('Quản lý kho')); assert.ok(list.includes('Đang tải tồn kho')); assert.ok(!list.includes('sellerInventorySeed')); assert.ok(!list.includes('Luxury Saigon'));
  assert.ok(!list.includes('Đơn hàng chờ xuất kho')); assert.ok(!list.includes('Xác nhận xuất hàng')); assert.ok(list.includes('Đã lấy hàng'));
  const detail = renderToStaticMarkup(createElement(Page, { inventoryId: id }));
  assert.ok(detail.includes('Chi tiết tồn kho')); assert.ok(!detail.includes('Danh sách tồn kho'));
});
test('service calls UUID detail directly and sends an idempotent adjustment to the inventory API', async () => {
  const calls = [], originals = { get: api.get, post: api.post };
  for (const method of ['get', 'post']) api[method] = async (...args) => { calls.push([method, ...args]); return { data: { data: item } }; };
  try {
    const signal = new AbortController().signal;
    await service.detail(id, signal); assert.equal(calls.length, 1); assert.equal(calls[0][1], `/seller/inventory/${id}`); assert.equal(calls[0][2].signal, signal);
    await service.movements(id, 2);
    const body = { action: 'INBOUND', quantity: 3, reason: 'Hàng mới nhập', expectedVersion: item.version };
    await service.adjust(id, body, 'stable-key', signal);
    assert.equal(calls[2][1], `/seller/inventory/${id}/adjustments`); assert.deepEqual(calls[2][2], body);
    assert.equal(calls[2][3].headers['Idempotency-Key'], 'stable-key'); assert.equal(calls[2][3].signal, signal);
    assert.ok(!('sellerId' in calls[2][2]));
  } finally { Object.assign(api, originals); }
});
