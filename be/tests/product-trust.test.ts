import { hash } from 'bcryptjs';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import request from 'supertest';
import { createApp, logger } from '../src/app.js';
import { ProductTrustService } from '../src/modules/catalog/product-trust-service.js';
import type { ProductTrustRepository } from '../src/modules/catalog/product-trust-types.js';
import { CheckoutService } from '../src/modules/checkout/checkout-service.js';
import type { CheckoutRepository } from '../src/modules/checkout/checkout-types.js';
import { AuthService } from '../src/modules/user/services/auth.service.js';
import { AccessTokens } from '../src/shared/tokens.js';
import { MemoryStore } from './memory-store.js';

const origin = 'http://localhost:8443';
const productId = 'c4ca4238-a0b9-4efb-9e7c-5f2d4445ca31';
const meta = { ip: '127.0.0.1', userAgent: 'trust-test', traceId: 'trust-test' };

beforeEach(() => {
  logger.level = 'silent';
});

async function fixture() {
  const store = new MemoryStore(await hash('product-trust-password', 4));
  store.roles = ['BUYER'];
  store.permissions.push('PRODUCT.REVIEW.CREATE', 'AUCTION.LIST');
  const auth = new AuthService(store, new AccessTokens('product-trust-secret-'.repeat(3)));
  const session = await auth.login('buyer', 'product-trust-password', {
    ip: meta.ip, userAgent: meta.userAgent, traceId: meta.traceId,
  });

  const repository: ProductTrustRepository = {
    productExists: vi.fn().mockResolvedValue(true),
    listReviews: vi.fn().mockResolvedValue({
      items: [{ reviewId: '4', reviewerName: 'B***', rating: 5, reviewText: 'Tốt', createdAt: '2026-10-01T00:00:00.000Z' }],
      totalItems: 1, averageRating: 5, page: 1, pageSize: 10, totalPages: 1,
    }),
    createReview: vi.fn().mockResolvedValue({
      reviewId: '4', reviewerName: 'Bạn', rating: 5, reviewText: 'Tốt', createdAt: '2026-10-01T00:00:00.000Z',
    }),
    listVerifications: vi.fn().mockResolvedValue([]),
    createVerification: vi.fn().mockResolvedValue({
      verificationId: '5', issuingOrganization: 'NEXUS Lab', certificateNumber: 'CERT-1',
      result: 'AUTHENTIC', inspectedAt: '2026-10-01T00:00:00.000Z', documentUrl: 'https://docs.example.test/cert',
      createdAt: '2026-10-01T00:00:00.000Z', updatedAt: '2026-10-01T00:00:00.000Z',
    }),
    updateVerification: vi.fn().mockResolvedValue(null),
  };
  const checkoutRepository: CheckoutRepository = {
    listAddresses: vi.fn(async () => []),
    createAddress: vi.fn(),
    updateAddress: vi.fn(),
    deleteAddress: vi.fn(),
    getPricedItems: vi.fn(),
    getAddress: vi.fn(),
    calculateShippingFee: vi.fn(),
    findOrdersByIdempotencyKey: vi.fn(),
    createOrders: vi.fn(),
    getOrder: vi.fn(),
    listOrders: vi.fn(),
    listOrderPage: vi.fn(),
    hasCompletedPurchase: vi.fn().mockResolvedValue(true),
    confirmReceipt: vi.fn(),
    applyPaymentCallback: vi.fn(),
  };
  const checkout = new CheckoutService(checkoutRepository);
  const trust = new ProductTrustService(repository, checkout);
  const app = createApp(auth, { origin, secure: false, productTrust: trust });
  const token = `Bearer ${session.accessToken}`;
  const get = (path: string) => request(app).get(`/api/v1${path}`).set('Authorization', token);
  const post = (path: string) => request(app).post(`/api/v1${path}`)
    .set('Authorization', token).set('Origin', origin).set('X-Nexus-Request', '1');
  return { app, store, repository, checkoutRepository, get, post, token };
}

describe('Product review and verification APIs', () => {
  it('exposes real review summary and verification records publicly', async () => {
    const { app, repository } = await fixture();
    const reviews = await request(app).get(`/api/v1/products/${productId}/reviews`);
    const verifications = await request(app).get(`/api/v1/products/${productId}/verifications`);
    expect(reviews.status).toBe(200);
    expect(reviews.body.data).toMatchObject({ averageRating: 5, totalItems: 1 });
    expect(verifications.status).toBe(200);
    expect(repository.listVerifications).toHaveBeenCalledWith(productId);
  });

  it('creates a Buyer review only after a completed purchase has been verified', async () => {
    const { post, repository, checkoutRepository } = await fixture();
    const response = await post(`/products/${productId}/reviews`).send({
      orderId: '29', rating: 5, reviewText: 'Sản phẩm đúng mô tả.',
    });
    expect(response.status).toBe(201);
    expect(checkoutRepository.hasCompletedPurchase).toHaveBeenCalledWith('1', '29', productId);
    expect(repository.createReview).toHaveBeenCalledWith(expect.objectContaining({
      productId, buyerId: '1', orderId: '29', rating: 5,
      meta: expect.objectContaining({ ip: expect.any(String) }),
    }));
  });

  it('rejects reviews without completed-order eligibility and invalid ratings', async () => {
    const { post, checkoutRepository, repository } = await fixture();
    vi.mocked(checkoutRepository.hasCompletedPurchase).mockResolvedValue(false);
    const denied = await post(`/products/${productId}/reviews`).send({ orderId: '29', rating: 4 });
    expect(denied.status).toBe(403);
    expect(repository.createReview).not.toHaveBeenCalled();
    expect((await post(`/products/${productId}/reviews`).send({ orderId: '29', rating: 6 })).status).toBe(400);
  });

  it('allows Support/Admin verification management only with its dedicated permission', async () => {
    const { app, post, store, repository, token } = await fixture();
    store.roles = ['SUPPORT'];
    store.permissions.push('PRODUCT.VERIFICATION.MANAGE');
    const response = await post(`/support/products/${productId}/verifications`).send({
      issuingOrganization: 'NEXUS Lab',
      certificateNumber: 'CERT-1',
      result: 'AUTHENTIC',
      inspectedAt: '2026-10-01T00:00:00.000Z',
      documentUrl: 'https://docs.example.test/cert',
    });
    expect(response.status).toBe(201);
    expect(repository.createVerification).toHaveBeenCalledWith(expect.objectContaining({
      productId, actorId: '1', result: 'AUTHENTIC',
    }));

    store.roles = ['BUYER'];
    store.permissions.push('PRODUCT.VERIFICATION.MANAGE');
    expect((await request(app).post(`/api/v1/support/products/${productId}/verifications`)
      .set('Authorization', token).set('Origin', origin).set('X-Nexus-Request', '1')
      .send({
        issuingOrganization: 'NEXUS Lab', certificateNumber: 'CERT-1', result: 'AUTHENTIC',
        inspectedAt: '2026-10-01T00:00:00.000Z', documentUrl: 'https://docs.example.test/cert',
      })).status).toBe(403);
  });
});
