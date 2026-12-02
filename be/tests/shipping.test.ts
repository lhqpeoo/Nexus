import { beforeEach } from 'vitest';
import { hash } from 'bcryptjs';
import request from 'supertest';
import { MemoryStore } from './memory-store.js';
import { AuthService } from '../src/modules/user/services/auth.service.js';
import { AccessTokens } from '../src/shared/tokens.js';
import { createApp, logger } from '../src/app.js';
import { describe, expect, it, vi } from 'vitest';
import { ShippingService } from '../src/modules/shipping/shipping-service.js';
import type { ShippingRepository } from '../src/modules/shipping/shipping-repository.js';
import type { EligibleOrderRecord } from '../src/modules/shipping/shipping-types.js';
import { ghnStatusToShipmentStatus } from '../src/modules/shipping/shipping-types.js';
import type { ShipmentStatus, UpdateShipmentStatusInput } from '../src/modules/shipping/shipping-dto.js';
import { ShippingRepository as ShippingRepositoryImpl } from '../src/modules/shipping/shipping-repository.js';
import type { AdminService } from '../src/modules/admin/admin-service.js';
import { ShipmentOrderService } from '../src/modules/checkout/shipment-order-service.js';

const eligibleOrder: EligibleOrderRecord = {
  orderId: '42',
  orderCode: 'NX-ORDER-42',
  status: 'PAID',
  shippingMethod: 'GHN',
  shippingFee: 30000,
  subtotal: 250000,
  itemsCount: 2,
  recipient: { recipientName: 'Buyer', phone: '0900000000', addressLine: 'District 1, HCMC' },
};

const origin = 'http://localhost:8443';
const meta = { ip: '127.0.0.1', userAgent: 'shipping-test', traceId: 'shipping-test' };

beforeEach(() => {
  logger.level = 'silent';
});

async function createApiFixture(role: 'SELLER' | 'BUYER' | 'ADMIN') {
  const store = new MemoryStore(await hash('shipping-test-password', 4));
  store.roles = [role];
  const auth = new AuthService(store, new AccessTokens('shipping-test-secret-'.repeat(3)));
  const session = await auth.login('buyer', 'shipping-test-password', meta);
  const service = { listShipments: vi.fn(async () => []) } as unknown as ShippingService;
  const app = createApp(auth, { origin, secure: false, shipping: service });
  return { app, service, session, store };
}

function makeService(overrides: Partial<ShippingRepository> = {}) {
  const repository = {
    findEligibleOrder: vi.fn(async () => eligibleOrder),
    findOrderForSeller: vi.fn(async () => eligibleOrder),
    orderBelongsToSeller: vi.fn(async () => true),
    createShipment: vi.fn(async (input: unknown) => input),
    getShipment: vi.fn(async () => ({ ...eligibleOrder, shipmentId: '11', status: 'READY_FOR_PICKUP' as const, history: [] })),
    getShipmentByIdempotencyKey: vi.fn(async () => null),
    updateStatus: vi.fn(async (_sellerId: string, _shipmentId: string, _expected: string, input: unknown) => input),
    ...overrides,
  } as unknown as ShippingRepository;
  return { repository, service: new ShippingService(repository) };
}

describe('Seller shipping service', () => {
  it('requires live shipping status permission before any pickup or stock change', async () => {
    const fixture=await createApiFixture('SELLER');
    fixture.service.updateStatus=vi.fn(async()=>({status:'PICKED_UP'})) as unknown as ShippingService['updateStatus'];
    const update=()=>request(fixture.app).patch('/api/v1/seller/shipping/shipments/11/status')
      .set('Authorization',`Bearer ${fixture.session.accessToken}`).set('Origin',origin).set('X-Nexus-Request','1')
      .send({status:'PICKED_UP',eventKey:'pickup-test-key'});
    expect((await update()).status).toBe(403);
    expect(fixture.service.updateStatus).not.toHaveBeenCalled();
    fixture.store.permissions.push('SHIPPING.UPDATE_STATUS');
    expect((await update()).status).toBe(200);
  });
  it('normalizes legacy PENDING shipment rows before returning them to the Seller UI', async () => {
    const pool = {
      query: vi.fn(async (query: string) => query.includes('shipment_status_history')
        ? { rows: [] }
        : { rows: [{
            shipment_id: '11', uuid: '10000000-0000-4000-8000-000000000011', shipment_code: 'SHP-OLD', order_id: '42', order_code: 'NX-ORDER-42',
            carrier_code: 'GHN', service_type: 'GHN Express', tracking_number: 'GHN-OLD-11',
            shipping_fee: '0', status: 'PENDING', estimated_delivery_at: null, shipped_at: null,
            delivered_at: null, recipient_snapshot: '{}', products_json: [{ productName: 'Túi da', skuCode: 'BAG-01', quantity: 1 }], failure_reason: null,
            created_at: '2026-10-20T00:00:00.000Z', updated_at: '2026-10-20T00:00:00.000Z',
          }] }),
    };
    const repository = new ShippingRepositoryImpl(pool as never);

    await expect(repository.listShipments('7', {})).resolves.toEqual([
      expect.objectContaining({
        shipmentId: '10000000-0000-4000-8000-000000000011',
        status: 'READY_FOR_PICKUP',
        shippingFee: 0,
        products: [{ productName: 'Túi da', skuCode: 'BAG-01', quantity: 1 }],
      }),
    ]);
  });

  it('only queries eligible orders with a successful payment', async () => {
    const pool = { query: vi.fn(async () => ({ rows: [] })) };
    const repository = new ShippingRepositoryImpl(pool as never);

    await expect(repository.listEligibleOrders('7')).resolves.toEqual([]);
    expect(pool.query.mock.calls[0]?.[0]).toContain("p.status = 'SUCCEEDED'");
  });

  it('uses the history creation time when legacy occurred_at is null', async () => {
    const pool = {
      query: vi.fn(async (query: string) => query.includes('shipment_status_history')
        ? { rows: [{
            history_uuid: '20000000-0000-4000-8000-000000000019', event_key: 'legacy-19', internal_status: 'PREPARING',
            description: null, location: null, occurred_at: null, created_at: '2026-10-20T09:30:00.000Z',
          }] }
        : { rows: [{
            shipment_id: '11', uuid: '10000000-0000-4000-8000-000000000011', shipment_code: 'SHP-OLD', order_id: '42', order_code: 'NX-ORDER-42',
            carrier_code: 'GHN', service_type: 'GHN Express', tracking_number: 'GHN-OLD-11',
            shipping_fee: '0', status: 'PREPARING', estimated_delivery_at: '2026-10-23T00:00:00.000Z',
            shipped_at: null, delivered_at: null, recipient_snapshot: '{}', failure_reason: null,
            created_at: '2026-10-20T00:00:00.000Z', updated_at: '2026-10-20T00:00:00.000Z',
          }] }),
    };
    const repository = new ShippingRepositoryImpl(pool as never);

    const [shipment] = await repository.listShipments('7', {});
    expect(shipment?.status).toBe('READY_FOR_PICKUP');
    expect(shipment?.history[0]).toMatchObject({
      historyId: '20000000-0000-4000-8000-000000000019',
      status: 'READY_FOR_PICKUP',
      occurredAt: '2026-10-20T09:30:00.000Z',
      description: 'Cập nhật trạng thái vận đơn.',
    });
  });

  it('normalizes legacy SHIPPING records to IN_TRANSIT so the Seller gets valid delivery actions', async () => {
    const pool = {
      query: vi.fn(async (query: string) => query.includes('shipment_status_history')
        ? { rows: [{
            history_uuid: '20000000-0000-4000-8000-000000000022', event_key: 'legacy-22',
            internal_status: 'SHIPPING', description: 'Đang giao', location: null,
            occurred_at: '2026-10-20T09:30:00.000Z', created_at: '2026-10-20T09:30:00.000Z',
          }] }
        : { rows: [{
            shipment_id: '22', uuid: '10000000-0000-4000-8000-000000000022', shipment_code: 'SHP-OLD-22',
            order_id: '42', order_code: 'NX-ORDER-42', carrier_code: 'GHN', service_type: 'GHN Express',
            tracking_number: 'GHN-OLD-22', shipping_fee: '0', status: 'SHIPPING',
            estimated_delivery_at: '2026-10-23T00:00:00.000Z', shipped_at: '2026-10-20T00:00:00.000Z',
            delivered_at: null, recipient_snapshot: '{}', products_json: [], failure_reason: null,
            created_at: '2026-10-20T00:00:00.000Z', updated_at: '2026-10-20T09:30:00.000Z',
          }] }),
    };
    const repository = new ShippingRepositoryImpl(pool as never);

    const [shipment] = await repository.listShipments('7', {});
    expect(shipment?.status).toBe('IN_TRANSIT');
    expect(shipment?.history[0]?.status).toBe('IN_TRANSIT');
  });

  it('marks a COD payment as succeeded in the same delivery transaction', async () => {
    const sqlStatements: string[] = [];
    const shipmentRow = {
      shipment_id: '11',
      uuid: '10000000-0000-4000-8000-000000000011',
      shipment_code: 'SHP-11',
      order_id: '42',
      order_uuid: '20000000-0000-4000-8000-000000000042',
      order_code: 'NX-ORDER-42',
      carrier_code: 'GHN',
      service_type: 'GHN Standard',
      tracking_number: 'GHN-11',
      shipping_fee: '30000',
      status: 'DELIVERED',
      estimated_delivery_at: '2026-11-23T00:00:00.000Z',
      shipped_at: '2026-11-20T00:00:00.000Z',
      delivered_at: '2026-11-21T00:00:00.000Z',
      recipient_snapshot: {},
      products_json: [],
      failure_reason: null,
      created_at: '2026-11-19T00:00:00.000Z',
      updated_at: '2026-11-21T00:00:00.000Z',
    };
    const client = {
      query: vi.fn(async (query: string) => {
        sqlStatements.push(query.replace(/\s+/g, ' ').trim());
        if (query.includes('SELECT s.shipment_id::text, s.uuid::text')) {
          return { rows: [{
            shipment_id: '11',
            uuid: shipmentRow.uuid,
            order_id: '42',
            seller_id: '7',
            buyer_id: '8',
            order_code: 'NX-ORDER-42',
            status: 'IN_TRANSIT',
            order_status_before_shipping: 'PAID',
            tracking_number: 'GHN-11',
          }] };
        }
        if (query.includes('SELECT o.status,')) return { rows: [{ status: 'SHIPPING', dispatched: true }] };
        return { rows: [] };
      }),
      release: vi.fn(),
    };
    const pool = {
      connect: vi.fn(async () => client),
      query: vi.fn(async (query: string) => {
        sqlStatements.push(query.replace(/\s+/g, ' ').trim());
        if (query.includes('FROM public.shipments s JOIN public.orders o')) return { rows: [shipmentRow] };
        return { rows: [] };
      }),
    };
    const repository = new ShippingRepositoryImpl(pool as never);

    await repository.updateStatus('7', shipmentRow.uuid, 'IN_TRANSIT', {
      status: 'DELIVERED',
      eventKey: 'evt-cod-delivered',
      ghnStatus: 'delivered',
    });

    expect(sqlStatements).toContainEqual(expect.stringContaining(
      "UPDATE public.payments SET status = 'SUCCEEDED'",
    ));
    expect(sqlStatements).toContainEqual(expect.stringContaining("payment_method = 'COD'"));
    expect(sqlStatements).toContainEqual(expect.stringContaining('UPDATE orders SET status=$2'));
    expect(sqlStatements).toContainEqual(expect.stringContaining("SET paid_at = COALESCE(paid_at, NOW())"));
  });

  it('creates a GHN label and persists its tracking number and delivery estimate', async () => {
    const order = {
      ...eligibleOrder,
      paymentMethod: 'COD',
      totalAmount: 280000,
      totalWeightGrams: 1000,
      items: [{ name: 'Camera', code: 'CAM-1', quantity: 2, price: 125000, weightGrams: 500 }],
      recipient: {
        ...eligibleOrder.recipient,
        ghnDistrictId: 1442,
        ghnWardCode: '20308',
      },
    };
    const { repository } = makeService();
    const ghnClient = {
      isConfigured: vi.fn(() => true),
      getAvailableServices: vi.fn(async () => [{ serviceId: 53321, serviceTypeId: 2, shortName: 'GHN Express' }]),
      createShippingOrder: vi.fn(async () => ({
        order_code: 'GHN-ORDER-42',
        expected_delivery_time: '2026-11-20T10:00:00Z',
      })),
    };
    const liveService = new ShippingService(repository, ghnClient as never, 1454, '21211');

    vi.mocked(repository.findOrderForSeller).mockResolvedValue(order);
    await liveService.createShipment('7', 'request-key', { orderId: '42', carrierCode: 'GHN' });

    expect(repository.createShipment).toHaveBeenCalledWith(expect.objectContaining({
      sellerId: '7',
      idempotencyKey: 'request-key',
      order: expect.objectContaining({ shippingFee: 30000 }),
      trackingNumber: 'GHN-ORDER-42',
      serviceType: 'GHN Express',
      estimatedDeliveryAt: '2026-11-20T10:00:00Z',
      carrierOrderCreated: true,
    }));
    expect(ghnClient.createShippingOrder).toHaveBeenCalledWith(expect.objectContaining({
      from_name: 'NEXUS Store',
      from_phone: '0353672233',
      from_address: '123 Đường Số 1, Phường Linh Trung, TP. Thủ Đức',
      from_district_id: 1454,
      from_ward_code: '21211',
      to_name: 'Buyer',
      to_phone: '0900000000',
      to_district_id: 1442,
      to_ward_code: '20308',
      service_id: 53321,
      cod_amount: 280000,
      insurance_value: 250000,
      required_note: 'KHONGCHOXEMHANG',
      weight: 1000,
      length: 20,
      width: 15,
      height: 10,
      payment_type_id: 2,
      items: [{
        name: 'Camera',
        code: 'CAM-1',
        quantity: 2,
        price: 125000,
        weight: 500,
        length: 20,
        width: 15,
        height: 10,
      }],
    }));
  });

  it('rejects a GHN recipient with an invalid phone number', async () => {
    const { repository } = makeService();
    const order = {
      ...eligibleOrder,
      recipient: {
        ...eligibleOrder.recipient,
        phone: '098765432',
        ghnDistrictId: 3135,
        ghnWardCode: '440908',
      },
    };
    vi.mocked(repository.findOrderForSeller).mockResolvedValue(order);
    const ghnClient = {
      isConfigured: vi.fn(() => true),
      getAvailableServices: vi.fn(),
      createShippingOrder: vi.fn(),
    };
    const service = new ShippingService(repository, ghnClient as never, 1454, '21211');

    await expect(service.createShipment('7', 'invalid-phone-key', {
      orderId: '42',
      carrierCode: 'GHN',
    })).rejects.toMatchObject({
      status: 400,
      code: 'GHN_RECIPIENT_PHONE_INVALID',
    });
    expect(ghnClient.getAvailableServices).not.toHaveBeenCalled();
  });

  it('reports an incomplete GHN recipient address separately from sender configuration', async () => {
    const { repository } = makeService();
    vi.mocked(repository.findOrderForSeller).mockResolvedValue({
      ...eligibleOrder,
      recipient: {
        ...eligibleOrder.recipient,
        ghnDistrictId: null,
        ghnWardCode: null,
      },
    });
    const ghnClient = {
      isConfigured: vi.fn(() => true),
      getAvailableServices: vi.fn(),
      createShippingOrder: vi.fn(),
    };
    const service = new ShippingService(repository, ghnClient as never, 1454, '21211');

    await expect(service.createShipment('7', 'missing-ghn-address', {
      orderId: '42',
      carrierCode: 'GHN',
    })).rejects.toMatchObject({
      status: 400,
      code: 'GHN_RECIPIENT_ADDRESS_INCOMPLETE',
    });
    expect(ghnClient.getAvailableServices).not.toHaveBeenCalled();
  });

  it('caps COD and declared value and sets COD to zero for prepaid orders', async () => {
    const { repository } = makeService();
    const baseOrder = {
      ...eligibleOrder,
      totalWeightGrams: 0,
      recipient: {
        ...eligibleOrder.recipient,
        ghnDistrictId: 1442,
        ghnWardCode: '20308',
      },
    };
    vi.mocked(repository.findOrderForSeller)
      .mockResolvedValueOnce({
        ...baseOrder,
        paymentMethod: 'COD',
        subtotal: 5_500_001,
        totalAmount: 50_000_001,
      })
      .mockResolvedValueOnce({
        ...baseOrder,
        paymentMethod: 'VIETQR',
        subtotal: 6_000_000,
        totalAmount: 60_000_000,
      });
    const ghnClient = {
      isConfigured: vi.fn(() => true),
      getAvailableServices: vi.fn(async () => [{ serviceId: 53321, serviceTypeId: 2, shortName: 'GHN Express' }]),
      createShippingOrder: vi.fn(async () => ({ order_code: 'GHN-ORDER-42' })),
    };
    const service = new ShippingService(repository, ghnClient as never, 1454, '21211');

    await service.createShipment('7', 'cod-key', { orderId: '42', carrierCode: 'GHN' });
    await service.createShipment('7', 'paid-key', { orderId: '42', carrierCode: 'GHN' });

    expect(ghnClient.createShippingOrder).toHaveBeenNthCalledWith(1, expect.objectContaining({
      cod_amount: 50_000_000,
      insurance_value: 5_000_000,
      weight: 200,
    }));
    expect(ghnClient.createShippingOrder).toHaveBeenNthCalledWith(2, expect.objectContaining({
      cod_amount: 0,
      insurance_value: 5_000_000,
      weight: 200,
    }));
  });

  it('does not create another carrier order when the shipment idempotency key is replayed', async () => {
    const { repository } = makeService();
    const existing = { shipmentId: '11', trackingNumber: 'GHN-ORDER-42' };
    vi.mocked(repository.findOrderForSeller).mockResolvedValue(eligibleOrder);
    vi.mocked(repository.getShipmentByIdempotencyKey).mockResolvedValue(existing as never);
    const ghnClient = {
      isConfigured: vi.fn(() => true),
      getAvailableServices: vi.fn(),
      createShippingOrder: vi.fn(),
    };
    const service = new ShippingService(repository, ghnClient as never, 1458);

    await expect(service.createShipment('7', 'request-key', { orderId: '42', carrierCode: 'GHN' }))
      .resolves.toBe(existing);
    expect(ghnClient.getAvailableServices).not.toHaveBeenCalled();
    expect(ghnClient.createShippingOrder).not.toHaveBeenCalled();
  });

  it('rejects shipment creation when the carrier differs from checkout', async () => {
    const { service } = makeService();

    await expect(service.createShipment('7', 'request-key', { orderId: '42', carrierCode: 'GHTK' }))
      .rejects.toMatchObject({ code: 'CARRIER_MISMATCH' });
  });

  it('quotes the persisted checkout fee instead of accepting a frontend fee', async () => {
    const { service } = makeService();

    await expect(service.quote('7', '42')).resolves.toEqual([expect.objectContaining({
      shippingFee: 30000,
      feeSource: 'ORDER_CHECKOUT',
    })]);
  });

  it('allows direct Seller status changes without sequential transitions', async () => {
    const { repository, service } = makeService();

    await expect(service.updateStatus('7', '11', { status: 'DELIVERED', eventKey: 'evt-1' }))
      .resolves.toMatchObject({ status: 'DELIVERED' });
    expect(repository.updateStatus).toHaveBeenCalledWith(
      '7',
      '11',
      'READY_FOR_PICKUP',
      expect.objectContaining({ status: 'DELIVERED' }),
    );
  });

  it('updates a valid status and records the GHN status with its note', async () => {
    const shipment = {
      ...eligibleOrder,
      shipmentId: '11',
      status: 'IN_TRANSIT' as const,
      history: [],
    };
    const { repository, service } = makeService({
      getShipment: vi.fn(async () => shipment),
    });

    await service.updateStatus('7', '11', {
      status: 'DELIVERED',
      eventKey: 'evt-delivered',
      ghnStatus: 'delivered',
      note: 'Đã giao cho người nhận',
    });

    expect(repository.updateStatus).toHaveBeenCalledWith(
      '7',
      '11',
      'IN_TRANSIT',
      expect.objectContaining({ status: 'DELIVERED', note: 'Đã giao cho người nhận | GHN status: delivered' }),
    );
  });

  it.each([
    ['DELIVERED', 'IN_TRANSIT'],
    ['CANCELLED', 'READY_FOR_PICKUP'],
  ] as const)('allows Seller status changes from terminal shipment status %s', async (status, nextStatus) => {
    const { repository, service } = makeService({
      getShipment: vi.fn(async () => ({
        ...eligibleOrder,
        shipmentId: '11',
        status,
        history: [],
      })),
    });

    await expect(service.updateStatus('7', '11', {
      status: nextStatus,
      eventKey: 'evt-terminal',
    })).resolves.toMatchObject({ status: nextStatus });
    expect(repository.updateStatus).toHaveBeenCalledWith(
      '7',
      '11',
      status,
      expect.objectContaining({ status: nextStatus }),
    );
  });

  it('returns the saved shipment when a status update is retried with the same event key', async () => {
    const shipment = {
      ...eligibleOrder,
      shipmentId: '11',
      status: 'PICKED_UP' as const,
      history: [{ historyId: '9', eventKey: 'evt-retry', status: 'PICKED_UP' as const, description: 'Picked up', location: null, occurredAt: '2026-11-02T00:00:00.000Z' }],
    };
    const { repository, service } = makeService({ getShipment: vi.fn(async () => shipment) });

    await expect(service.updateStatus('7', '11', { status: 'PICKED_UP', eventKey: 'evt-retry' })).resolves.toBe(shipment);
    expect(repository.updateStatus).not.toHaveBeenCalled();
  });

  it('rejects reusing a status event key for a different target status', async () => {
    const shipment = {
      ...eligibleOrder,
      shipmentId: '11',
      status: 'PICKED_UP' as const,
      history: [{ historyId: '9', eventKey: 'evt-retry', status: 'PICKED_UP' as const, description: 'Picked up', location: null, occurredAt: '2026-11-02T00:00:00.000Z' }],
    };
    const { service } = makeService({ getShipment: vi.fn(async () => shipment) });

    await expect(service.updateStatus('7', '11', { status: 'IN_TRANSIT', eventKey: 'evt-retry' }))
      .rejects.toMatchObject({ code: 'IDEMPOTENCY_KEY_REUSED' });
  });

  it('handles an unsupported legacy status without crashing the transition guard', async () => {
    const { repository, service } = makeService({
      getShipment: vi.fn(async () => ({ ...eligibleOrder, shipmentId: '11', status: 'UNKNOWN_LEGACY' as never })),
    });

    await expect(service.updateStatus('7', '11', { status: 'DELIVERED', eventKey: 'evt-legacy' }))
      .rejects.toMatchObject({ code: 'INVALID_STATE_TRANSITION' });
    expect(repository.updateStatus).not.toHaveBeenCalled();
  });

    it.each([
      ['pending', 'READY_FOR_PICKUP'],
      ['created', 'READY_FOR_PICKUP'],
      ['picked_up', 'IN_TRANSIT'],
      ['in_transit', 'IN_TRANSIT'],
      ['failed_delivery', 'FAILED'],
      ['waiting_return', 'FAILED'],
      ['cancelled', 'CANCELLED'],
    ] as const)('maps GHN status %s to NEXUS %s', (ghnStatus, status) => {
      expect(ghnStatusToShipmentStatus[ghnStatus]).toBe(status);
    });

  it('deducts stock the first time a Seller moves directly to IN_TRANSIT', async () => {
    const repository = {
      lock: vi.fn(async () => ({ status: 'PAID', dispatched: false })),
      readyForPickup: vi.fn(async () => true),
      record: vi.fn(async () => undefined),
    };
    const stock = { commit: vi.fn(async () => undefined) };
    const service = new ShipmentOrderService(repository as never, stock as never);

    await service.apply('42', '7', 'IN_TRANSIT');

    expect(stock.commit).toHaveBeenCalledWith(
      { type: 'ORDER', id: '42' },
      '7',
      'Tự động trừ tồn khi xác nhận vận chuyển đã lấy hàng',
    );
    expect(repository.record).toHaveBeenCalledWith('42', '7', 'PAID', 'SHIPPING', expect.any(String));
  });

  it('continues the NEXUS update and logs a warning when GHN rejects a status switch', async () => {
    const shipment = {
      ...eligibleOrder,
      shipmentId: '11',
      carrierCode: 'GHN' as const,
      trackingNumber: 'GHN-REAL-12345',
      status: 'FAILED' as const,
      history: [],
    };
    const { repository } = makeService({
      getShipment: vi.fn(async () => shipment),
    });
    const ghnClient = {
      switchShippingOrderStatus: vi.fn(async () => { throw new Error('GHN refused return'); }),
    };
    const warning = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const service = new ShippingService(repository, ghnClient as never);

    try {
      await expect(service.updateStatus('7', '11', {
        status: 'RETURNED',
        eventKey: 'return-ghn-refused',
      })).resolves.toMatchObject({ status: 'RETURNED' });
      expect(repository.updateStatus).toHaveBeenCalled();
      expect(warning).toHaveBeenCalledWith('[GHN] switch-status failed; continuing with NEXUS update', {
        action: 'return',
        errorCode: 'GHN_SWITCH_STATUS_FAILED',
      });
    } finally {
      warning.mockRestore();
    }
  });

  it('requires a reason before recording a failed delivery', async () => {
    const { service } = makeService({
      getShipment: vi.fn(async () => ({ ...eligibleOrder, shipmentId: '11', status: 'IN_TRANSIT' as const })),
    });

    await expect(service.updateStatus('7', '11', { status: 'FAILED', eventKey: 'evt-2' }))
      .rejects.toMatchObject({ code: 'FAILURE_REASON_REQUIRED' });
  });

  it('syncs GHN delivery directly while applying the picked and in-transit side-effect stages', async () => {
    let status: ShipmentStatus = 'READY_FOR_PICKUP';
    const shipment = {
      ...eligibleOrder,
      shipmentId: '11',
      carrierCode: 'GHN' as const,
      trackingNumber: 'GHN-REAL-12345',
      history: [],
    };
    const repository = {
      getShipment: vi.fn(async () => ({ ...shipment, status })),
      updateStatus: vi.fn(async (
        _sellerId: string,
        _shipmentId: string,
        expectedStatus: ShipmentStatus,
        input: UpdateShipmentStatusInput,
      ) => {
        expect(status).toBe(expectedStatus);
        status = input.status;
        return { ...shipment, status };
      }),
    } as unknown as ShippingRepository;
    const ghnClient = {
      getShippingOrderDetail: vi.fn(async () => ({ status: 'delivered' })),
      switchShippingOrderStatus: vi.fn(),
    };
    const service = new ShippingService(repository, ghnClient as never);

    await expect(service.syncGhnShipment('7', '11')).resolves.toMatchObject({ status: 'DELIVERED' });

    expect(vi.mocked(repository.updateStatus).mock.calls.map(([, , , input]) => input.status))
      .toEqual(['PICKED_UP', 'IN_TRANSIT', 'DELIVERED']);
    expect(vi.mocked(repository.updateStatus).mock.calls.map(([, , , input]) => input.note))
      .toEqual(Array(3).fill('Đồng bộ từ GHN: delivered'));
    expect(ghnClient.switchShippingOrderStatus).not.toHaveBeenCalled();
  });

  it('applies GHN webhook delivery status through stock and COD transition stages', async () => {
    let status: ShipmentStatus = 'READY_FOR_PICKUP';
    const shipment = {
      ...eligibleOrder,
      shipmentId: '11',
      carrierCode: 'GHN' as const,
      trackingNumber: 'GHN-REAL-12345',
      history: [],
    };
    const repository = {
      findShipmentById: vi.fn(async () => ({ shipmentId: '11', sellerId: '7' })),
      getShipment: vi.fn(async () => ({ ...shipment, status })),
      updateStatus: vi.fn(async (
        _sellerId: string,
        _shipmentId: string,
        expectedStatus: ShipmentStatus,
        input: UpdateShipmentStatusInput,
      ) => {
        expect(status).toBe(expectedStatus);
        status = input.status;
        return { ...shipment, status };
      }),
    } as unknown as ShippingRepository;
    const service = new ShippingService(repository);

    await expect(service.handleGhnWebhook({
      OrderCode: shipment.trackingNumber,
      Status: 'delivered',
      CODAmount: 100000,
      LastUpdate: '2026-12-01T10:00:00Z',
    })).resolves.toMatchObject({ matched: true, shipment: { status: 'DELIVERED' } });

    expect(vi.mocked(repository.updateStatus).mock.calls.map(([, , , input]) => input.status))
      .toEqual(['PICKED_UP', 'IN_TRANSIT', 'DELIVERED']);
    expect(vi.mocked(repository.updateStatus).mock.calls.map(([, , , input]) => input.note))
      .toEqual(Array(3).fill('Đồng bộ từ GHN: delivered'));
  });

  it('automatically checks active GHN shipments once per eight-second throttle window', async () => {
    const shipment = {
      ...eligibleOrder,
      shipmentId: '11',
      carrierCode: 'GHN' as const,
      trackingNumber: 'GHN-REAL-12345',
      status: 'IN_TRANSIT' as const,
      history: [],
    };
    const { repository } = makeService({
      getShipment: vi.fn(async () => shipment),
      listShipments: vi.fn(async () => [shipment]),
    });
    const ghnClient = {
      hasApiCredentials: vi.fn(() => true),
      getShippingOrderDetail: vi.fn(async () => ({ status: 'delivering' })),
    };
    const service = new ShippingService(repository, ghnClient as never);

    await service.listShipments('7', {});
    await service.getShipment('7', '11');
    await service.getShipment('7', '11');

    expect(ghnClient.getShippingOrderDetail).toHaveBeenCalledTimes(1);
    expect(ghnClient.getShippingOrderDetail).toHaveBeenCalledWith(shipment.trackingNumber);
    expect(repository.listShipments).toHaveBeenCalledTimes(2);
  });

  it.each([
    ['IN_TRANSIT', 'storing'],
    ['RETURNED', 'return'],
    ['CANCELLED', 'cancel'],
  ] as const)('calls GHN to change a failed shipment to %s', async (status, action) => {
    const shipment = {
      ...eligibleOrder,
      shipmentId: '11',
      carrierCode: 'GHN' as const,
      trackingNumber: 'GHN-REAL-12345',
      status: 'FAILED' as const,
      history: [],
    };
    const { repository } = makeService({
      getShipment: vi.fn(async () => shipment),
    });
    const ghnClient = {
      switchShippingOrderStatus: vi.fn(async () => undefined),
      getShippingOrderDetail: vi.fn(async () => ({
        status: status === 'IN_TRANSIT' ? 'storing' : status === 'RETURNED' ? 'returned' : 'cancel',
      })),
    };
    const service = new ShippingService(repository, ghnClient as never);

    await service.updateStatus('7', '11', { status, eventKey: `retry-${status}` });

    expect(ghnClient.switchShippingOrderStatus).toHaveBeenCalledWith(action, shipment.trackingNumber);
    expect(repository.updateStatus).toHaveBeenCalledWith(
      '7',
      '11',
      'FAILED',
      expect.objectContaining({ status }),
    );
  });

  it('registers seller shipment routes and rejects non-seller accounts', async () => {
    const seller = await createApiFixture('SELLER');
    const sellerResponse = await request(seller.app)
      .get('/api/v1/seller/shipping/shipments')
      .set('Authorization', `Bearer ${seller.session.accessToken}`);
    expect(sellerResponse.status).toBe(200);
    expect(seller.service.listShipments).toHaveBeenCalledWith(seller.session.user.id, {});

    const buyer = await createApiFixture('BUYER');
    const buyerResponse = await request(buyer.app)
      .get('/api/v1/seller/shipping/shipments')
      .set('Authorization', `Bearer ${buyer.session.accessToken}`);
    expect(buyerResponse.status).toBe(403);
    expect(buyer.service.listShipments).not.toHaveBeenCalled();
  });

  it('accepts GHN status updates through the canonical seller shipment route', async () => {
    const fixture = await createApiFixture('SELLER');
    fixture.store.permissions.push('SHIPPING.UPDATE_STATUS');
    fixture.service.updateStatus = vi.fn(async (_sellerId, _shipmentId, input) => input) as unknown as ShippingService['updateStatus'];

    const response = await request(fixture.app)
      .patch('/api/v1/seller/shipping/shipments/11/status')
      .set('Authorization', `Bearer ${fixture.session.accessToken}`)
      .set('Origin', origin)
      .set('X-Nexus-Request', '1')
      .send({ status: 'DELIVERED', ghnStatus: 'delivered', note: 'Đã giao' });

    expect(response.status).toBe(200);
    expect(fixture.service.updateStatus).toHaveBeenCalledWith(
      fixture.session.user.id,
      '11',
      expect.objectContaining({ status: 'DELIVERED', ghnStatus: 'delivered', note: 'Đã giao', eventKey: expect.any(String) }),
    );
  });

  it('exposes GHN sync to sellers and authorized Support staff', async () => {
    const seller = await createApiFixture('SELLER');
    seller.store.permissions.push('SHIPPING.UPDATE_STATUS');
    seller.service.syncGhnShipment = vi.fn(async () => ({ status: 'IN_TRANSIT' })) as never;

    const sellerResponse = await request(seller.app)
      .post('/api/v1/shipping/shipments/11/sync-ghn')
      .set('Authorization', `Bearer ${seller.session.accessToken}`)
      .set('Origin', origin)
      .set('X-Nexus-Request', '1');
    expect(sellerResponse.status).toBe(200);
    expect(seller.service.syncGhnShipment).toHaveBeenCalledWith(seller.session.user.id, '11');

    const store = new MemoryStore(await hash('shipping-test-password', 4));
    store.roles = ['SUPPORT'];
    store.permissions.push('SHIPPING.UPDATE_STATUS');
    const auth = new AuthService(store, new AccessTokens('shipping-test-secret-'.repeat(3)));
    const session = await auth.login('buyer', 'shipping-test-password', meta);
    const staffShipmentId = '10000000-0000-4000-8000-000000000011';
    const adminService = {
      getShipmentDetail: vi.fn(async () => ({ shipmentCode: 'SHP-11', status: 'IN_TRANSIT' })),
    } as unknown as AdminService;
    const shippingService = {
      syncGhnShipmentForStaff: vi.fn(async () => undefined),
    } as unknown as ShippingService;
    const staffApp = createApp(auth, { origin, secure: false, admin: adminService, shipping: shippingService });

    const staffResponse = await request(staffApp)
      .post(`/api/v1/admin/shipping/shipments/${staffShipmentId}/sync-ghn`)
      .set('Authorization', `Bearer ${session.accessToken}`)
      .set('Origin', origin)
      .set('X-Nexus-Request', '1');
    expect(staffResponse.status).toBe(200);
    expect(shippingService.syncGhnShipmentForStaff).toHaveBeenCalledWith(staffShipmentId);
    expect(adminService.getShipmentDetail).toHaveBeenCalledWith(staffShipmentId);
  });

  it('updates order shipment statuses sequentially through delivery and settles COD', async () => {
    const fixture = await createApiFixture('SELLER');
    fixture.store.permissions.push('SHIPPING.UPDATE_STATUS');
    let shipmentStatus: ShipmentStatus = 'READY_FOR_PICKUP';
    let orderStatus = 'PENDING_PAYMENT';
    let paymentStatus = 'PENDING';
    const shipment = () => ({
      ...eligibleOrder,
      shipmentId: 'shipment-uuid-1',
      status: shipmentStatus,
      history: [],
    });
    const repository = {
      findShipmentByOrderId: vi.fn(async () => ({
        shipmentId: 'shipment-uuid-1',
        sellerId: fixture.session.user.id,
      })),
      getShipment: vi.fn(async () => shipment()),
      updateStatus: vi.fn(async (
        _sellerId: string,
        _shipmentId: string,
        expectedStatus: ShipmentStatus,
        input: UpdateShipmentStatusInput,
      ) => {
        expect(shipmentStatus).toBe(expectedStatus);
        shipmentStatus = input.status;
        if (input.status === 'PICKED_UP') orderStatus = 'SHIPPING';
        if (input.status === 'DELIVERED') {
          orderStatus = 'COMPLETED';
          paymentStatus = 'SUCCEEDED';
        }
        return shipment();
      }),
    } as unknown as ShippingRepository;
    const shippingService = new ShippingService(repository);
    fixture.service.updateOrderStatus = shippingService.updateOrderStatus.bind(shippingService);

    for (const [status, ghnStatus] of [
      ['PICKED_UP', 'picked'],
      ['IN_TRANSIT', 'transporting'],
      ['DELIVERED', 'delivered'],
    ] as const) {
      const response = await request(fixture.app)
        .patch('/api/v1/shipping/orders/42/status')
        .set('Authorization', `Bearer ${fixture.session.accessToken}`)
        .set('Origin', origin)
        .set('X-Nexus-Request', '1')
        .send({ status, ghnStatus });
      expect(response.status).toBe(200);
      expect(response.body.data.status).toBe(status);
    }

    expect(repository.updateStatus).toHaveBeenCalledTimes(3);
    expect(orderStatus).toBe('COMPLETED');
    expect(paymentStatus).toBe('SUCCEEDED');
  });

  it('allows Seller status changes after delivery through the GHN status route', async () => {
    const fixture = await createApiFixture('SELLER');
    fixture.store.permissions.push('SHIPPING.UPDATE_STATUS');
    const repository = {
      findShipmentByOrderId: vi.fn(async () => ({
        shipmentId: 'shipment-uuid-1',
        sellerId: fixture.session.user.id,
      })),
      getShipment: vi.fn(async () => ({
        ...eligibleOrder,
        shipmentId: 'shipment-uuid-1',
        status: 'DELIVERED' as const,
        history: [],
      })),
      updateStatus: vi.fn(),
    } as unknown as ShippingRepository;
    const shippingService = new ShippingService(repository);
    fixture.service.updateOrderStatus = shippingService.updateOrderStatus.bind(shippingService);

    const response = await request(fixture.app)
      .patch('/api/v1/shipping/orders/42/status')
      .set('Authorization', `Bearer ${fixture.session.accessToken}`)
      .set('Origin', origin)
      .set('X-Nexus-Request', '1')
      .send({ status: 'CANCELLED', ghnStatus: 'cancel' });

    expect(response.status).toBe(200);
    expect(repository.updateStatus).toHaveBeenCalledWith(
      fixture.session.user.id,
      'shipment-uuid-1',
      'DELIVERED',
      expect.objectContaining({ status: 'CANCELLED' }),
    );
  });

  it('allows admins with the shipping permission to update an order shipment', async () => {
    const fixture = await createApiFixture('ADMIN');
    fixture.store.permissions.push('SHIPPING.UPDATE_STATUS');
    const repository = {
      findShipmentByOrderId: vi.fn(async () => ({
        shipmentId: 'shipment-uuid-1',
        sellerId: '7',
      })),
      getShipment: vi.fn(async () => ({
        ...eligibleOrder,
        shipmentId: 'shipment-uuid-1',
        status: 'IN_TRANSIT' as const,
        history: [],
      })),
      updateStatus: vi.fn(async () => ({ status: 'DELIVERED' })),
    } as unknown as ShippingRepository;
    const shippingService = new ShippingService(repository);
    fixture.service.updateOrderStatus = shippingService.updateOrderStatus.bind(shippingService);

    const response = await request(fixture.app)
      .patch('/api/v1/shipping/orders/42/status')
      .set('Authorization', `Bearer ${fixture.session.accessToken}`)
      .set('Origin', origin)
      .set('X-Nexus-Request', '1')
      .send({ status: 'DELIVERED', ghnStatus: 'delivered' });

    expect(response.status).toBe(200);
    expect(repository.findShipmentByOrderId).toHaveBeenCalledWith('42', undefined);
  });
});
