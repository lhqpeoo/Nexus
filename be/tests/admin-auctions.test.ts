import { hash } from 'bcryptjs';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import request from 'supertest';
import { createApp, logger } from '../src/app.js';
import { AdminService } from '../src/modules/admin/admin-service.js';
import type { AdminRepository } from '../src/modules/admin/admin-types.js';
import { AccessTokens } from '../src/shared/tokens.js';
import { AuthService } from '../src/modules/user/services/auth.service.js';
import { MemoryStore } from './memory-store.js';

const origin = 'http://localhost:8443';

beforeEach(() => {
  logger.level = 'silent';
});

async function fixture(role: 'ADMIN' | 'SUPPORT' | 'BUYER' = 'ADMIN') {
  const store = new MemoryStore(await hash('admin-auction-password', 4));
  store.roles = [role];
  store.permissions.push('AUCTION.LIST', 'AUCTION.VIEW', 'AUCTION.ADMIN_CANCEL');
  const auth = new AuthService(store, new AccessTokens('admin-auction-secret-'.repeat(3)));
  const session = await auth.login('buyer', 'admin-auction-password', {
    ip: '127.0.0.1',
    userAgent: 'admin-auction-test',
    traceId: 'admin-auction-test',
  });
  const auctionId = 'c0101174-b1c6-4c9f-b898-9fe428bb1b40';
  const repository = {
    listAuctions: vi.fn().mockResolvedValue({
      summary: { totalAuctions: 1, activeCount: 1, scheduledCount: 0, settledCount: 0, cancelledCount: 0, totalBids: 0 },
      items: [],
      totalItems: 0,
      page: 1,
      pageSize: 20,
    }),
    getAuctionDetail: vi.fn().mockResolvedValue({
      auction_id: auctionId,
      auction_code: 'AUC-TEST',
      product_id: 'p-1',
      product_name: 'Camera',
      sku_id: 'sku-1',
      sku_code: 'SKU-1',
      image_url: null,
      starting_price: '1000',
      current_price: '1000',
      bid_increment: '100',
      reserve_price: null,
      final_price: null,
      start_at: '2026-10-28T00:00:00.000Z',
      end_at: '2026-10-29T00:00:00.000Z',
      original_end_at: '2026-10-29T00:00:00.000Z',
      visibility: 'PUBLIC',
      status: 'ACTIVE',
      cancellation_reason: null,
      settled_at: null,
      extension_count: 0,
      max_extension_count: 10,
      bid_count: 0,
      created_at: '2026-10-27T00:00:00.000Z',
      updated_at: '2026-10-27T00:00:00.000Z',
      recent_bids: [{
        bid_id: 'bid-1',
        bidder_name: 'Nguyễn An',
        bid_amount: '1100',
        status: 'VALID',
        placed_at: '2026-10-28T00:00:00.000Z',
      }],
      status_history: [],
    }),
    listAuctionBidHistory: vi.fn().mockResolvedValue({
      items: [{
        bid_id: 'bid-1',
        bidder_name: 'Nguyễn An',
        bid_amount: '1100',
        status: 'VALID',
        placed_at: '2026-10-28T00:00:00.000Z',
      }],
      totalItems: 1,
      page: 1,
      pageSize: 20,
      totalPages: 1,
    }),
    cancelAuction: vi.fn().mockResolvedValue(undefined),
  };
  const service = new AdminService(repository as unknown as AdminRepository);
  const realtime = { publishUpdate: vi.fn() };
  service.setRealtimePublisher(realtime);
  const app = createApp(auth, { origin, secure: false, admin: service });
  const token = `Bearer ${session.accessToken}`;
  const get = (path: string) => request(app).get(`/api/v1${path}`).set('Authorization', token);
  const post = (path: string) => request(app).post(`/api/v1${path}`)
    .set('Authorization', token)
    .set('Origin', origin)
    .set('X-Nexus-Request', '1');
  return { app, store, repository, realtime, auctionId, get, post };
}

describe('Admin auction management', () => {
  it('requires Admin role and AUCTION.LIST to list auctions', async () => {
    const { get, store, repository } = await fixture();
    expect((await get('/admin/auctions')).status).toBe(200);
    store.permissions = ['AUTH.LOGIN', 'AUCTION.VIEW'];
    expect((await get('/admin/auctions')).status).toBe(403);
    expect(repository.listAuctions).toHaveBeenCalledTimes(1);
    const buyer = await fixture('BUYER');
    expect((await buyer.get('/admin/auctions')).status).toBe(403);
  });

  it('requires AUCTION.VIEW and returns auction details', async () => {
    const { get, store, repository, auctionId } = await fixture();
    const response = await get(`/admin/auctions/${auctionId}`);
    expect(response.status).toBe(200);
    expect(response.body.auction_id).toBe(auctionId);
    expect(response.body.recent_bids[0]).toMatchObject({
      bidder_name: 'Nguyễn An',
      bid_amount: '1100',
      status: 'VALID',
    });
    expect(repository.getAuctionDetail).toHaveBeenCalledWith(auctionId);
    store.permissions = ['AUTH.LOGIN', 'AUCTION.LIST'];
    expect((await get(`/admin/auctions/${auctionId}`)).status).toBe(403);
  });

  it('allows Support only the auction reads granted by its individual permissions', async () => {
    const { get, post, store, repository, auctionId } = await fixture('SUPPORT');
    store.permissions = ['AUTH.LOGIN', 'AUCTION.LIST', 'AUCTION.VIEW', 'AUCTION.VIEW_BID_HISTORY', 'AUCTION.ADMIN_CANCEL'];

    expect((await get('/admin/auctions')).status).toBe(200);
    const detail = await get(`/admin/auctions/${auctionId}`);
    expect(detail.status).toBe(200);
    expect(detail.body.recent_bids).toEqual([]);
    expect(detail.body.status_history).toEqual([]);
    expect((await get(`/admin/auctions/${auctionId}/bids`)).status).toBe(200);
    expect((await get(`/admin/auctions/${auctionId}/bids?page=2&pageSize=10`)).status).toBe(200);
    expect(repository.listAuctionBidHistory).toHaveBeenCalledWith(auctionId, 1, 20);
    expect(repository.listAuctionBidHistory).toHaveBeenLastCalledWith(auctionId, 2, 10);
    expect((await post(`/admin/auctions/${auctionId}/cancel`).send({})).status).toBe(403);
    expect(repository.cancelAuction).not.toHaveBeenCalled();

    store.permissions = ['AUTH.LOGIN', 'AUCTION.LIST', 'AUCTION.VIEW'];
    expect((await get(`/admin/auctions/${auctionId}/bids`)).status).toBe(403);
    store.permissions = ['AUTH.LOGIN', 'AUCTION.LIST', 'AUCTION.VIEW_BID_HISTORY'];
    expect((await get(`/admin/auctions/${auctionId}`)).status).toBe(403);
  });

  it('requires AUCTION.ADMIN_CANCEL and publishes the existing Admin realtime update', async () => {
    const { post, store, repository, realtime, auctionId } = await fixture();
    const response = await post(`/admin/auctions/${auctionId}/cancel`).send({});
    expect(response.status).toBe(200);
    expect(repository.cancelAuction).toHaveBeenCalledWith('1', auctionId, expect.objectContaining({
      traceId: expect.any(String),
    }));
    expect(realtime.publishUpdate).toHaveBeenCalledWith(
      ['auctions', 'dashboard', 'audit_logs', 'event_logs'],
      expect.any(String),
    );
    store.permissions = ['AUTH.LOGIN', 'AUCTION.LIST', 'AUCTION.VIEW'];
    expect((await post(`/admin/auctions/${auctionId}/cancel`).send({})).status).toBe(403);
    expect(repository.cancelAuction).toHaveBeenCalledTimes(1);
  });
});
