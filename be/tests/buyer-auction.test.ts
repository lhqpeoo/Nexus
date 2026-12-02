import { randomUUID } from 'node:crypto';
import { hash } from 'bcryptjs';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import request from 'supertest';
import { WebSocket } from 'ws';
import { createApp, logger } from '../src/app.js';
import { BuyerAuctionService } from '../src/modules/auction/buyer-auction-service.js';
import { assertBuyerBidEligibility } from '../src/modules/auction/buyer-bid-eligibility.js';
import { BuyerAuctionWebSocketServer } from '../src/modules/auction/buyer-auction-websocket.js';
import type { BuyerAuctionDetail, BuyerAuctionRepository } from '../src/modules/auction/buyer-auction-types.js';
import { AccessTokens } from '../src/shared/tokens.js';
import { AuthService } from '../src/modules/user/services/auth.service.js';
import { MemoryStore } from './memory-store.js';

const origin = 'http://localhost:8443';

beforeEach(() => {
  logger.level = 'silent';
});

async function fixture() {
  const store = new MemoryStore(await hash('buyer-auction-password', 4));
  store.roles = ['BUYER'];
  store.permissions.push('AUCTION.LIST', 'AUCTION.VIEW', 'AUCTION.BID', 'AUCTION.VIEW_BID_HISTORY');
  const auth = new AuthService(store, new AccessTokens('buyer-auction-secret-'.repeat(3)));
  const session = await auth.login('buyer', 'buyer-auction-password', {
    ip: '127.0.0.1', userAgent: 'buyer-auction-test', traceId: 'buyer-auction-test',
  });
  const auctionId = randomUUID();
  const repository: BuyerAuctionRepository = {
    list: vi.fn().mockResolvedValue({
      items: [{
        auction_id: auctionId, auction_code: 'AUC-TEST', product_id: randomUUID(), product_name: 'Camera',
        image_url: null, starting_price: '1000', current_price: '1000',
        bid_increment: '100', start_at: '2026-10-28T00:00:00.000Z',
        end_at: '2026-10-29T00:00:00.000Z', status: 'ACTIVE', bid_count: 0,
      }],
      totalItems: 1, page: 1, pageSize: 12, totalPages: 1,
    }),
    detail: vi.fn().mockResolvedValue({
      auction_id: auctionId, auction_code: 'AUC-TEST', product_id: randomUUID(),
      product_name: 'Camera', sku_id: randomUUID(), seller_name: 'Seller',
      image_url: null, starting_price: '1000', current_price: '1000',
      bid_increment: '100', start_at: '2026-10-28T00:00:00.000Z',
      end_at: '2026-10-29T00:00:00.000Z', status: 'ACTIVE',
      bid_count: 0, final_price: null, winner: null, your_highest_bid: null,
      is_outbid: false, payment_deadline_at: null,
    }),
    bidHistory: vi.fn().mockResolvedValue({
      items: [], totalItems: 0, page: 1, pageSize: 20, totalPages: 0,
    }),
    myAuctions: vi.fn().mockResolvedValue({
      items: [], totalItems: 0, page: 1, pageSize: 12, totalPages: 0,
    }),
    placeBid: vi.fn().mockResolvedValue({
      bid_id: randomUUID(), auction_id: auctionId, bid_amount: '1100',
      current_price: '1100', bid_increment: '100', bid_count: 1,
      end_at: '2026-10-29T00:00:00.000Z', status: 'ACTIVE',
      idempotent_replay: false,
    }),
    settleExpired: vi.fn().mockResolvedValue(0),
  };
  const service = new BuyerAuctionService(repository);
  const realtime = {
    publishAuctionUpdate: vi.fn(),
    refreshSubscribedAuctions: vi.fn(),
    refreshNotificationSubscribers: vi.fn(),
  };
  const app = createApp(auth, {
    origin,
    secure: false,
    buyerAuctions: service,
    buyerAuctionRealtime: realtime,
  });
  const token = `Bearer ${session.accessToken}`;
  const get = (path: string) => request(app).get(`/api/v1${path}`).set('Authorization', token);
  return { app, auth, service, realtime, store, repository, auctionId, get, token };
}

function waitForMessage(socket: WebSocket): Promise<Record<string, unknown>> {
  return new Promise((resolve, reject) => {
    const timeout = setTimeout(() => {
      cleanup();
      reject(new Error('Timed out waiting for WebSocket message'));
    }, 5000);
    const onMessage = (data: Buffer) => {
      cleanup();
      try {
        resolve(JSON.parse(data.toString()) as Record<string, unknown>);
      } catch (error) {
        reject(error);
      }
    };
    const onError = (error: Error) => {
      cleanup();
      reject(error);
    };
    const cleanup = () => {
      clearTimeout(timeout);
      socket.off('message', onMessage);
      socket.off('error', onError);
    };
    socket.once('message', onMessage);
    socket.once('error', onError);
  });
}

describe('Buyer auction APIs', () => {
  it('lists only through the Buyer API and returns a standard envelope', async () => {
    const { get, repository, auctionId } = await fixture();
    const response = await get('/buyer/auctions?status=ACTIVE');
    expect(response.status).toBe(200);
    expect(response.body.data.items[0].auction_id).toBe(auctionId);
    expect(repository.list).toHaveBeenCalledWith('1', {
      page: 1, pageSize: 12, status: 'ACTIVE', q: undefined, productId: undefined,
    });
  });

  it('filters visible auctions by exact product identifier', async () => {
    const { get, repository } = await fixture();
    const productId = randomUUID();
    const response = await get(`/buyer/auctions?productId=${productId}`);
    expect(response.status).toBe(200);
    expect(repository.list).toHaveBeenCalledWith('1', {
      page: 1, pageSize: 12, status: undefined, q: undefined, productId,
    });
  });

  it('enforces Buyer role and endpoint permissions', async () => {
    const { app, get, store, auctionId, token } = await fixture();
    expect((await request(app).get('/api/v1/buyer/auctions')).status).toBe(401);
    store.roles = ['SELLER'];
    expect((await get('/buyer/auctions')).status).toBe(403);
    store.roles = ['BUYER'];
    store.permissions = ['AUTH.LOGIN', 'AUCTION.LIST'];
    expect((await get(`/buyer/auctions/${auctionId}`)).status).toBe(403);
    expect((await request(app).post(`/api/v1/buyer/auctions/${auctionId}/bids`)
      .set('Authorization', token).set('Origin', origin).set('X-Nexus-Request', '1')
      .set('Idempotency-Key', 'buyer-bid-request-001').send({ amount: '1100' })).status).toBe(403);
  });

  it('validates bid payload and idempotency header before calling the repository', async () => {
    const { app, token, auctionId, repository, realtime } = await fixture();
    const post = () => request(app).post(`/api/v1/buyer/auctions/${auctionId}/bids`)
      .set('Authorization', token).set('Origin', origin).set('X-Nexus-Request', '1');
    expect((await post().set('Idempotency-Key', 'short').send({ amount: '1100' })).status).toBe(400);
    expect((await post().set('Idempotency-Key', 'buyer-bid-request-002').send({ amount: '-1' })).status).toBe(400);
    expect(repository.placeBid).not.toHaveBeenCalled();
    const valid = await post().set('Idempotency-Key', 'buyer-bid-request-003').send({ amount: '1100' });
    expect(valid.status).toBe(201);
    expect(valid.body.data).toMatchObject({ bid_amount: '1100', idempotent_replay: false });
    expect(repository.placeBid).toHaveBeenCalledWith(
      '1', auctionId, { amount: '1100', idempotencyKey: 'buyer-bid-request-003' },
      expect.objectContaining({ ip: expect.any(String), traceId: expect.any(String) }),
    );
    expect(realtime.publishAuctionUpdate).toHaveBeenCalledWith(auctionId);
  });

  it.each([
    [true, false, 'Bạn cần ít nhất 42,5 điểm uy tín để đặt giá. Hiện bạn có 30 điểm.'],
    [false, false, 'Tài khoản của bạn hiện không hoạt động nên không thể đặt giá.'],
    [true, true, 'Bạn không thể đặt giá trong phiên đấu giá của chính mình.'],
  ])('returns the specific bid rejection reason (active=%s, owner=%s)', async (active, owner, message) => {
    const { app, token, auctionId, repository, realtime } = await fixture();
    vi.mocked(repository.placeBid).mockImplementationOnce(async () => {
      assertBuyerBidEligibility({
        account_active: active, owns_auction: owner, meets_minimum: false, score: '30.00', minimum: '42.50',
      });
      throw new Error('The bid should have been rejected');
    });

    const response = await request(app).post(`/api/v1/buyer/auctions/${auctionId}/bids`)
      .set('Authorization', token).set('Origin', origin).set('X-Nexus-Request', '1')
      .set('Idempotency-Key', 'bid-eligibility-test').send({ amount: '1100' });

    expect(response.status).toBe(403);
    expect(response.body).toMatchObject({ code: 'BIDDER_NOT_ELIGIBLE', message });
    expect(realtime.publishAuctionUpdate).not.toHaveBeenCalled();
  });

  it('refreshes only outbid and final-extension participants without exposing recipient IDs', async () => {
    const { app, token, auctionId, repository, realtime } = await fixture();
    vi.mocked(repository.placeBid).mockResolvedValueOnce({
      bid_id: randomUUID(),
      auction_id: auctionId,
      bid_amount: '1200',
      current_price: '1200',
      bid_increment: '100',
      bid_count: 3,
      end_at: '2026-10-29T00:05:00.000Z',
      status: 'ACTIVE',
      idempotent_replay: false,
      outbid_user_id: '2',
      extension_limit_user_ids: ['2', '3'],
    });

    const response = await request(app)
      .post(`/api/v1/buyer/auctions/${auctionId}/bids`)
      .set('Authorization', token)
      .set('Origin', origin)
      .set('X-Nexus-Request', '1')
      .set('Idempotency-Key', 'buyer-bid-request-004')
      .send({ amount: '1200' });

    expect(response.status).toBe(201);
    expect(response.body.data).not.toHaveProperty('outbid_user_id');
    expect(response.body.data).not.toHaveProperty('extension_limit_user_ids');
    expect(realtime.publishAuctionUpdate).toHaveBeenCalledWith(auctionId);
    expect(realtime.refreshNotificationSubscribers.mock.calls).toEqual([['2'], ['3']]);
  });

  it('requires the bid-history permission and returns participation results', async () => {
    const { get, repository, auctionId, store } = await fixture();
    const history = await get(`/buyer/auctions/${auctionId}/bids`);
    expect(history.status).toBe(200);
    expect(repository.bidHistory).toHaveBeenCalledWith('1', auctionId, 1, 20);
    const mine = await get('/buyer/my-auctions');
    expect(mine.status).toBe(200);
    expect(repository.myAuctions).toHaveBeenCalled();
    store.permissions = ['AUTH.LOGIN', 'AUCTION.VIEW'];
    expect((await get(`/buyer/auctions/${auctionId}/bids`)).status).toBe(403);
  });

  it('passes the personal auction result filter and pagination to the repository', async () => {
    const { get, repository } = await fixture();
    for (const result of ['ALL', 'WON', 'LOST', 'PENDING_PAYMENT']) {
      expect((await get(`/buyer/my-auctions?result=${result}&q=Camera&page=2`)).status).toBe(200);
      expect(repository.myAuctions).toHaveBeenLastCalledWith('1', expect.objectContaining({
        result, q: 'Camera', page: 2, pageSize: 12,
      }));
    }
    expect((await get('/buyer/my-auctions?result=ACTIVE')).status).toBe(400);
  });

  it('sends backend-confirmed room updates to every subscribed Buyer', async () => {
    const { app, auth, service, token, auctionId, repository } = await fixture();
    const realtime = new BuyerAuctionWebSocketServer(auth, service, origin, vi.fn());
    const server = app.listen(0);
    realtime.attach(server);
    let socket: WebSocket | undefined;
    let secondSocket: WebSocket | undefined;
    try {
      await new Promise<void>(resolve => server.once('listening', resolve));
      const address = server.address();
      if (!address || typeof address === 'string') throw new Error('Expected TCP test server');
      socket = new WebSocket(`ws://127.0.0.1:${address.port}/api/v1/buyer/auctions/stream`, {
        headers: { Origin: origin },
      });
      await new Promise<void>((resolve, reject) => {
        socket?.once('open', resolve);
        socket?.once('error', reject);
      });
      const initialMessage = waitForMessage(socket);
      socket.send(JSON.stringify({
        type: 'subscribe',
        auctionId,
        accessToken: token.replace(/^Bearer\s+/i, ''),
      }));
      const initial = await initialMessage;
      expect(initial.type).toBe('auction:update');
      expect((initial.auction as { auction_id: string }).auction_id).toBe(auctionId);
      expect(repository.detail).toHaveBeenCalledTimes(2);

      secondSocket = new WebSocket(`ws://127.0.0.1:${address.port}/api/v1/buyer/auctions/stream`, {
        headers: { Origin: origin },
      });
      await new Promise<void>((resolve, reject) => {
        secondSocket?.once('open', resolve);
        secondSocket?.once('error', reject);
      });
      const secondInitialMessage = waitForMessage(secondSocket);
      secondSocket.send(JSON.stringify({
        type: 'subscribe',
        auctionId,
        accessToken: token.replace(/^Bearer\s+/i, ''),
      }));
      const secondInitial = await secondInitialMessage;
      expect(secondInitial.type).toBe('auction:update');
      expect(repository.detail).toHaveBeenCalledTimes(4);

      repository.detail.mockResolvedValue({
        auction_id: auctionId,
        auction_code: 'AUC-TEST',
        product_id: randomUUID(),
        product_name: 'Camera',
        sku_id: randomUUID(),
        seller_name: 'Seller',
        image_url: null,
        starting_price: '1000',
        current_price: '1100',
        bid_increment: '100',
        start_at: '2026-10-28T00:00:00.000Z',
        end_at: '2026-10-29T00:05:00.000Z',
        status: 'ACTIVE',
        bid_count: 1,
        final_price: null,
        winner: null,
        your_highest_bid: '1100',
        is_outbid: true,
        payment_deadline_at: null,
      });
      const updateMessage = waitForMessage(socket);
      const secondUpdateMessage = waitForMessage(secondSocket);
      realtime.publishAuctionUpdate(auctionId);
      const [update, secondUpdate] = await Promise.all([updateMessage, secondUpdateMessage]);
      const expectedSnapshot = {
        current_price: '1100',
        bid_count: 1,
        end_at: '2026-10-29T00:05:00.000Z',
        your_highest_bid: '1100',
        is_outbid: true,
      };
      expect(update.type).toBe('auction:update');
      expect(update.auction).toMatchObject(expectedSnapshot);
      expect(secondUpdate.type).toBe('auction:update');
      expect(secondUpdate.auction).toMatchObject(expectedSnapshot);
    } finally {
      socket?.close();
      secondSocket?.close();
      realtime.close();
      await new Promise<void>((resolve, reject) => {
        server.close(error => error ? reject(error) : resolve());
      });
    }
  });

  it('loads the latest snapshot after joining the room when a bid lands during subscription setup', async () => {
    const { app, auth, service, token, auctionId, repository } = await fixture();
    const realtime = new BuyerAuctionWebSocketServer(auth, service, origin, vi.fn());
    const server = app.listen(0);
    realtime.attach(server);
    let socket: WebSocket | undefined;
    try {
      await new Promise<void>(resolve => server.once('listening', resolve));
      const address = server.address();
      if (!address || typeof address === 'string') throw new Error('Expected TCP test server');

      socket = new WebSocket(`ws://127.0.0.1:${address.port}/api/v1/buyer/auctions/stream`, {
        headers: { Origin: origin },
      });
      await new Promise<void>((resolve, reject) => {
        socket?.once('open', resolve);
        socket?.once('error', reject);
      });

      let releaseInitialLookup: (detail: BuyerAuctionDetail | null) => void = () => {};
      repository.detail
        .mockImplementationOnce(() => new Promise(resolve => { releaseInitialLookup = resolve; }))
        .mockResolvedValueOnce({
          auction_id: auctionId,
          auction_code: 'AUC-TEST',
          product_id: randomUUID(),
          product_name: 'Camera',
          sku_id: randomUUID(),
          seller_name: 'Seller',
          image_url: null,
          starting_price: '1000',
          current_price: '1100',
          bid_increment: '100',
          start_at: '2026-10-28T00:00:00.000Z',
          end_at: '2026-10-29T00:00:00.000Z',
          status: 'ACTIVE',
          bid_count: 1,
          final_price: null,
          winner: null,
          your_highest_bid: '1100',
          is_outbid: true,
          payment_deadline_at: null,
        });

      const initialMessage = waitForMessage(socket);
      socket.send(JSON.stringify({
        type: 'subscribe',
        auctionId,
        accessToken: token.replace(/^Bearer\s+/i, ''),
      }));
      await vi.waitFor(() => expect(repository.detail).toHaveBeenCalledTimes(1));

      realtime.publishAuctionUpdate(auctionId);
      releaseInitialLookup({
        auction_id: auctionId,
        auction_code: 'AUC-TEST',
        product_id: randomUUID(),
        product_name: 'Camera',
        sku_id: randomUUID(),
        seller_name: 'Seller',
        image_url: null,
        starting_price: '1000',
        current_price: '1000',
        bid_increment: '100',
        start_at: '2026-10-28T00:00:00.000Z',
        end_at: '2026-10-29T00:00:00.000Z',
        status: 'ACTIVE',
        bid_count: 0,
        final_price: null,
        winner: null,
        your_highest_bid: null,
        is_outbid: false,
        payment_deadline_at: null,
      });

      const initial = await initialMessage;
      expect(initial.type).toBe('auction:update');
      expect(initial.auction).toMatchObject({ current_price: '1100', bid_count: 1 });
      expect(repository.detail).toHaveBeenCalledTimes(2);
    } finally {
      socket?.close();
      realtime.close();
      await new Promise<void>((resolve, reject) => {
        server.close(error => error ? reject(error) : resolve());
      });
    }
  });

  it('rejects a WebSocket subscription without Buyer auction-view permission', async () => {
    const { app, auth, service, store, token, auctionId } = await fixture();
    store.permissions = ['AUTH.LOGIN'];
    const realtime = new BuyerAuctionWebSocketServer(auth, service, origin, vi.fn());
    const server = app.listen(0);
    realtime.attach(server);
    let socket: WebSocket | undefined;
    try {
      await new Promise<void>(resolve => server.once('listening', resolve));
      const address = server.address();
      if (!address || typeof address === 'string') throw new Error('Expected TCP test server');
      socket = new WebSocket(`ws://127.0.0.1:${address.port}/api/v1/buyer/auctions/stream`, {
        headers: { Origin: origin },
      });
      await new Promise<void>((resolve, reject) => {
        socket?.once('open', resolve);
        socket?.once('error', reject);
      });
      const errorMessage = waitForMessage(socket);
      socket.send(JSON.stringify({
        type: 'subscribe',
        auctionId,
        accessToken: token.replace(/^Bearer\s+/i, ''),
      }));
      expect(await errorMessage).toMatchObject({
        type: 'error',
        statusCode: 403,
        code: 'AUCTION_FORBIDDEN',
      });
    } finally {
      socket?.close();
      realtime.close();
      await new Promise<void>((resolve, reject) => {
        server.close(error => error ? reject(error) : resolve());
      });
    }
  });

  it('refreshes the authenticated Buyer notification stream without exposing notification data', async () => {
    const { app, auth, service, token } = await fixture();
    const realtime = new BuyerAuctionWebSocketServer(auth, service, origin, vi.fn());
    const server = app.listen(0);
    realtime.attach(server);
    let socket: WebSocket | undefined;
    try {
      await new Promise<void>(resolve => server.once('listening', resolve));
      const address = server.address();
      if (!address || typeof address === 'string') throw new Error('Expected TCP test server');
      socket = new WebSocket(`ws://127.0.0.1:${address.port}/api/v1/buyer/auctions/stream`, {
        headers: { Origin: origin },
      });
      await new Promise<void>((resolve, reject) => {
        socket?.once('open', resolve);
        socket?.once('error', reject);
      });
      const initialMessage = waitForMessage(socket);
      socket.send(JSON.stringify({
        type: 'notifications:subscribe',
        accessToken: token.replace(/^Bearer\s+/i, ''),
      }));
      expect(await initialMessage).toEqual({ type: 'notification:refresh' });

      const updateMessage = waitForMessage(socket);
      realtime.refreshNotificationSubscribers();
      expect(await updateMessage).toEqual({ type: 'notification:refresh' });
    } finally {
      socket?.close();
      realtime.close();
      await new Promise<void>((resolve, reject) => {
        server.close(error => error ? reject(error) : resolve());
      });
    }
  });
});
