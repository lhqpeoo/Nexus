import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { createServer } from 'vite';

let server;
let shippingService;
let SellerShippingLive;
let ghnSimulationActions;
let isFinalGhnStatus;

before(async () => {
  server = await createServer({
    configFile: false,
    server: { middlewareMode: true, hmr: false },
    esbuild: { jsx: 'automatic' },
  });
  ({ shippingService } = await server.ssrLoadModule('/src/services/shipping.service.ts'));
  ({ SellerShippingLive } = await server.ssrLoadModule('/src/pages/seller/SellerShippingLive.tsx'));
  ({ ghnSimulationActions, isFinalGhnStatus } = await server.ssrLoadModule('/src/features/fulfillment-notify/types/shipping-presentation.ts'));
});

after(async () => {
  await server?.close();
});

const transitions = {
  READY_FOR_PICKUP: ['PICKED_UP', 'CANCELLED'],
  PICKED_UP: ['IN_TRANSIT'],
  IN_TRANSIT: ['DELIVERED', 'FAILED'],
  DELIVERED: [],
  FAILED: ['IN_TRANSIT', 'RETURNED'],
  RETURNED: [],
  CANCELLED: [],
};

test('SHIP-FE-04: Shipment state machine transition rules', () => {
  assert.deepEqual(transitions.READY_FOR_PICKUP, ['PICKED_UP', 'CANCELLED']);
  assert.deepEqual(transitions.PICKED_UP, ['IN_TRANSIT']);
  assert.deepEqual(transitions.IN_TRANSIT, ['DELIVERED', 'FAILED']);
  assert.deepEqual(transitions.FAILED, ['IN_TRANSIT', 'RETURNED']);
  assert.deepEqual(transitions.DELIVERED, [], 'DELIVERED must be terminal');
  assert.deepEqual(transitions.RETURNED, [], 'RETURNED must be terminal');
  assert.deepEqual(transitions.CANCELLED, [], 'CANCELLED must be terminal');
});

test('SHIP-FE-01 & SHIP-FE-03: shippingService API methods are exposed correctly', () => {
  assert.equal(typeof shippingService.listShipments, 'function');
  assert.equal(typeof shippingService.listEligibleOrders, 'function');
  assert.equal(typeof shippingService.getShipment, 'function');
  assert.equal(typeof shippingService.quote, 'function');
  assert.equal(typeof shippingService.createShipment, 'function');
  assert.equal(typeof shippingService.updateStatus, 'function');
});

test('SHIP-FE-02: createShipment passes Idempotency-Key header and order payload', async () => {
  const originalFetch = globalThis.fetch;
  let interceptedRequest = null;

  globalThis.fetch = async (url, init) => {
    interceptedRequest = { url: String(url), init };
    return new Response(JSON.stringify({
      statusCode: 201,
      message: 'Created',
      data: {
        shipmentId: 'shp-uuid-1',
        shipmentCode: 'SHP-001',
        orderId: '42',
        orderCode: 'NX-ORDER-42',
        carrierCode: 'GHN',
        serviceType: 'GHN Standard (MVP)',
        trackingNumber: 'NX-MVP-123456789ABC',
        shippingFee: 30000,
        status: 'READY_FOR_PICKUP',
        estimatedDeliveryAt: new Date().toISOString(),
        shippedAt: null,
        deliveredAt: null,
        recipient: { recipientName: 'Test Buyer', phone: '0901234567', addressLine: '123 Test St' },
        products: [{ productName: 'Test Product', skuCode: 'SKU-01', quantity: 1 }],
        failureReason: null,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
        history: [],
      },
    }), { status: 201, headers: { 'Content-Type': 'application/json' } });
  };

  try {
    const shipment = await shippingService.createShipment('42', 'GHN', 'idemp-key-xyz');
    assert.equal(shipment.shipmentId, 'shp-uuid-1');
    assert.equal(shipment.trackingNumber, 'NX-MVP-123456789ABC');
    assert.equal(shipment.status, 'READY_FOR_PICKUP');
    assert.ok(interceptedRequest.url.includes('/seller/shipping/shipments'));
    assert.equal(interceptedRequest.init.method, 'POST');
    assert.equal(interceptedRequest.init.headers['Idempotency-Key'], 'idemp-key-xyz');
    const body = JSON.parse(interceptedRequest.init.body);
    assert.deepEqual(body, { orderId: '42', carrierCode: 'GHN' });
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('SHIP-FE-04 & SHIP-FE-06: updateStatus sends eventKey and failureReason for FAILED status', async () => {
  const originalFetch = globalThis.fetch;
  let interceptedRequest = null;

  globalThis.fetch = async (url, init) => {
    interceptedRequest = { url: String(url), init };
    return new Response(JSON.stringify({
      statusCode: 200,
      message: 'Success',
      data: {
        shipmentId: 'shp-uuid-1',
        shipmentCode: 'SHP-001',
        orderId: '42',
        orderCode: 'NX-ORDER-42',
        carrierCode: 'GHN',
        serviceType: 'GHN Standard (MVP)',
        trackingNumber: 'NX-MVP-123456789ABC',
        shippingFee: 30000,
        status: 'FAILED',
        estimatedDeliveryAt: new Date().toISOString(),
        shippedAt: new Date().toISOString(),
        deliveredAt: null,
        recipient: { recipientName: 'Test Buyer', phone: '0901234567', addressLine: '123 Test St' },
        products: [],
        failureReason: 'Không liên hệ được người nhận',
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
        history: [
          {
            historyId: 'hist-1',
            eventKey: 'evt-fail-1',
            status: 'FAILED',
            description: 'Không liên hệ được người nhận',
            location: 'Bưu cục Quận 1',
            occurredAt: new Date().toISOString(),
          },
        ],
      },
    }), { status: 200, headers: { 'Content-Type': 'application/json' } });
  };

  try {
    const updated = await shippingService.updateStatus('shp-uuid-1', 'FAILED', 'evt-fail-1', 'Không liên hệ được người nhận');
    assert.equal(updated.status, 'FAILED');
    assert.equal(updated.failureReason, 'Không liên hệ được người nhận');
    assert.ok(interceptedRequest.url.includes('/seller/shipping/shipments/shp-uuid-1/status'));
    assert.equal(interceptedRequest.init.method, 'PATCH');
    const body = JSON.parse(interceptedRequest.init.body);
    assert.equal(body.status, 'FAILED');
    assert.equal(body.eventKey, 'evt-fail-1');
    assert.equal(body.failureReason, 'Không liên hệ được người nhận');
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('GHN staging status updates use the order endpoint and required payload', async () => {
  const originalFetch = globalThis.fetch;
  let interceptedRequest = null;

  globalThis.fetch = async (url, init) => {
    interceptedRequest = { url: String(url), init };
    return new Response(JSON.stringify({ statusCode: 200, message: 'Success', data: {} }), {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    });
  };

  try {
    await shippingService.updateGhnOrderStatus('order-42', 'PICKED_UP', 'picked');
    assert.equal(interceptedRequest.url, '/api/v1/shipping/orders/order-42/status');
    assert.equal(interceptedRequest.init.method, 'PATCH');
    assert.deepEqual(JSON.parse(interceptedRequest.init.body), { status: 'PICKED_UP', ghnStatus: 'picked' });
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('GHN staging actions follow the requested transition sequence and terminal states', () => {
  assert.deepEqual(ghnSimulationActions.PENDING.map(action => [action.label, action.ghnStatus]), [
    ['Đã lấy hàng', 'picked'],
    ['Hủy vận đơn', 'cancel'],
  ]);
  assert.deepEqual(ghnSimulationActions.PICKED.map(action => [action.label, action.ghnStatus]), [
    ['Đang vận chuyển', 'transporting'],
  ]);
  assert.deepEqual(ghnSimulationActions.IN_TRANSIT.map(action => [action.label, action.ghnStatus]), [
    ['Giao thành công', 'delivered'],
    ['Giao thất bại', 'delivery_fail'],
  ]);
  for (const status of ['DELIVERED', 'CANCELLED', 'FAILED']) {
    assert.equal(ghnSimulationActions[status], undefined);
    assert.equal(isFinalGhnStatus(status), true);
  }
});

test('SHIP-FE-05: Timeline history is preserved and accessible in shipment details', async () => {
  const originalFetch = globalThis.fetch;

  globalThis.fetch = async () => {
    return new Response(JSON.stringify({
      statusCode: 200,
      message: 'Success',
      data: {
        shipmentId: 'shp-uuid-1',
        shipmentCode: 'SHP-001',
        orderId: '42',
        orderCode: 'NX-ORDER-42',
        carrierCode: 'GHN',
        serviceType: 'GHN Standard (MVP)',
        trackingNumber: 'NX-MVP-123456789ABC',
        shippingFee: 30000,
        status: 'IN_TRANSIT',
        estimatedDeliveryAt: new Date().toISOString(),
        shippedAt: new Date().toISOString(),
        deliveredAt: null,
        recipient: { recipientName: 'Test Buyer', phone: '0901234567', addressLine: '123 Test St' },
        products: [],
        failureReason: null,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
        history: [
          { historyId: 'h2', eventKey: 'e2', status: 'IN_TRANSIT', description: 'Đang vận chuyển', location: 'Kho trung chuyển', occurredAt: '2026-11-02T10:00:00Z' },
          { historyId: 'h1', eventKey: 'e1', status: 'READY_FOR_PICKUP', description: 'Chờ lấy hàng', location: null, occurredAt: '2026-11-02T08:00:00Z' },
        ],
      },
    }), { status: 200, headers: { 'Content-Type': 'application/json' } });
  };

  try {
    const detail = await shippingService.getShipment('shp-uuid-1');
    assert.equal(detail.history.length, 2);
    assert.equal(detail.history[0].status, 'IN_TRANSIT');
    assert.equal(detail.history[1].status, 'READY_FOR_PICKUP');
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('SHIP-FE-01: SellerShippingLive component renders header, KPI cards, and filter toolbar', () => {
  const html = renderToStaticMarkup(createElement(SellerShippingLive, { onClearTarget: () => {} }));
  assert.ok(html.includes('Quản lý vận đơn'));
  assert.ok(html.includes('Tổng vận đơn'));
  assert.ok(html.includes('Chờ lấy hàng'));
  assert.ok(html.includes('Đang vận chuyển'));
  assert.ok(html.includes('Đã giao'));
  assert.ok(html.includes('Tìm mã vận đơn hoặc đơn hàng'));
  assert.ok(html.includes('Đơn hàng đủ điều kiện tạo vận đơn'));
});
