import request from 'supertest';
import { describe, expect, it, vi } from 'vitest';
import { createApp } from '../src/app.js';
import { GhnClient } from '../src/modules/shipping/ghn-client.js';
import type { AuthService } from '../src/modules/user/services/auth.service.js';

const config = {
  GHN_API_URL: 'https://dev-online-gateway.ghn.vn/shiip/public-api/',
  GHN_TOKEN: 'test-token',
  GHN_SHOP_ID: '12345',
  GHN_FROM_DISTRICT_ID: 1458,
  GHN_FROM_WARD_CODE: '20308',
};

function ghnResponse(data: unknown) {
  return new Response(JSON.stringify({ code: 200, data }), {
    status: 200,
    headers: { 'Content-Type': 'application/json' },
  });
}

describe('GHN master data API', () => {
  it('exposes normalized address data publicly and calls GHN with the expected requests', async () => {
    const fetcher = vi.fn<typeof fetch>()
      .mockResolvedValueOnce(ghnResponse([
        { ProvinceID: 2002, ProvinceName: 'Hà Nội 02', Code: '4' },
        { ProvinceID: 298, ProvinceName: 'Test - Alert - Tỉnh - 001' },
        { ProvinceID: 201, ProvinceName: 'Hà Nội', Code: '4' },
        { ProvinceID: 202, ProvinceName: 'Hồ Chí Minh' },
      ]))
      .mockResolvedValueOnce(ghnResponse([{ DistrictID: 1442, DistrictName: 'Quận 1' }]))
      .mockResolvedValueOnce(ghnResponse([{ WardCode: '20308', WardName: 'Phường Bến Nghé' }]));
    const app = createApp({} as AuthService, {
      origin: 'http://localhost:8443',
      secure: false,
      ghnClient: new GhnClient(config, fetcher),
    });

    await expect(request(app).get('/api/v1/shipping/ghn/provinces')).resolves.toMatchObject({
      status: 200,
      body: { data: [{ provinceId: 201, provinceName: 'Hà Nội' }, { provinceId: 202, provinceName: 'Hồ Chí Minh' }] },
    });
    await expect(request(app).get('/api/v1/shipping/ghn/districts?provinceId=202')).resolves.toMatchObject({
      status: 200,
      body: { data: [{ districtId: 1442, districtName: 'Quận 1' }] },
    });
    await expect(request(app).get('/api/v1/shipping/ghn/wards?districtId=1442')).resolves.toMatchObject({
      status: 200,
      body: { data: [{ wardCode: '20308', wardName: 'Phường Bến Nghé' }] },
    });

    expect(fetcher).toHaveBeenNthCalledWith(1,
      'https://dev-online-gateway.ghn.vn/shiip/public-api/master-data/province',
      expect.objectContaining({
        method: 'GET',
        headers: expect.objectContaining({ Token: 'test-token', ShopId: '12345' }),
      }),
    );
    expect(fetcher).toHaveBeenNthCalledWith(2,
      'https://dev-online-gateway.ghn.vn/shiip/public-api/master-data/district',
      expect.objectContaining({ method: 'POST', body: JSON.stringify({ province_id: 202 }) }),
    );
    expect(fetcher).toHaveBeenNthCalledWith(3,
      'https://dev-online-gateway.ghn.vn/shiip/public-api/master-data/ward',
      expect.objectContaining({ method: 'POST', body: JSON.stringify({ district_id: 1442 }) }),
    );
  });

  it('fails explicitly when GHN credentials are missing', async () => {
    const client = new GhnClient({ ...config, GHN_TOKEN: undefined }, vi.fn<typeof fetch>());
    await expect(client.getProvinces()).rejects.toMatchObject({
      status: 503,
      code: 'GHN_NOT_CONFIGURED',
    });
  });

  it('logs GHN HTTP status and response body when the upstream request fails', async () => {
    const fetcher = vi.fn<typeof fetch>().mockResolvedValue(new Response('{"message":"invalid token"}', {
      status: 401,
      statusText: 'Unauthorized',
    }));
    const log = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const client = new GhnClient(config, fetcher);

    try {
      await expect(client.getProvinces()).rejects.toMatchObject({ code: 'GHN_REQUEST_FAILED' });
      expect(log).toHaveBeenCalledWith('[GHN] request failed', expect.objectContaining({
        url: `${config.GHN_API_URL}master-data/province`,
        status: 401,
        statusText: 'Unauthorized',
        body: '{"message":"invalid token"}',
      }));
    } finally {
      log.mockRestore();
    }
  });

  it('surfaces the GHN error payload instead of a generic response error', async () => {
    const fetcher = vi.fn<typeof fetch>().mockResolvedValue(new Response(JSON.stringify({
      code: 400,
      message: 'Bad Request',
      code_message_value: 'WardCode không hợp lệ',
      data: null,
    }), {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    }));
    const log = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    try {
      const client = new GhnClient(config, fetcher);
      await expect(client.getProvinces()).rejects.toMatchObject({
        status: 502,
        code: 'GHN_REQUEST_FAILED',
        message: 'GHN từ chối yêu cầu: WardCode không hợp lệ',
      });
    } finally {
      log.mockRestore();
    }
  });

  it('gets available services, calculates a fee and creates a GHN order', async () => {
    const fetcher = vi.fn<typeof fetch>()
      .mockResolvedValueOnce(ghnResponse([
        { service_id: 10001, service_type_id: 1, short_name: 'GHN Standard' },
        { service_id: 53321, service_type_id: 2, short_name: 'GHN Express' },
      ]))
      .mockResolvedValueOnce(ghnResponse({ total: 42000 }))
      .mockResolvedValueOnce(ghnResponse({
        order_code: 'GHN-ORDER-1',
        expected_delivery_time: '2026-11-20T10:00:00Z',
      }));
    const client = new GhnClient(config, fetcher);

    await expect(client.getAvailableServices(1458, 1442)).resolves.toEqual([
      { serviceId: 53321, serviceTypeId: 2, shortName: 'GHN Express' },
      { serviceId: 10001, serviceTypeId: 1, shortName: 'GHN Standard' },
    ]);
    await expect(client.calculateShippingFee({
      service_id: 53321,
      to_district_id: 1442,
      to_ward_code: '20308',
      weight: 100,
    })).resolves.toBe(42000);
    await expect(client.createShippingOrder({
      from_name: 'NEXUS Store',
      from_phone: '0353672233',
      from_address: '123 Đường Số 1, Phường Linh Trung, TP. Thủ Đức',
      from_district_id: 1454,
      from_ward_code: '21211',
      service_id: 53321,
      to_district_id: 1442,
      to_ward_code: '20308',
      to_name: 'Buyer',
      to_phone: '0900000000',
      to_address: '1 Main Street',
      cod_amount: 50_000_001,
      content: 'Camera',
      weight: 100,
      length: 10,
      width: 10,
      height: 10,
      insurance_value: 6_000_000,
      required_note: 'KHONGCHOXEMHANG',
      payment_type_id: 2,
      items: [{ name: 'Camera', code: 'CAM-1', quantity: 1, price: 500000, weight: 1500, length: 10, width: 10, height: 10 }],
    })).resolves.toMatchObject({ order_code: 'GHN-ORDER-1' });

    expect(fetcher).toHaveBeenNthCalledWith(1,
      'https://dev-online-gateway.ghn.vn/shiip/public-api/v2/shipping-order/available-services',
      expect.objectContaining({ method: 'POST', body: JSON.stringify({ shop_id: 12345, from_district: 1458, to_district: 1442 }) }),
    );
    expect(fetcher).toHaveBeenNthCalledWith(2,
      'https://dev-online-gateway.ghn.vn/shiip/public-api/v2/shipping-order/fee',
      expect.objectContaining({ method: 'POST', body: JSON.stringify({
        from_district_id: 1458,
        from_ward_code: '20308',
        to_district_id: 1442,
        to_ward_code: '20308',
        service_id: 53321,
        weight: 200,
        length: 20,
        width: 15,
        height: 10,
      }) }),
    );
    expect(fetcher).toHaveBeenNthCalledWith(3,
      'https://dev-online-gateway.ghn.vn/shiip/public-api/v2/shipping-order/create',
      expect.objectContaining({ method: 'POST' }),
    );
    const createRequest = fetcher.mock.calls[2]?.[1];
    expect(JSON.parse(String(createRequest?.body))).toMatchObject({
      from_name: 'NEXUS Store',
      from_phone: '0353672233',
      from_address: '123 Đường Số 1, Phường Linh Trung, TP. Thủ Đức',
      from_district_id: 1454,
      from_ward_code: '21211',
      to_name: 'Buyer',
      to_phone: '0900000000',
      to_address: '1 Main Street',
      to_district_id: 1442,
      to_ward_code: '20308',
      service_id: 53321,
      cod_amount: 50_000_000,
      insurance_value: 5_000_000,
      weight: 200,
      length: 20,
      width: 15,
      height: 10,
      payment_type_id: 2,
      required_note: 'KHONGCHOXEMHANG',
    });
  });

  it('switches GHN order status and reads the carrier status using the staging API paths', async () => {
    const fetcher = vi.fn<typeof fetch>()
      .mockResolvedValueOnce(ghnResponse(null))
      .mockResolvedValueOnce(ghnResponse(null))
      .mockResolvedValueOnce(ghnResponse(null))
      .mockResolvedValueOnce(ghnResponse({ status: 'delivery_fail' }));
    const client = new GhnClient(config, fetcher);

    await client.switchShippingOrderStatus('cancel', 'GHN-ORDER-1');
    await client.switchShippingOrderStatus('storing', 'GHN-ORDER-1');
    await client.switchShippingOrderStatus('return', 'GHN-ORDER-1');
    await expect(client.getShippingOrderDetail('GHN-ORDER-1')).resolves.toEqual({ status: 'delivery_fail' });

    expect(fetcher).toHaveBeenNthCalledWith(1,
      'https://dev-online-gateway.ghn.vn/shiip/public-api/v2/switch-status/cancel',
      expect.objectContaining({ method: 'POST', body: JSON.stringify({ order_codes: ['GHN-ORDER-1'] }) }),
    );
    expect(fetcher).toHaveBeenNthCalledWith(2,
      'https://dev-online-gateway.ghn.vn/shiip/public-api/v2/switch-status/storing',
      expect.objectContaining({ method: 'POST', body: JSON.stringify({ order_codes: ['GHN-ORDER-1'] }) }),
    );
    expect(fetcher).toHaveBeenNthCalledWith(3,
      'https://dev-online-gateway.ghn.vn/shiip/public-api/v2/switch-status/return',
      expect.objectContaining({ method: 'POST', body: JSON.stringify({ order_codes: ['GHN-ORDER-1'] }) }),
    );
    expect(fetcher).toHaveBeenNthCalledWith(4,
      'https://dev-online-gateway.ghn.vn/shiip/public-api/v2/shipping-order/detail',
      expect.objectContaining({ method: 'POST', body: JSON.stringify({ order_code: 'GHN-ORDER-1' }) }),
    );
  });

  it('accepts a secret-authenticated GHN status webhook without browser Origin headers', async () => {
    const webhookSecret = 'shipping-webhook-secret-1234567890';
    const shipping = {
      handleGhnWebhook: vi.fn(async () => ({ matched: true })),
    };
    const app = createApp({} as AuthService, {
      origin: 'http://localhost:8443',
      secure: false,
      shipping: shipping as never,
      ghnWebhookSecret: webhookSecret,
    });

    const response = await request(app)
      .post('/api/v1/shipping/ghn/webhook')
      .set('X-GHN-Webhook-Secret', webhookSecret)
      .send({ OrderCode: 'GHN-ORDER-1', Status: 'delivered', CODAmount: 100000 });

    expect(response.status).toBe(200);
    expect(response.body.data).toEqual({ matched: true });
    expect(shipping.handleGhnWebhook).toHaveBeenCalledWith(expect.objectContaining({
      OrderCode: 'GHN-ORDER-1',
      Status: 'delivered',
      CODAmount: 100000,
    }));
  });

  it('rejects webhook requests with an invalid shared secret', async () => {
    const shipping = { handleGhnWebhook: vi.fn() };
    const app = createApp({} as AuthService, {
      origin: 'http://localhost:8443',
      secure: false,
      shipping: shipping as never,
      ghnWebhookSecret: 'shipping-webhook-secret-1234567890',
    });

    const response = await request(app)
      .post('/api/v1/shipping/ghn/webhook')
      .set('X-GHN-Webhook-Secret', 'wrong-secret')
      .send({ OrderCode: 'GHN-ORDER-1', Status: 'delivered' });

    expect(response.status).toBe(401);
    expect(shipping.handleGhnWebhook).not.toHaveBeenCalled();
  });
});
