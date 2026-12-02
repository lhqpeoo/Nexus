import { createHmac } from 'node:crypto';
import type { Pool } from 'pg';
import { describe, expect, it, vi } from 'vitest';
import type { Response } from 'express';
import type { CheckoutService } from '../src/modules/checkout/checkout-service.js';
import { VietQrPaymentController } from '../src/modules/payments/vietqr-payment-controller.js';
import { VietQrPaymentService } from '../src/modules/payments/vietqr-payment-service.js';

const pendingPayment = {
  payment_id: '17',
  order_id: '42',
  buyer_id: '9',
  amount: '125000',
  payment_status: 'PENDING',
  order_status: 'PENDING_PAYMENT',
  idempotency_key: 'checkout-key',
  group_amount: '125000',
  transfer_content: 'NEXUS42',
  expires_at: new Date(Date.now() + 60_000),
  paid_at: null,
};

function createPool(rows: unknown[] = [pendingPayment]) {
  return {
    query: vi.fn(async () => ({ rows })),
  } as unknown as Pool & { query: ReturnType<typeof vi.fn> };
}

function createCheckout(secret = 'a'.repeat(48)) {
  return {
    verifyPaymentCallbackSignature: vi.fn((rawBody: Buffer, signature: string | undefined) => {
      const expected = createHmac('sha256', secret).update(rawBody).digest('hex');
      if (signature !== expected) throw new Error('Invalid signature');
    }),
    applyPaymentCallback: vi.fn(async () => undefined),
    applyDevelopmentPayment: vi.fn(async () => undefined),
    applyVerifiedProviderPayment: vi.fn(async () => undefined),
  } as unknown as CheckoutService & {
    verifyPaymentCallbackSignature: ReturnType<typeof vi.fn>;
    applyPaymentCallback: ReturnType<typeof vi.fn>;
    applyDevelopmentPayment: ReturnType<typeof vi.fn>;
    applyVerifiedProviderPayment: ReturnType<typeof vi.fn>;
  };
}

describe('VietQrPaymentService', () => {
  it('returns HTTP 200 after a successful development mock payment', async () => {
    const auth = {
      authenticate: vi.fn(async () => ({ user: { id: '9', roles: ['BUYER'] } })),
    };
    const service = { mockSuccess: vi.fn(async () => undefined) };
    const controller = new VietQrPaymentController(auth as never, service as never);
    const req = {
      headers: { authorization: 'Bearer test-token' },
      body: { orderId: '42' },
    } as never;
    const status = vi.fn(function (this: { statusCode?: number }, statusCode: number) {
      this.statusCode = statusCode;
      return this;
    });
    const json = vi.fn();
    const res = {
      locals: { traceId: 'vietqr-test' },
      status,
      json,
    } as unknown as Response;

    await controller.mockSuccess(req, res);

    expect(service.mockSuccess).toHaveBeenCalledWith('9', '42');
    expect(status).toHaveBeenCalledWith(200);
    expect(json).toHaveBeenCalledWith(expect.objectContaining({
      statusCode: 200,
      data: { accepted: true },
    }));
  });

  it('creates an owner-scoped QR using the persisted order amount', async () => {
    const pool = createPool([pendingPayment]);
    const service = new VietQrPaymentService(pool, createCheckout(), {
      bankId: 'MB',
      bankName: 'Test Bank',
      accountNumber: '1234567890',
      accountName: 'Nexus Store',
    }, 'development');
    const result = await service.createQr('9', '42');

    expect(result).toMatchObject({
      orderId: '42',
      orderIds: ['42'],
      paymentId: '17',
      amount: 125000,
      transferContent: 'NEXUS42',
      bankName: 'Test Bank',
    });
    expect(result.qrCode).toContain('5406125000');
    expect(result.qrCode).toContain('NEXUS42');
    expect(result.qrCode).toContain('06970422');
    expect(result.qrUrl).toMatch(/^data:image\/svg\+xml;base64,/);
    expect(Buffer.from(result.qrUrl.split(',')[1] ?? '', 'base64').toString('utf8')).toContain('<svg');
    expect(pool.query).toHaveBeenCalledWith(
      expect.stringContaining('ord.order_id = ANY($1::bigint[])'),
      [['42'], '9'],
    );
    expect(pool.query).toHaveBeenCalledTimes(3);
  });

  it('creates one QR for every seller order in a checkout using the combined persisted amount', async () => {
    const first = { ...pendingPayment, order_id: '42', payment_id: '17', amount: '95000', group_amount: '155000' };
    const second = { ...pendingPayment, order_id: '43', payment_id: '18', amount: '60000', group_amount: '155000' };
    const responses = [[first, second], [first, second], [{ ...first, transfer_content: 'NEXUS42' }]];
    const pool = {
      query: vi.fn(async () => ({ rows: responses.shift() ?? [] })),
    } as unknown as Pool & { query: ReturnType<typeof vi.fn> };
    const service = new VietQrPaymentService(pool, createCheckout(), {
      bankId: '970415',
      bankName: 'Test Bank',
      accountNumber: '1234567890',
      accountName: 'Nexus Store',
    }, 'development');

    const result = await service.createQr('9', ['42', '43']);

    expect(result).toMatchObject({ orderId: '42', orderIds: ['42', '43'], amount: 155000 });
    expect(result.qrCode).toContain('5406155000');
    expect(pool.query).toHaveBeenNthCalledWith(3, expect.stringContaining('UPDATE public.payments'), ['17', 'NEXUS42']);
  });

  it('rejects an incomplete seller-order group instead of creating a partial QR', async () => {
    const first = { ...pendingPayment, order_id: '42', payment_id: '17' };
    const second = { ...pendingPayment, order_id: '43', payment_id: '18' };
    const pool = {
      query: vi.fn()
        .mockResolvedValueOnce({ rows: [first] })
        .mockResolvedValueOnce({ rows: [first, second] }),
    } as unknown as Pool & { query: ReturnType<typeof vi.fn> };
    const service = new VietQrPaymentService(pool, createCheckout(), {
      bankId: '970415',
      bankName: 'Test Bank',
      accountNumber: '1234567890',
      accountName: 'Nexus Store',
    }, 'development');

    await expect(service.createQr('9', ['42'])).rejects.toMatchObject({ code: 'PAYMENT_GROUP_INCOMPLETE' });
    expect(pool.query).toHaveBeenCalledTimes(2);
  });

  it('logs and validates signed webhooks before applying a paid callback', async () => {
    const secret = 'b'.repeat(48);
    const pool = createPool([pendingPayment]);
    const checkout = createCheckout(secret);
    const service = new VietQrPaymentService(pool, checkout, {}, 'development');
    const body = {
      eventId: 'evt-123',
      transferContent: 'NEXUS42',
      amount: 125000,
      providerReference: 'bank-ref-123',
    };
    const rawBody = Buffer.from(JSON.stringify(body));
    const signature = createHmac('sha256', secret).update(rawBody).digest('hex');

    await service.receiveWebhook(rawBody, signature, body);

    expect(pool.query).toHaveBeenCalledTimes(3);
    expect(pool.query).toHaveBeenNthCalledWith(1,
      'INSERT INTO public.payment_logs (gateway, raw_data) VALUES ($1, $2::jsonb)',
      ['VIETQR', JSON.stringify(body)],
    );
    expect(checkout.applyPaymentCallback).toHaveBeenCalledWith(expect.objectContaining({
      paymentId: '17',
      orderId: '42',
      provider: 'VIETQR',
      status: 'SUCCEEDED',
      providerReference: 'bank-ref-123',
    }), rawBody, signature);
    expect(checkout.applyPaymentCallback.mock.calls[0]?.[0].eventId).toHaveLength(64);
  });

  it('rejects webhook transfers whose amount does not match the stored payment', async () => {
    const pool = createPool([]);
    const checkout = createCheckout();
    const service = new VietQrPaymentService(pool, checkout, {}, 'development');
    const body = { eventId: 'evt-123', transferContent: 'NEXUS42', amount: 125001 };
    const rawBody = Buffer.from(JSON.stringify(body));
    const signature = createHmac('sha256', 'a'.repeat(48)).update(rawBody).digest('hex');

    await expect(service.receiveWebhook(rawBody, signature, body)).rejects.toMatchObject({
      code: 'PAYMENT_NOT_FOUND',
    });
    expect(checkout.applyPaymentCallback).not.toHaveBeenCalled();
  });

  it('confirms a pending payment from an incoming SePay transaction and stores its reference', async () => {
    const pool = {
      query: vi.fn()
        .mockResolvedValueOnce({ rows: [{ ...pendingPayment, group_status: 'PENDING', group_transfer_content: 'NEXUS42' }] })
        .mockResolvedValueOnce({ rows: [pendingPayment] })
        .mockResolvedValueOnce({ rows: [], rowCount: 0 }),
    } as unknown as Pool & { query: ReturnType<typeof vi.fn> };
    const checkout = createCheckout();
    const fetcher = vi.fn<typeof fetch>(async url => {
      expect(String(url)).toBe('https://my.sepay.vn/userapi/transactions/list?limit=20');
      return new Response(JSON.stringify({
        transactions: [{
          id: 'sepay-transaction-123',
          amount_in: '125000',
          transaction_content: 'Thanh toan nexus42 don hang',
        }],
      }), { status: 200, headers: { 'Content-Type': 'application/json' } });
    });
    const service = new VietQrPaymentService(
      pool,
      checkout,
      { sepayApiToken: 'test-token' },
      'test',
      fetcher,
    );

    const result = await service.checkStatus('9', '42');

    expect(result.status).toBe('SUCCEEDED');
    expect(fetcher).toHaveBeenCalledTimes(1);
    expect(fetcher).toHaveBeenCalledWith(
      'https://my.sepay.vn/userapi/transactions/list?limit=20',
      expect.objectContaining({ headers: expect.objectContaining({ Authorization: 'Bearer test-token' }) }),
    );
    expect(checkout.applyVerifiedProviderPayment).toHaveBeenCalledWith({
      eventId: 'sepay:sepay-transaction-123:17',
      paymentId: '17',
      orderId: '42',
      provider: 'VIETQR',
      providerReference: 'sepay-transaction-123',
    });
  });

  it('authenticates SePay webhooks, applies matching transfers idempotently and publishes paid events', async () => {
    const candidate = {
      ...pendingPayment,
      group_amount: '125000',
      group_transfer_content: 'NEXUS42',
    };
    const pool = {
      query: vi.fn()
        .mockResolvedValueOnce({ rows: [] })
        .mockResolvedValueOnce({ rows: [candidate] })
        .mockResolvedValueOnce({ rows: [pendingPayment] })
        .mockResolvedValueOnce({ rows: [], rowCount: 0 })
        .mockResolvedValueOnce({ rows: [] })
        .mockResolvedValueOnce({ rows: [candidate] })
        .mockResolvedValueOnce({ rows: [pendingPayment] })
        .mockResolvedValueOnce({ rows: [{ callback_id: 'seen' }], rowCount: 1 }),
    } as unknown as Pool & { query: ReturnType<typeof vi.fn> };
    const checkout = createCheckout();
    const service = new VietQrPaymentService(
      pool,
      checkout,
      { sepayWebhookApiKey: 'webhook-secret' },
      'production',
    );
    const paidEvent = vi.fn();
    service.subscribeToPayment('42', paidEvent);
    const webhook = {
      transferType: 'in',
      transferAmount: '130000',
      content: 'Payment NEXUS42',
      referenceCode: 'bank-ref',
      id: 'sepay-123',
    };
    const rawBody = Buffer.from(JSON.stringify(webhook));

    await expect(service.receiveSepayWebhook('Bearer wrong-secret', rawBody, webhook))
      .rejects.toMatchObject({ code: 'SEPAY_WEBHOOK_UNAUTHORIZED' });
    expect(pool.query).not.toHaveBeenCalled();

    await expect(service.receiveSepayWebhook('Bearer webhook-secret', rawBody, webhook))
      .resolves.toEqual({ accepted: true, matched: true });
    await expect(service.receiveSepayWebhook('Bearer webhook-secret', rawBody, webhook))
      .resolves.toEqual({ accepted: true, matched: true });

    expect(checkout.applyVerifiedProviderPayment).toHaveBeenCalledTimes(1);
    expect(checkout.applyVerifiedProviderPayment).toHaveBeenCalledWith({
      eventId: 'sepay:sepay-123:17',
      paymentId: '17',
      orderId: '42',
      provider: 'VIETQR',
      providerReference: 'sepay-123',
    });
    expect(paidEvent).toHaveBeenCalledTimes(1);
    expect(paidEvent).toHaveBeenCalledWith({
      orderId: '42',
      referenceCode: 'NEXUS42',
      transactionId: 'sepay-123',
    });
  });

  it('leaves payment pending when no incoming SePay transaction has matching content and amount', async () => {
    const pool = createPool([{
      ...pendingPayment,
      group_status: 'PENDING',
      group_transfer_content: 'NEXUS42',
    }]);
    const checkout = createCheckout();
    const fetcher = vi.fn<typeof fetch>(async () => new Response(JSON.stringify({
      transactions: [
        { id: 'outgoing', amount_in: 0, transaction_content: 'NEXUS42', transfer_type: 'out' },
        { id: 'different-order', amount_in: 200000, transaction_content: 'NEXUS43', transfer_type: 'in' },
        { id: 'short-payment', amount_in: 124999, transaction_content: 'NEXUS42', transfer_type: 'in' },
      ],
    }), { status: 200, headers: { 'Content-Type': 'application/json' } }));
    const service = new VietQrPaymentService(
      pool,
      checkout,
      { sepayApiToken: 'test-token' },
      'test',
      fetcher,
    );

    const result = await service.checkStatus('9', '42');

    expect(result.status).toBe('PENDING');
    expect(checkout.applyVerifiedProviderPayment).not.toHaveBeenCalled();
  });

  it('returns already succeeded payments without querying SePay', async () => {
    const pool = createPool([{
      ...pendingPayment,
      payment_status: 'SUCCEEDED',
      order_status: 'PAID',
      group_status: 'PAID',
    }]);
    const fetcher = vi.fn<typeof fetch>();
    const service = new VietQrPaymentService(
      pool,
      createCheckout(),
      { sepayApiToken: 'test-token' },
      'test',
      fetcher,
    );

    const result = await service.checkStatus('9', '42');

    expect(result.status).toBe('SUCCEEDED');
    expect(fetcher).not.toHaveBeenCalled();
    expect(pool.query).toHaveBeenCalledTimes(1);
  });

  it('does not expose the mock payment path outside development', async () => {
    const service = new VietQrPaymentService(createPool(), createCheckout(), {}, 'production');
    await expect(service.mockSuccess('9', '42')).rejects.toMatchObject({ code: 'NOT_FOUND' });
  });
});
