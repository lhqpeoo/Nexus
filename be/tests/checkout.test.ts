import { createHmac } from 'node:crypto';
import type { Pool, PoolClient } from 'pg';
import { describe, expect, it, vi } from 'vitest';
import { calculateShippingFeeDto, createAddressDto, createOrderDto, paymentCallbackDto } from '../src/modules/checkout/checkout-dto.js';
import { CheckoutRepository as CheckoutRepositoryImpl } from '../src/modules/checkout/checkout-repository.js';
import { DrizzleCheckoutRepository } from '../src/modules/checkout/drizzle-checkout-repository.js';
import { CheckoutService } from '../src/modules/checkout/checkout-service.js';
import { AuctionCheckoutService } from '../src/modules/checkout/auction-checkout-service.js';
import type { CheckoutRepository, PricedCheckoutItem } from '../src/modules/checkout/checkout-types.js';
import { requireBuyerPurchaseEligibility } from '../src/modules/reputation/buyer-reputation-policy.js';

const item: PricedCheckoutItem = {
  skuId: '8',
  quantity: 2,
  productId: '4',
  sellerId: '9',
  productName: 'Camera',
  skuCode: 'CAM-1',
  attributes: null,
  unitPrice: 125000,
  availableQuantity: 5,
  weightGrams: 750,
};
const address = {
  addressId: '2',
  recipientName: 'Buyer',
  phone: '0900000000',
  addressLine: '1 Main Street',
  ward: '',
  district: '',
  province: 'HCMC',
  postalCode: '',
  country: 'Vietnam',
  ghnProvinceId: 202,
  ghnDistrictId: 1442,
  ghnWardCode: '20308',
};

function createRepository(): CheckoutRepository {
  return {
    listAddresses: vi.fn(async () => []),
    createAddress: vi.fn(async (_userId, input) => ({ ...input, addressId: '2', createdAt: '2026-01-01T00:00:00.000Z' })),
    updateAddress: vi.fn(async () => null),
    deleteAddress: vi.fn(async () => true),
    getPricedItems: vi.fn(async () => [item]),
    getAddress: vi.fn(async () => address),
    calculateShippingFee: vi.fn((_items, shippingMethod) => shippingMethod === 'GHN' ? 30000 : 0),
    findOrdersByIdempotencyKey: vi.fn(async () => null),
    createOrders: vi.fn(async () => ({ orders: [], status: 'PENDING_PAYMENT' })),
    getOrder: vi.fn(async () => null),
    listOrders: vi.fn(async () => []),
    listOrderPage: vi.fn(),
    hasCompletedPurchase: vi.fn(async () => false),
    confirmReceipt: vi.fn(async () => ({ buyerConfirmedAt: '2026-10-29T00:00:00.000Z' })),
    applyPaymentCallback: vi.fn(async () => undefined),
  };
}

describe('checkout DTOs and service', () => {
  it('quotes GHN for the winning SKU and checks the fee before creating an auction order', async () => {
    const checkout = createRepository();
    const ghnClient = {
      getAvailableServices: vi.fn().mockResolvedValue([{ serviceId: 53321, serviceTypeId: 2 }]),
      calculateShippingFee: vi.fn().mockResolvedValueOnce(31900).mockResolvedValue(42000),
    };
    const auction = {
      context: vi.fn().mockResolvedValue({
        auctionId: 'auction', auctionStatus: 'SETTLED', settlementStatus: 'PENDING', existingOrderId: null,
        now: new Date(0), deadline: new Date(60_000), finalPrice: '50000', weightGrams: 1200,
      }),
      transaction: async <T>(work: (db: PoolClient) => Promise<T>) => work({} as PoolClient),
      prior: vi.fn().mockResolvedValue(null),
      insert: vi.fn(),
      save: vi.fn(),
      ensurePayment: vi.fn(),
    };
    const service = new AuctionCheckoutService(auction, checkout, new CheckoutService(checkout, undefined, ghnClient as never, 1458));
    await expect(service.options('1', 'auction', '2')).resolves.toMatchObject({
      shippingFees: { GHN: 31900, GHTK: 0 }, ghnFeeEstimated: false,
    });
    expect(ghnClient.calculateShippingFee).toHaveBeenCalledWith(expect.objectContaining({
      service_id: 53321, to_district_id: 1442, to_ward_code: '20308', weight: 1200,
    }));
    const input = { addressId: '2', paymentMethod: 'VIETQR', shippingMethod: 'GHN', expectedShippingFee: 31900 } as const;
    await expect(service.create('1', 'auction', input, 'key')).rejects.toMatchObject({ code: 'SHIPPING_FEE_CHANGED' });
    expect(auction.insert).not.toHaveBeenCalled();
    const stop = new Error('Stop before transferring the stock reservation');
    auction.insert.mockRejectedValueOnce(stop);
    await expect(service.create('1', 'auction', { ...input, expectedShippingFee: 42000 }, 'key')).rejects.toBe(stop);
    expect(auction.insert).toHaveBeenCalledWith(expect.anything(), '1', expect.anything(), expect.anything(), address, 42000);
  });

  it('blocks purchases below 40 reputation and allows a buyer at exactly 40', async () => {
    const query = vi.fn()
      .mockResolvedValueOnce({ rows: [{ score: '39.99' }] })
      .mockResolvedValueOnce({ rows: [{ score: '40.00' }] });
    const client = { query } as unknown as PoolClient;
    await expect(requireBuyerPurchaseEligibility(client, '1')).rejects.toMatchObject({
      status: 403,
      code: 'BUYER_REPUTATION_TOO_LOW',
      message: 'Bạn cần ít nhất 40 điểm uy tín để mua hàng. Hiện bạn có 39,99 điểm.',
    });
    await expect(requireBuyerPurchaseEligibility(client, '1')).resolves.toBeUndefined();
  });

  it('accepts and defaults nullable GHN address identifiers', () => {
    const baseAddress = {
      recipientName: 'Buyer',
      phone: '0900000000',
      addressLine: '1 Main Street',
      province: 'HCMC',
    };
    expect(createAddressDto.parse({
      ...baseAddress,
      ghnProvinceId: 202,
      ghnDistrictId: 1442,
      ghnWardCode: '20308',
    })).toMatchObject({
      ghnProvinceId: 202,
      ghnDistrictId: 1442,
      ghnWardCode: '20308',
    });
    expect(createAddressDto.parse(baseAddress)).toMatchObject({
      ghnProvinceId: null,
      ghnDistrictId: null,
      ghnWardCode: null,
    });
    expect(createAddressDto.safeParse({ ...baseAddress, ghnProvinceId: '202' }).success).toBe(false);
  });

  it('returns GHN identifiers with saved addresses', async () => {
    const pool = {
      query: vi.fn(async () => ({
        rows: [{
          address_id: '2',
          recipient_name: 'Buyer',
          phone: '0900000000',
          address_line: '1 Main Street',
          ward: 'Ward 1',
          district: 'District 1',
          province: 'HCMC',
          postal_code: '',
          country: 'Vietnam',
          ghn_province_id: 202,
          ghn_district_id: 1442,
          ghn_ward_code: '20308',
          is_default: true,
          created_at: '2026-01-01T00:00:00.000Z',
        }],
      })),
    };
    const repository = new CheckoutRepositoryImpl(pool as unknown as Pool);
    await expect(repository.listAddresses('1')).resolves.toEqual([expect.objectContaining({
      ghnProvinceId: 202,
      ghnDistrictId: 1442,
      ghnWardCode: '20308',
    })]);
  });

  it('loads GHN identifiers when resolving a saved address for checkout', async () => {
    const row = {
      address_id: '2',
      recipient_name: 'Buyer',
      phone: '0900000000',
      address_line: '1 Main Street',
      ward: 'Ward 1',
      district: 'District 1',
      province: 'HCMC',
      postal_code: '',
      country: 'Vietnam',
      ghn_province_id: 202,
      ghn_district_id: 1451,
      ghn_ward_code: '20907',
    };
    const pool = { query: vi.fn(async () => ({ rows: [row] })) };

    const resolved = await new CheckoutRepositoryImpl(pool as unknown as Pool).getAddress('1', '2');
    expect(resolved).toMatchObject({
      ghnDistrictId: 1451,
      ghnWardCode: '20907',
    });
    expect(pool.query).toHaveBeenCalledWith(expect.stringContaining('ghn_district_id, ghn_ward_code'), ['1', '2']);
  });

  it.each([CheckoutRepositoryImpl, DrizzleCheckoutRepository])('returns saved addresses and product cards for Buyer orders (%p)', async Repository => {
    const snapshot = {
      addressId: '2',
      recipientName: 'Buyer Name',
      phone: '0900000000',
      addressLine: '1 Main Street',
      ward: 'Ward 1',
      district: 'District 1',
      province: 'HCMC',
      postalCode: '700000',
      country: 'Vietnam',
    };
    const items = [
      { orderItemId: '90d3fa83-266c-491a-b4b3-f0363aead14c', productId: '2c16c3c1-faf1-4787-89f4-840e352ac963', productName: 'Camera', quantity: 1, unitPrice: 80000, lineSubtotal: 80000, imageUrl: 'https://example.invalid/camera.jpg' },
      { orderItemId: 'e73d8727-75b2-45f9-9188-4d14c9e5b3f5', productId: null, productName: 'Strap', quantity: 2, unitPrice: 10000, lineSubtotal: 20000, imageUrl: null },
    ];
    const pool = {
      query: vi.fn(async (_query: string | { text: string }, _params: unknown[]) => ({
        rows: [{
          order_id: '12',
          order_code: 'NX-ORDER-12',
          status: 'PROCESSING',
          payment_status: 'PENDING',
          payment_id: '8',
          payment_method: 'COD',
          shipping_method: 'GHN',
          estimated_delivery_at: new Date('2026-10-31T20:00:00.000Z'),
          created_at: '2026-10-29T00:00:00.000Z',
          subtotal: '100000',
          shipping_fee: '30000',
          total_amount: '130000',
          shipping_address_snapshot: snapshot,
          items,
        }],
      })),
    };
    const repository = new Repository(pool as unknown as Pool);

    await expect(repository.listOrders('1')).resolves.toEqual([expect.objectContaining({
      orderId: '12',
      estimatedDeliveryDate: '2026-10-31T20:00:00.000Z',
      shippingAddress: snapshot,
      items,
    })]);
    expect(pool.query).toHaveBeenCalledTimes(1);
    const [query, params] = pool.query.mock.calls[0]!;
    const sql = typeof query === 'string' ? query : query.text;
    expect(sql).toContain("item.product_name_snapshot");
    expect(sql).toContain("item.line_subtotal");
    expect(sql).toContain('shipment.estimated_delivery_at');
    expect(sql).toMatch(/WHERE o\.buyer_id = \$1::bigint/);
    expect(params).toEqual(['1']);
  });

  it('accepts a complete checkout payload with a valid address, shipping method and payment method', () => {
    expect(createOrderDto.safeParse({
      addressId: '2',
      items: [{ skuId: '8', quantity: 1 }],
      paymentMethod: 'COD',
      shippingMethod: 'GHTK',
    }).success).toBe(true);
  });

  it('rejects duplicate SKU entries and client-supplied prices', () => {
    const duplicated = calculateShippingFeeDto.safeParse({
      addressId: '2',
      items: [{ skuId: '8', quantity: 1 }, { skuId: '8', quantity: 2 }],
      shippingMethod: 'GHN',
    });
    expect(duplicated.success).toBe(false);
    expect(calculateShippingFeeDto.safeParse({
      addressId: '2',
      items: [{ skuId: '8', quantity: 1 }],
      shippingMethod: 'FAST',
    }).success).toBe(false);
    const withPrice = createOrderDto.safeParse({
      addressId: '2',
      items: [{ skuId: '8', quantity: 1, unitPrice: 1 }],
      paymentMethod: 'COD',
      shippingMethod: 'GHN',
    });
    expect(withPrice.success).toBe(false);
  });

  it('calculates the authoritative subtotal and one carrier-specific fee for multiple sellers', async () => {
    const repository = createRepository();
    const service = new CheckoutService(repository);
    const secondSellerItem = { ...item, skuId: '10', sellerId: '10' };
    vi.mocked(repository.getPricedItems).mockResolvedValue([item, secondSellerItem]);
    const repositoryImpl = new CheckoutRepositoryImpl({} as Pool);
    expect(repositoryImpl.calculateShippingFee([item, secondSellerItem], 'GHN')).toBe(30000);
    expect(repositoryImpl.calculateShippingFee([item, secondSellerItem], 'GHTK')).toBe(0);

    const result = await service.calculateShippingFee('1', {
      addressId: '2',
      items: [{ skuId: '8', quantity: 2 }, { skuId: '10', quantity: 2 }],
      shippingMethod: 'GHN',
    });

    expect(result).toEqual({ subtotal: 500000, shippingFee: 30000, totalAmount: 530000, currency: 'VND', shippingMethod: 'GHN' });

    const economical = await service.calculateShippingFee('1', {
      addressId: '2',
      items: [{ skuId: '8', quantity: 2 }, { skuId: '10', quantity: 2 }],
      shippingMethod: 'GHTK',
    });
    expect(economical).toEqual({ subtotal: 500000, shippingFee: 0, totalAmount: 500000, currency: 'VND', shippingMethod: 'GHTK' });
  });

  it('uses the GHN rate for the combined weight and falls back when the GHN quote fails', async () => {
    const repository = createRepository();
    const ghnClient = {
      getAvailableServices: vi.fn(async () => [
        { serviceId: 10001, serviceTypeId: 1, shortName: 'GHN Standard' },
        { serviceId: 53321, serviceTypeId: 2, shortName: 'GHN Express' },
      ]),
      calculateShippingFee: vi.fn(async () => 42000),
    };
    const service = new CheckoutService(repository, undefined, ghnClient as never, 1458);
    const input = {
      addressId: '2',
      items: [{ skuId: '8', quantity: 2 }],
      shippingMethod: 'GHN' as const,
    };

    await expect(service.calculateShippingFee('1', input)).resolves.toMatchObject({
      shippingFee: 42000,
      totalAmount: 292000,
    });

    expect(ghnClient.calculateShippingFee).toHaveBeenCalledWith(expect.objectContaining({
      service_id: 53321,
      weight: 1500,
      to_district_id: 1442,
      to_ward_code: '20308',
    }));

    vi.mocked(ghnClient.calculateShippingFee).mockRejectedValueOnce(new Error('GHN unavailable'));
    const log = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    try {
      await expect(service.calculateShippingFee('1', input)).resolves.toMatchObject({
        shippingFee: 30000,
        totalAmount: 280000,
      });
      expect(log).toHaveBeenCalledWith('[GHN Fee Fallback]', expect.any(Error));
    } finally {
      log.mockRestore();
    }
  });

  it('requires GHN district and ward identifiers before quoting or creating a GHN order', async () => {
    const repository = createRepository();
    vi.mocked(repository.getAddress).mockResolvedValue({
      ...address,
      ghnDistrictId: null,
      ghnWardCode: null,
    });
    const service = new CheckoutService(repository);
    const input = {
      addressId: '2',
      items: [{ skuId: '8', quantity: 1 }],
      shippingMethod: 'GHN' as const,
    };

    await expect(service.calculateShippingFee('1', input)).rejects.toMatchObject({
      status: 400,
      code: 'GHN_RECIPIENT_ADDRESS_INCOMPLETE',
    });
    await expect(service.createOrder('1', 'incomplete-ghn-address', {
      ...input,
      paymentMethod: 'COD',
    })).rejects.toMatchObject({
      status: 400,
      code: 'GHN_RECIPIENT_ADDRESS_INCOMPLETE',
    });
    expect(repository.createOrders).not.toHaveBeenCalled();
  });

  it('quotes GHN fees using the stored district and ward for each selected address', async () => {
    const repository = createRepository();
    vi.mocked(repository.getAddress).mockImplementation(async (_userId, addressId) => ({
      ...address,
      addressId,
      ghnDistrictId: addressId === '2' ? 1451 : 3440,
      ghnWardCode: addressId === '2' ? '20907' : '13004',
    }));
    const ghnClient = {
      getAvailableServices: vi.fn(async () => [{ serviceId: 53321, serviceTypeId: 2 }]),
      calculateShippingFee: vi.fn(async params => params.to_district_id === 1451 ? 42000 : 51000),
    };
    const service = new CheckoutService(repository, undefined, ghnClient as never, 1458);
    const quote = (addressId: string) => service.calculateShippingFee('1', {
      addressId,
      items: [{ skuId: '8', quantity: 1 }],
      shippingMethod: 'GHN',
    });

    await expect(quote('2')).resolves.toMatchObject({ shippingFee: 42000 });
    await expect(quote('3')).resolves.toMatchObject({ shippingFee: 51000 });
    expect(ghnClient.calculateShippingFee).toHaveBeenNthCalledWith(1, expect.objectContaining({
      to_district_id: 1451,
      to_ward_code: '20907',
    }));
    expect(ghnClient.calculateShippingFee).toHaveBeenNthCalledWith(2, expect.objectContaining({
      to_district_id: 3440,
      to_ward_code: '13004',
    }));
  });

  it('rejects unavailable items before creating an order', async () => {
    const repository = createRepository();
    vi.mocked(repository.getPricedItems).mockResolvedValue([]);
    const service = new CheckoutService(repository);
    await expect(service.createOrder('1', 'checkout-key', {
      addressId: '2',
      items: [{ skuId: '8', quantity: 1 }],
      paymentMethod: 'COD',
      shippingMethod: 'GHN',
    })).rejects.toMatchObject({ code: 'CHECKOUT_ITEM_INVALID' });
    expect(repository.createOrders).not.toHaveBeenCalled();
  });

  it('passes the selected shipping method into the persistent order creation', async () => {
    const repository = createRepository();
    const service = new CheckoutService(repository);
    await service.createOrder('1', 'checkout-key', {
      addressId: '2',
      items: [{ skuId: '8', quantity: 1 }],
      paymentMethod: 'COD',
      shippingMethod: 'GHTK',
    });
    expect(repository.createOrders).toHaveBeenCalledWith('1', 'checkout-key', 'COD', 'GHTK', address, [item], 0);
  });

  it('lists persisted orders for the current buyer', async () => {
    const repository = createRepository();
    const service = new CheckoutService(repository);
    await expect(service.listOrders('1')).resolves.toEqual([]);
    expect(repository.listOrders).toHaveBeenCalledWith('1');
  });

  it('exposes completed-purchase eligibility through the Checkout service boundary', async () => {
    const repository = createRepository();
    vi.mocked(repository.hasCompletedPurchase).mockResolvedValue(true);
    const service = new CheckoutService(repository);
    await expect(service.hasCompletedPurchase('1', '29', 'product-uuid')).resolves.toBe(true);
    expect(repository.hasCompletedPurchase).toHaveBeenCalledWith('1', '29', 'product-uuid');
  });

  it('verifies callbacks against the exact raw body before applying the state update', async () => {
    const secret = 'test-payment-callback-secret-32-characters';
    const repository = createRepository();
    const service = new CheckoutService(repository, secret);
    const rawBody = Buffer.from(JSON.stringify({
      eventId: 'event-1',
      paymentId: '11',
      orderId: '10',
      provider: 'VNPAY',
      status: 'SUCCEEDED',
      providerReference: 'tx_123',
    }));
    const input = paymentCallbackDto.parse(JSON.parse(rawBody.toString('utf8')));
    const signature = createHmac('sha256', secret).update(rawBody).digest('hex');
    await service.applyPaymentCallback(input, rawBody, signature);
    expect(repository.applyPaymentCallback).toHaveBeenCalledWith(input);

    await expect(service.applyPaymentCallback(input, rawBody, 'bad-signature'))
      .rejects.toMatchObject({ code: 'PAYMENT_SIGNATURE_INVALID' });
  });
});
