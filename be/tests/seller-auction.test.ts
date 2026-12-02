import { randomUUID } from 'node:crypto';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { hash } from 'bcryptjs';
import request from 'supertest';
import { MemoryStore } from './memory-store.js';
import { AuthService } from '../src/modules/user/services/auth.service.js';
import { AccessTokens } from '../src/shared/tokens.js';
import { createApp, logger } from '../src/app.js';
import { SellerAuctionService } from '../src/modules/auction/seller-auction-service.js';
import type { SellerAuctionRepository } from '../src/modules/auction/seller-auction-types.js';
import { AppError } from '../src/shared/errors.js';

const origin = 'http://localhost:8443';
const meta = { ip: '127.0.0.1', userAgent: 'seller-auction-test', traceId: 'seller-auction-test' };

beforeEach(() => {
  logger.level = 'silent';
});

async function fixture() {
  const store = new MemoryStore(await hash('auction-test-password', 4));
  store.roles = ['SELLER'];
  store.permissions.push('AUCTION.LIST', 'AUCTION.VIEW', 'AUCTION.CANCEL');
  const auth = new AuthService(store, new AccessTokens('seller-auction-secret-'.repeat(3)));
  const session = await auth.login('buyer', 'auction-test-password', meta);

  const auctionUuid = randomUUID();
  const productUuid = randomUUID();
  const skuUuid = randomUUID();
  const context = {now:new Date().toISOString(),reputation:'50',activeCount:0,active:true,config:{
    FEATURE_AUCTION_ENABLED:'true',PRODUCT_AUCTION_ENABLED:'true',FEATURE_REPUTATION_ENFORCEMENT:'true',
    MIN_REPUTATION_TO_SELL:'50',MAX_ACTIVE_AUCTIONS_PER_SELLER:'5',AUCTION_MIN_DURATION_MINUTES:'60',AUCTION_MAX_DURATION_HOURS:'168',DEFAULT_BID_INCREMENT:'10',
  }};

  const repo: SellerAuctionRepository = {
    createOptions:vi.fn().mockImplementation(async()=>({context,items:[{productId:productUuid,productName:'Sản phẩm thật',skus:[{skuId:skuUuid,skuCode:'TEST',label:'Tiêu chuẩn',price:'100000',availableQuantity:1}]}],page:1,totalPages:1})),
    listBySeller: vi.fn().mockResolvedValue({
      items: [
        {
          auction_id: auctionUuid,
          auction_code: 'AUC-2026-0001',
          product_name: 'Đồng hồ cơ Seiko Presage',
          starting_price: '2500000',
          current_price: '3100000',
          start_at: '2026-10-27T08:00:00.000Z',
          end_at: '2026-10-30T08:00:00.000Z',
          status: 'ACTIVE',
        },
      ],
      totalItems: 1,
      page: 1,
      pageSize: 12,
      totalPages: 1,
    }),
    findDetailBySeller: vi.fn().mockResolvedValue({
      auction_id: auctionUuid,
      auction_code: 'AUC-2026-0001',
      product_id: productUuid,
      product_name: 'Đồng hồ cơ Seiko Presage',
      sku_id: skuUuid,
      sku_code: 'SKU-SEIKO-01',
      image_url: 'https://res.cloudinary.com/demo/image/upload/sample.jpg',
      starting_price: '2500000',
      current_price: '3100000',
      bid_increment: '100000',
      reserve_price: '3500000',
      final_price: null,
      start_at: '2026-10-27T08:00:00.000Z',
      end_at: '2026-10-30T08:00:00.000Z',
      original_end_at: '2026-10-30T08:00:00.000Z',
      visibility: 'PUBLIC',
      status: 'ACTIVE',
      cancellation_reason: null,
      settled_at: null,
      extension_count: 0,
      max_extension_count: 10,
      bid_count: 2,
      created_at: '2026-10-27T07:00:00.000Z',
      updated_at: '2026-10-27T08:30:00.000Z',
      recent_bids: [],
      status_history: [],
    }),
    createBySeller: vi.fn().mockImplementation(async(_seller,_input,_meta,validate)=>{validate(context);return {
      auction_id: auctionUuid,
      auction_code: 'AUC-2026-0001',
      product_name: 'Đồng hồ cơ Seiko Presage',
      starting_price: '2500000',
      current_price: '2500000',
      start_at: '2026-10-27T08:00:00.000Z',
      end_at: '2026-10-30T08:00:00.000Z',
      status: 'DRAFT',
    };}),
    updateBySeller: vi.fn().mockResolvedValue({
      auction_id: auctionUuid,
      auction_code: 'AUC-2026-0001',
      product_name: 'Đồng hồ cơ Seiko Presage',
      starting_price: '2800000',
      current_price: '2800000',
      start_at: '2026-10-27T08:00:00.000Z',
      end_at: '2026-10-30T08:00:00.000Z',
      status: 'DRAFT',
    }),
    cancelBySeller: vi.fn().mockResolvedValue({
      auction_id: auctionUuid,
      auction_code: 'AUC-2026-0001',
      old_status: 'ACTIVE',
      status: 'CANCELLED',
      cancellation_reason: 'Hết hàng đột xuất trong kho.',
      cancelled_at: '2026-10-27T09:00:00.000Z',
    }),
  };

  const service = new SellerAuctionService(repo);
  const app = createApp(auth, { origin, secure: false, sellerAuctions: service });

  const get = (path: string) =>
    request(app)
      .get('/api/v1' + path)
      .set('Authorization', `Bearer ${session.accessToken}`);

  const put = (path: string) =>
    request(app)
      .put('/api/v1' + path)
      .set('Authorization', `Bearer ${session.accessToken}`)
      .set('Origin', origin)
      .set('X-Nexus-Request', '1');

  return { app, get, put, store, session, repo, auctionUuid,context,service,productUuid,skuUuid };
}

describe('Seller Auction RESTful APIs (list, detail, cancel)', () => {
  it('enforces F12 optimization on GET /api/v1/seller/auctions (exact 8 card fields + UUID)', async () => {
    const { get, repo, session, auctionUuid } = await fixture();
    const res = await get('/seller/auctions?page=1&limit=10&status=ACTIVE&q=Seiko');

    expect(res.status).toBe(200);
    expect(repo.listBySeller).toHaveBeenCalledWith(session.user.id, {
      page: 1,
      pageSize: 10,
      status: 'ACTIVE',
      q: 'Seiko',
    });

    const item = res.body.data.items[0];
    expect(Object.keys(item).sort()).toEqual(
      [
        'auction_id',
        'auction_code',
        'product_name',
        'starting_price',
        'current_price',
        'start_at',
        'end_at',
        'status',
      ].sort()
    );
    expect(item.auction_id).toBe(auctionUuid);
  });

  it('requires SELLER role and specific AUCTION.* permissions', async () => {
    const { app, get, put, store, auctionUuid } = await fixture();

    expect((await request(app).get('/api/v1/seller/auctions')).status).toBe(401);

    store.roles = ['BUYER'];
    expect((await get('/seller/auctions')).status).toBe(403);

    store.roles = ['SELLER'];
    store.permissions = ['AUTH.LOGIN', 'AUCTION.LIST'];
    expect((await get(`/auctions/${auctionUuid}`)).status).toBe(403);
    expect((await put(`/auctions/${auctionUuid}/cancel`).send({ reason: 'Lý do hủy hợp lệ' })).status).toBe(403);
  });

  it('fetches auction detail and cancels auction with validation & CSRF protection', async () => {
    const { app, get, put, repo, session, auctionUuid } = await fixture();

    const detailRes = await get(`/auctions/${auctionUuid}`);
    expect(detailRes.status).toBe(200);
    expect(detailRes.body.data.auction_id).toBe(auctionUuid);
    expect(repo.findDetailBySeller).toHaveBeenCalledWith(session.user.id, auctionUuid);

    // Invalid ID format -> 400
    expect((await get('/auctions/not-a-valid-id!!')).status).toBe(400);

    // Missing CSRF header on PUT -> 403
    expect(
      (
        await request(app)
          .put(`/api/v1/auctions/${auctionUuid}/cancel`)
          .set('Authorization', `Bearer ${session.accessToken}`)
          .set('Origin', 'https://evil.example')
          .send({ reason: 'Hủy phiên đấu giá' })
      ).status
    ).toBe(403);

    // Cancel success
    const cancelRes = await put(`/auctions/${auctionUuid}/cancel`).send({
      reason: 'Hết hàng đột xuất trong kho.',
    });
    expect(cancelRes.status).toBe(200);
    expect(cancelRes.body.data.status).toBe('CANCELLED');
    expect(repo.cancelBySeller).toHaveBeenCalledWith(
      session.user.id,
      auctionUuid,
      'Hết hàng đột xuất trong kho.',
      expect.objectContaining({ ip: expect.any(String) })
    );
  });

  it('returns 404 when auction does not belong to seller and hides raw SQL errors on 503', async () => {
    const { get, repo, auctionUuid } = await fixture();

    vi.mocked(repo.findDetailBySeller).mockResolvedValueOnce(null);
    const notFound = await get(`/auctions/${auctionUuid}`);
    expect(notFound.status).toBe(404);
    expect(notFound.body.code).toBe('AUCTION_NOT_FOUND');

    vi.mocked(repo.listBySeller).mockRejectedValueOnce(new Error('SELECT * FROM secret_table failed'));
    const failed = await get('/seller/auctions');
    expect(failed.status).toBe(503);
    expect(JSON.stringify(failed.body)).not.toContain('secret_table');

    vi.mocked(repo.cancelBySeller).mockRejectedValueOnce(
      new AppError(409, 'AUCTION_ALREADY_CANCELLED', 'Phiên đấu giá này đã được hủy trước đó.')
    );
  });
});

describe('Auction Create validation and API contracts',()=>{
  const input=()=>({product_id:randomUUID(),sku_id:randomUUID(),starting_price:'100000',bid_increment:'10',reserve_price:'120000',
    start_at:new Date(Date.now()+3600000).toISOString(),end_at:new Date(Date.now()+7200000).toISOString(),status:'SCHEDULED' as const});
  it('creates through the authenticated seller, preserves UUID/card contract and accepts the exact minimum duration',async()=>{
    const {app,store,session,repo,productUuid,skuUuid}=await fixture();store.permissions.push('AUCTION.CREATE');
    const body={...input(),product_id:productUuid,sku_id:skuUuid};
    const result=await request(app).post('/api/v1/seller/auctions').auth(session.accessToken,{type:'bearer'}).set('Origin',origin).set('X-Nexus-Request','1').send(body);
    expect(result.status).toBe(201);expect(result.body.data.auction_id).toMatch(/^[0-9a-f-]{36}$/);
    expect(Object.keys(result.body.data)).toHaveLength(8);expect(repo.createBySeller).toHaveBeenCalledWith(session.user.id,expect.objectContaining(body),expect.any(Object),expect.any(Function));
  });
  it('returns only public eligible product/SKU UUIDs and policy, not internal context',async()=>{
    const {get,store}=await fixture();store.permissions.push('AUCTION.CREATE');
    const result=await get('/seller/auctions/create-options?q=abc&page=1');
    expect(result.status).toBe(200);expect(result.body.data.items[0].skus[0].skuId).toMatch(/^[0-9a-f-]{36}$/);
    expect(result.body.data).not.toHaveProperty('context');expect(result.body.data.policy.minIncrement).toBe(10);
  });
  it('requires create permission, SELLER and CSRF protection',async()=>{
    const {app,get,store,session}=await fixture();
    expect((await get('/seller/auctions/create-options')).status).toBe(403);
    store.permissions.push('AUCTION.CREATE');store.roles=['BUYER'];expect((await get('/seller/auctions/create-options')).status).toBe(403);
    expect((await request(app).post('/api/v1/seller/auctions').auth(session.accessToken,{type:'bearer'}).send(input())).status).toBe(403);
  });
  it.each(['price','increment','reserve','date','duration','status','sku','unknown'])('rejects malformed %s input with field errors instead of an uncaught exception',async kind=>{
    const {app,store,session}=await fixture();store.permissions.push('AUCTION.CREATE');const body:Record<string,unknown>=input();
    if(kind==='price')body.starting_price='abc';if(kind==='increment')body.bid_increment='0';if(kind==='reserve')body.reserve_price='1';
    if(kind==='date')body.start_at='not-a-date';if(kind==='duration')body.end_at=body.start_at;
    if(kind==='status')body.status='ACTIVE';if(kind==='sku')body.sku_id='bad';if(kind==='unknown')body.seller_id='9999';
    const res=await request(app).post('/api/v1/seller/auctions').auth(session.accessToken,{type:'bearer'}).set('Origin',origin).set('X-Nexus-Request','1').send(body);
    expect(res.status).toBe(400);expect(res.body.errors.length).toBeGreaterThan(0);
  });
  it.each(['reputation','limit','disabled','product-disabled','missing-policy','inactive'])('rejects ineligible seller/config: %s',async kind=>{
    const {context,service}=await fixture();
    if(kind==='reputation')context.reputation='49';if(kind==='limit')context.activeCount=5;if(kind==='disabled')context.config.FEATURE_AUCTION_ENABLED='false';
    if(kind==='product-disabled')context.config.PRODUCT_AUCTION_ENABLED='false';if(kind==='missing-policy')context.config.DEFAULT_BID_INCREMENT='null';if(kind==='inactive')context.active=false;
    await expect(service.create('1',input(),meta)).rejects.toMatchObject({status:kind==='limit'?409:kind==='missing-policy'?503:403});
  });
  it.each(['past','short','long','increment','reserve'])('enforces server-time and configured %s rule',async kind=>{
    const {service}=await fixture();const body=input();
    if(kind==='past')body.start_at=new Date(Date.now()-60000).toISOString();
    if(kind==='short')body.end_at=new Date(Date.parse(body.start_at)+3599999).toISOString();
    if(kind==='long')body.end_at=new Date(Date.parse(body.start_at)+169*3600000).toISOString();
    if(kind==='increment')body.bid_increment='9';if(kind==='reserve')body.reserve_price='1';
    await expect(service.create('1',body,meta)).rejects.toMatchObject({status:400});
  });
});
