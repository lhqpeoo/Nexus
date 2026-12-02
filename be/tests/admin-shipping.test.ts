import { describe, expect, it, vi } from 'vitest';
import request from 'supertest';
import { hash } from 'bcryptjs';
import { createApp } from '../src/app.js';
import { AdminService } from '../src/modules/admin/admin-service.js';
import type { AdminRepository } from '../src/modules/admin/admin-types.js';
import { AuthService } from '../src/modules/user/services/auth.service.js';
import { AccessTokens } from '../src/shared/tokens.js';
import { GhnClient } from '../src/modules/shipping/ghn-client.js';
import { MemoryStore } from './memory-store.js';

const shipmentId = 'c5a22f6d-59a0-4b76-9bc5-b37d9242d1f6';
const orderId = '8036ee56-4868-4058-8ee8-44c113fa7a61';
const origin = 'http://localhost:8443';
const permissions = [
  'SHIPPING.VIEW_SHIPMENT',
  'SHIPPING.QUOTE',
  'SHIPPING.CREATE_SHIPMENT',
  'SHIPPING.UPDATE_STATUS',
  'SHIPPING.MANUAL_OVERRIDE',
  'EVENT_LOG.VIEW',
];

const detail = {
  id: shipmentId,
  shipmentId,
  trackingNumber: 'ABC123',
  orderId,
  orderCode: 'ORD-1',
  status: 'DELIVERING',
  rawStatus: 'IN_TRANSIT',
  history: [],
};
const eligibleOrder = {
  id: orderId,
  orderId,
  orderCode: 'ORD-1',
  buyerName: 'Buyer',
  buyerPhone: '0900000000',
  sellerName: 'Seller',
  totalAmount: 100000,
  shippingFee: 20000,
  shippingMethod: 'GHN',
  recipientName: 'Buyer',
  recipientPhone: '0900000000',
  recipientAddress: 'Test address',
  itemsCount: 1,
  productName: 'Item',
  skuCode: 'SKU-1',
};

function repositoryFixture() {
  return {
    getShippingStats: vi.fn(async () => ({
      totalShipments: 1,
      activeShipments: 1,
      readyForPickupCount: 0,
      inTransitCount: 1,
      deliveredCount: 0,
      deliveredToday: 0,
      issuesCount: 0,
      issuesAttention: 0,
      successRate: 0,
      activeChange: '',
      successRateChange: '',
      carrierMetrics: [],
    })),
    listShipments: vi.fn(async () => ({ items: [detail], totalItems: 1, page: 1, pageSize: 20, summary: { activeCount: 1, deliveredCount: 0, issuesCount: 0, successRate: 0 } })),
    getShipmentDetail: vi.fn(async () => detail),
    listEligibleOrders: vi.fn(async () => [eligibleOrder]),
    getShippingQuoteContext: vi.fn(async () => null),
    createShipment: vi.fn(async () => detail),
    updateShipmentStatus: vi.fn(async () => detail),
    manualOverrideShipment: vi.fn(async () => detail),
    listEventLogs: vi.fn(async () => ({ items: [], totalRecords: 0, totalFiltered: 0, page: 1, pageSize: 15 })),
    getEventLogDetail: vi.fn(async () => null),
  };
}

async function fixture(role: string, rolePermissions: string[]) {
  const store = new MemoryStore(await hash('shipping-test-password', 4));
  store.roles = [role];
  store.rolePermissions.set(role, ['AUTH.LOGIN', ...rolePermissions]);
  const auth = new AuthService(store, new AccessTokens('admin-shipping-key-'.repeat(4)));
  const login = await auth.login('buyer', 'shipping-test-password', { ip: '127.0.0.1', userAgent: 'test', traceId: 'shipping-test' });
  const repository = repositoryFixture();
  const service = new AdminService(repository as unknown as AdminRepository);
  const app = createApp(auth, { origin, secure: false, admin: service });
  const call = (method: 'get' | 'post' | 'patch', path: string) => request(app)[method](`/api/v1/admin${path}`)
    .set('Authorization', `Bearer ${login.accessToken}`)
    .set('Origin', origin)
    .set('X-Nexus-Request', '1');
  return { call, repository };
}

describe('Support full-surface shipping permissions', () => {
  it('allows SUPPORT with granular rights to view, quote, update and manually override shipments', async () => {
    const { call, repository } = await fixture('SUPPORT', permissions);

    expect((await call('get', '/shipping/stats')).status).toBe(200);
    expect((await call('get', '/shipping/shipments')).status).toBe(200);
    expect((await call('get', `/shipping/shipments/${shipmentId}`)).status).toBe(200);
    expect((await call('post', '/shipping/quote').send({
      toDistrictId: 1442, toWardCode: '20308', weightGrams: 500, declaredValue: 100000,
    })).status).toBe(200);
    expect((await call('patch', `/shipping/shipments/${shipmentId}/status`).send({ status: 'IN_TRANSIT' })).status).toBe(200);
    expect((await call('post', `/shipping/shipments/${shipmentId}/manual-override`).send({
      status: 'FAILED', reason: 'Đã xác minh sự cố giao nhận',
    })).status).toBe(200);
    expect(repository.manualOverrideShipment).toHaveBeenCalledWith(
      '1',
      shipmentId,
      expect.objectContaining({ status: 'FAILED', reason: 'Đã xác minh sự cố giao nhận' }),
      expect.objectContaining({ traceId: expect.any(String) }),
    );
    expect((await call('get', '/event-logs')).status).toBe(200);
    expect(repository.listEligibleOrders).not.toHaveBeenCalled();
    expect(repository.createShipment).not.toHaveBeenCalled();
  });

  it('denies SUPPORT shipment creation endpoints even with SHIPPING.CREATE_SHIPMENT', async () => {
    const { call, repository } = await fixture('SUPPORT', permissions);

    expect((await call('get', '/shipping/eligible-orders')).status).toBe(403);
    expect((await call('post', '/shipping/shipments').send({ orderId, carrierCode: 'GHN' })).status).toBe(403);
    expect(repository.listEligibleOrders).not.toHaveBeenCalled();
    expect(repository.createShipment).not.toHaveBeenCalled();
  });

  it('keeps eligible orders and shipment creation available to ADMIN', async () => {
    const { call, repository } = await fixture('ADMIN', permissions);

    expect((await call('get', '/shipping/eligible-orders')).status).toBe(200);
    expect((await call('post', '/shipping/shipments').send({ orderId, carrierCode: 'GHN' })).status).toBe(201);
    expect(repository.listEligibleOrders).toHaveBeenCalled();
    expect(repository.createShipment).toHaveBeenCalledWith(
      '1',
      { orderId, carrierCode: 'GHN' },
      expect.objectContaining({ traceId: expect.any(String) }),
      undefined,
    );
  });

  it.each([
    ['SHIPPING.VIEW_SHIPMENT', 'get', '/shipping/stats'],
    ['SHIPPING.QUOTE', 'post', '/shipping/quote'],
    ['SHIPPING.CREATE_SHIPMENT', 'get', '/shipping/eligible-orders'],
    ['SHIPPING.CREATE_SHIPMENT', 'post', '/shipping/shipments'],
    ['SHIPPING.UPDATE_STATUS', 'patch', `/shipping/shipments/${shipmentId}/status`],
    ['SHIPPING.MANUAL_OVERRIDE', 'post', `/shipping/shipments/${shipmentId}/manual-override`],
    ['EVENT_LOG.VIEW', 'get', '/event-logs'],
  ] as const)('rejects a SUPPORT account without %s', async (missingPermission, method, path) => {
    const { call } = await fixture('SUPPORT', permissions.filter(permission => permission !== missingPermission));
    expect((await call(method, path)).status).toBe(403);
  });

  it.each(['SELLER', 'BUYER'])('rejects %s even if shipping permissions are attached', async role => {
    const { call } = await fixture(role, permissions);
    expect((await call('get', '/shipping/stats')).status).toBe(403);
    expect((await call('post', '/shipping/quote').send({
      toDistrictId: 1442, toWardCode: '20308', weightGrams: 500,
    })).status).toBe(403);
  });
});

describe('Admin shipping GHN integration', () => {
  const config = {
    GHN_API_URL: 'https://dev-online-gateway.ghn.vn/shiip/public-api',
    GHN_TOKEN: 'test-token',
    GHN_SHOP_ID: '12345',
    GHN_FROM_DISTRICT_ID: 1458,
    GHN_FROM_WARD_CODE: '20308',
  };

  const ghnResponse = (data: unknown) => new Response(JSON.stringify({ code: 200, data }), {
    status: 200,
    headers: { 'Content-Type': 'application/json' },
  });

  it('uses a GHN service and persists its six-character tracking number for created shipments', async () => {
    const repository = repositoryFixture();
    repository.getShippingQuoteContext.mockResolvedValue({
      orderId,
      orderCode: 'ORD-1',
      shippingFee: 20000,
      subtotal: 100000,
      totalAmount: 120000,
      paymentMethod: 'COD',
      recipientName: 'Buyer',
      recipientPhone: '0900000000',
      addressLine: 'Test address',
      toDistrictId: 1442,
      toWardCode: '20308',
      weightGrams: 500,
      items: [{ name: 'Item', code: 'SKU-1', quantity: 1, price: 100000, weightGrams: 500 }],
    });
    const fetcher = vi.fn<typeof fetch>()
      .mockResolvedValueOnce(ghnResponse([{ service_id: 53321, service_type_id: 2, short_name: 'GHN Express' }]))
      .mockResolvedValueOnce(ghnResponse({ order_code: 'ABC123', expected_delivery_time: '2026-12-01T10:00:00Z' }));
    const service = new AdminService(
      repository as unknown as AdminRepository,
      undefined,
      undefined,
      new GhnClient(config, fetcher),
    );

    await service.createShipment('admin-user', { orderId, carrierCode: 'GHN' }, {
      ip: '127.0.0.1', userAgent: 'test', traceId: 'trace',
    });

    expect(fetcher).toHaveBeenCalledTimes(2);
    expect(repository.createShipment).toHaveBeenCalledWith(
      'admin-user',
      { orderId, carrierCode: 'GHN' },
      expect.any(Object),
      { trackingNumber: 'ABC123', serviceType: 'GHN Express', estimatedDeliveryAt: '2026-12-01T10:00:00Z' },
    );
  });

  it('calculates the GHN quote and delivery estimate using live carrier endpoints', async () => {
    const repository = repositoryFixture();
    const fetcher = vi.fn<typeof fetch>()
      .mockResolvedValueOnce(ghnResponse([{ service_id: 53321, service_type_id: 2, short_name: 'GHN Express' }]))
      .mockResolvedValueOnce(ghnResponse({ total: 34500 }))
      .mockResolvedValueOnce(ghnResponse({ leadtime: 1796100000 }));
    const service = new AdminService(
      repository as unknown as AdminRepository,
      undefined,
      undefined,
      new GhnClient(config, fetcher),
    );

    const quote = await service.quoteShipment({
      toDistrictId: 1442,
      toWardCode: '20308',
      weightGrams: 500,
      declaredValue: 100000,
    });

    expect(quote.shippingFee).toBe(34500);
    expect(quote.feeSource).toBe('GHN');
    expect(quote.estimatedDeliveryAt).toBe(new Date(1796100000 * 1000).toISOString());
    expect(fetcher).toHaveBeenCalledTimes(3);
  });
});
