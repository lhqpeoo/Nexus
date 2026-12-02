import assert from 'node:assert/strict';
import { before, after, test } from 'node:test';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { createServer } from 'vite';

let server, Page, AdminPage;
before(async () => {
  server = await createServer({ configFile: false, envDir: false, optimizeDeps: { noDiscovery: true, include: [] },
    server: { middlewareMode: true, hmr: false, ws: false }, esbuild: { jsx: 'automatic' }, plugins: [{
      name: 'support-orders-state', enforce: 'pre',
      resolveId(source) { if (/\/hooks\/use-admin-orders$/.test(source)) return '\0support-order-state'; },
      load(id) { if (id === '\0support-order-state') return 'export const useAdminOrders = portal => { globalThis.testOrderPortal = portal; return globalThis.testOrderState; }'; },
    }] });
  ({ SupportOrdersPage: Page } = await server.ssrLoadModule('/src/pages/support/SupportOrdersPage.tsx'));
  ({ AdminOrdersPage: AdminPage } = await server.ssrLoadModule('/src/pages/admin/AdminOrdersPage.tsx'));
});
after(async () => { await server?.close(); delete globalThis.testOrderState; delete globalThis.testOrderPortal; });

function render(patch = {}, Component = Page) {
  globalThis.testOrderState = { query: { search: '', status: 'ALL', from: '', to: '', page: 1, pageSize: 20 },
    page: { items: [], totalItems: 0, page: 1, pageSize: 20, summary: { totalOrders: 0, pendingCount: 0, shippingCount: 0, completedCount: 0, gmvTotal: '0' } },
    loading: false, error: '', search: '', refresh() {}, setSearch() {}, filter() {}, open() {}, back() {}, setPage() {}, ...patch };
  return renderToStaticMarkup(createElement(Component));
}

test('Support replaces mock actions with a searchable, paginated real order workspace', () => {
  const html = render();
  assert.equal(globalThis.testOrderPortal, 'support');
  for (const text of ['Hỗ trợ đơn hàng', 'Tìm đơn hàng', 'Từ ngày', 'Đến ngày', 'Không tìm thấy đơn hàng', 'Số đơn/trang', '30 giây']) assert.ok(html.includes(text), text);
  for (const text of ['Xác nhận xử lý', 'Xuất dữ liệu', 'Đang cập nhật trực tiếp']) assert.ok(!html.includes(text), text);
});

test('Support distinguishes API failure, loading and an empty result', () => {
  assert.match(render({ loading: true, page: undefined }), /Đang tải danh sách đơn/);
  const error = render({ error: 'Bạn chưa được cấp quyền xem đơn hàng.', page: undefined });
  assert.match(error, /role="alert"/); assert.match(error, /Thử lại/);
  assert.doesNotMatch(error, /Không tìm thấy đơn hàng/);
});

test('Admin keeps compact filters and numbered pagination in the shared order workspace', () => {
  const html = render({}, AdminPage);
  assert.equal(globalThis.testOrderPortal, 'admin');
  assert.match(html, /Tất cả trạng thái/);
  assert.match(html, /aria-label="Phân trang"/);
  assert.doesNotMatch(html, /Từ ngày|Đến ngày|Số đơn\/trang|Làm mới|Đang cập nhật trực tiếp/);
});

test('detail loading and failure never show a stale order from the list', () => {
  const selectedId = '0d3ee8da-72cd-483d-b779-7848d7863d9a';
  assert.match(render({ selectedId, loading: true }), /Đang tải chi tiết đơn/);
  const html = render({ selectedId, error: 'Không tìm thấy đơn hàng.' });
  assert.match(html, /Về danh sách/); assert.doesNotMatch(html, /Số đơn\/trang/);
});
