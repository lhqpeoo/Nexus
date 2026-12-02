import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { createServer } from 'vite';

let server;
let Page;
let Results;
let buildParams;

before(async () => {
  server = await createServer({
    configFile: false,
    envDir: false,
    optimizeDeps: { noDiscovery: true, include: [] },
    server: { middlewareMode: true, hmr: false, ws: false },
    esbuild: { jsx: 'automatic' },
    plugins: [{
      name: 'support-shipping-test-state',
      enforce: 'pre',
      resolveId(source) {
        if (source === '../../context/AuthContext') return '\0support-shipping-auth';
        if (source === '../../services/admin.service') return '\0support-shipping-admin';
        if (source === 'sonner') return '\0support-shipping-sonner';
      },
      load(id) {
        if (id === '\0support-shipping-auth') {
          return 'export const useAuth = () => ({ session: globalThis.testShippingSession });';
        }
        if (id === '\0support-shipping-admin') {
          return 'export const adminService = new Proxy({}, { get: () => async () => ({ items: [], totalItems: 0 }) });';
        }
        if (id === '\0support-shipping-sonner') {
          return 'export const toast = { error() {}, success() {} };';
        }
      },
    }],
  });
  ({ SupportShippingPage: Page, SupportShippingResults: Results, buildSupportShippingListParams: buildParams } =
    await server.ssrLoadModule('/src/pages/support/SupportShippingPage.tsx'));
});

after(async () => {
  await server?.close();
  delete globalThis.testShippingSession;
});

function render(component, props) {
  return renderToStaticMarkup(createElement(component, props));
}

const shipment = {
  id: 'shipment-1',
  trackingNumber: 'ABC123',
  orderCode: 'ORD-1',
  senderName: 'Seller',
  recipientName: 'Buyer',
  carrierCode: 'GHN',
  rawStatus: 'IN_TRANSIT',
  status: 'Đang vận chuyển',
  updatedAt: '2026-01-02T03:04:05.000Z',
};

test('Support shipping list renders returned shipments and the No Data empty state', () => {
  const rows = render(Results, {
    shipments: [shipment], loading: false, loadError: '', totalItems: 1,
    page: 1, totalPages: 1, onPageChange() {}, onRetry() {}, onSelect() {},
  });
  assert.match(rows, /ABC123/);
  assert.match(rows, /ORD-1/);
  assert.match(rows, /Seller/);
  assert.match(rows, /Buyer/);

  const empty = render(Results, {
    shipments: [], loading: false, loadError: '', totalItems: 0,
    page: 1, totalPages: 1, onPageChange() {}, onRetry() {}, onSelect() {},
  });
  assert.match(empty, /No Data/);
});

test('shipping filters are normalized into the API list query', () => {
  assert.deepEqual(buildParams({
    search: '  ABC123  ', statusFilter: 'IN_TRANSIT', carrierFilter: 'GHN', page: 2, pageSize: 20,
  }), { search: 'ABC123', status: 'IN_TRANSIT', carrier: 'GHN', page: 2, pageSize: 20 });
  assert.deepEqual(buildParams({
    search: ' ', statusFilter: 'ALL', carrierFilter: 'ALL', page: 1, pageSize: 20,
  }), { search: undefined, status: undefined, carrier: undefined, page: 1, pageSize: 20 });
});

test('Support hides shipping actions without permissions and shows them when granted', () => {
  globalThis.testShippingSession = { user: { permissions: [] } };
  const denied = render(Page);
  assert.match(denied, /SHIPPING\.VIEW_SHIPMENT/);
  assert.doesNotMatch(denied, /Tra cứu phí ship|Tạo vận đơn/);

  globalThis.testShippingSession = {
    user: { permissions: ['SHIPPING.VIEW_SHIPMENT', 'SHIPPING.QUOTE', 'SHIPPING.CREATE_SHIPMENT'] },
  };
  const allowed = render(Page);
  assert.match(allowed, /Tra cứu phí ship/);
  assert.match(allowed, /Tạo vận đơn/);
});
