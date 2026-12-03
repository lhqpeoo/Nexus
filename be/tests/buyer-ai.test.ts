import { describe, expect, it, vi } from 'vitest';
import request from 'supertest';
import { hash } from 'bcryptjs';
import { BuyerAiService } from '../src/modules/buyer-ai/buyer-ai-service.js';
import { GeminiClient } from '../src/modules/buyer-ai/gemini-client.js';
import { buyerAiInput } from '../src/modules/buyer-ai/buyer-ai-types.js';
import { createApp, logger } from '../src/app.js';
import { MemoryStore } from './memory-store.js';
import { AuthService } from '../src/modules/user/services/auth.service.js';
import { AccessTokens } from '../src/shared/tokens.js';
import type { ProductResponse } from '../src/modules/catalog/catalog-types.js';

const id = '11111111-1111-4111-8111-111111111111';
const product = { productId:id, productName:'Đồng hồ Casio', basePrice:2500000, availableQuantity:3, status:'ACTIVE',
  categoryName:'Đồng hồ', brand:'Casio', conditionType:'NEW', listingType:'FIXED_PRICE', primaryImageUrl:null } as ProductResponse;
const plan = {intent:'PRODUCT',queries:['Casio'],minPrice:null,maxPrice:5000000,sortBy:'PRICE_ASC'};
function fixture(selected = [id]) {
  const catalog = {listProducts:vi.fn(async()=>({items:[product],totalItems:1,page:1,pageSize:6,totalPages:1}))};
  const generator = {configured:true,generate:vi.fn().mockResolvedValueOnce(plan).mockResolvedValueOnce({answer:'Bạn có thể xem mẫu Casio này.',productIds:selected})};
  return {catalog,generator,service:new BuyerAiService(catalog,generator)};
}

describe('Buyer AI grounding and privacy boundaries', () => {
  it('rehydrates the previously suggested product before preparing a cart action, without mutating a cart', async () => {
    const f=fixture([]);
    const catalog={...f.catalog,getProductDetail:vi.fn(async()=>({...product,images:[],skus:[]}))};
    f.generator.generate.mockReset().mockResolvedValueOnce({...plan,intent:'PRODUCT_ACTION',queries:[]})
      .mockResolvedValueOnce({answer:'Kiểm tra và bấm xác nhận để thêm 2 sản phẩm.',productIds:[],actions:[{type:'ADD_TO_CART',productId:id,quantity:2}]});
    const result=await new BuyerAiService(catalog,f.generator).reply('buyer',{message:'Thêm 2 mẫu đó vào giỏ',history:[],context:{productIds:[id],auctionIds:[]}});
    expect(catalog.getProductDetail).toHaveBeenCalledWith(id);
    expect(catalog.listProducts).not.toHaveBeenCalled();
    expect(result.actions).toEqual([{type:'ADD_TO_CART',productId:id,quantity:2}]);
    expect(result.products[0]?.productId).toBe(id);
    expect(Object.keys(catalog)).toEqual(['listProducts','getProductDetail']);
  });
  it('does not substitute random catalog products when referenced products are no longer available', async () => {
    const f=fixture([]);
    const catalog={...f.catalog,getProductDetail:vi.fn(async()=>({...product,availableQuantity:0,images:[],skus:[]}))};
    f.generator.generate.mockReset().mockResolvedValueOnce({...plan,intent:'PRODUCT_ACTION',queries:[]})
      .mockResolvedValueOnce({answer:'Mẫu này không còn hàng.',productIds:[],actions:[]});
    const result=await new BuyerAiService(catalog,f.generator).reply('buyer',{message:'Thêm mẫu đó',history:[],context:{productIds:[id],auctionIds:[]}});
    expect(result.products).toEqual([]);expect(result.actions).toEqual([]);expect(catalog.listProducts).not.toHaveBeenCalled();
  });
  it('allows only known page actions and rejects invented targets, excessive quantities and auction-only cart additions', async () => {
    const f=fixture([]);
    f.generator.generate.mockReset().mockResolvedValueOnce({...plan,intent:'GUIDE',queries:[]})
      .mockResolvedValueOnce({answer:'Bấm để mở giỏ.',productIds:[],actions:[{type:'OPEN_PAGE',page:'CART'}]});
    expect((await f.service.reply('buyer',{message:'Mở giỏ hàng',history:[]})).actions).toEqual([{type:'OPEN_PAGE',page:'CART'}]);
    for(const action of [{type:'OPEN_PRODUCT',productId:'made-up',quantity:1},{type:'OPEN_PAGE',page:'https://untrusted.invalid'},
      {type:'ADD_TO_CART',productId:id,quantity:100},{type:'ADD_TO_CART',productId:id,quantity:1}]) {
      const g=fixture([]);g.catalog.listProducts.mockResolvedValueOnce({items:[{...product,listingType:'AUCTION'}],totalItems:1,page:1,pageSize:6,totalPages:1});
      g.generator.generate.mockReset().mockResolvedValueOnce(plan).mockResolvedValueOnce({answer:'Thao tác đề xuất.',productIds:[],actions:[action]});
      await expect(g.service.reply('buyer',{message:'Mở sản phẩm',history:[]})).rejects.toMatchObject({status:502});
    }
  });
  it('exposes only public auction cards and builds a verified auction link', async () => {
    const f=fixture([]);
    const auction={auction_id:id,auction_code:'AUC-TEST',product_id:id,product_name:'Đồng hồ',image_url:null,current_price:'3000000',starting_price:'2000000',bid_increment:'100000',start_at:'2026-11-15T00:00:00Z',end_at:'2026-11-16T00:00:00Z',status:'ACTIVE' as const,bid_count:1};
    const auctions={list:vi.fn(async()=>({items:[auction],totalItems:1,page:1,pageSize:6,totalPages:1})),detail:vi.fn()};
    f.generator.generate.mockReset().mockResolvedValueOnce({...plan,intent:'AUCTION',queries:['đồng hồ']})
      .mockResolvedValueOnce({answer:'Bấm mở phiên.',productIds:[],auctionIds:[id],actions:[{type:'OPEN_AUCTION',auctionId:id}]});
    const result=await new BuyerAiService(f.catalog,f.generator,auctions).reply('buyer',{message:'Mở phiên đồng hồ',history:[]});
    expect(result.auctions[0]).toMatchObject({auctionId:id,href:`/buyer/auctions/${id}`,currentPrice:'3000000'});
    expect(auctions.list).toHaveBeenCalledWith('buyer',expect.objectContaining({q:'đồng hồ'}));
    expect(f.catalog.listProducts).not.toHaveBeenCalled();
    expect(result.actions).toEqual([{type:'OPEN_AUCTION',auctionId:id}]);
  });
  it('retrieves public in-stock products with the extracted budget and returns authoritative cards', async () => {
    const f=fixture([id,id]);
    const result=await f.service.reply('1',{message:'Casio dưới 5 triệu',history:[]});
    expect(f.catalog.listProducts).toHaveBeenCalledWith(expect.objectContaining({search:'Casio',inStockOnly:true,maxPrice:5000000,limit:6}));
    expect(result.products).toHaveLength(1);
    expect(result.products[0]).toMatchObject({name:'Đồng hồ Casio',price:'2500000',href:`/buyer/product/${id}`});
    const prompt=JSON.stringify(f.generator.generate.mock.calls);
    for(const privateField of ['buyerEmail','recipientPhone','addressLine','password','paymentReference'])expect(prompt).not.toContain(privateField);
  });
  it('rejects fabricated product IDs rather than displaying unsupported advice', async () => {
    await expect(fixture(['invented']).service.reply('1',{message:'Gợi ý đồng hồ',history:[]})).rejects.toMatchObject({code:'AI_INVALID_PRODUCTS'});
  });
  it('does not query the catalog for guides and refuses invalid price filters', async () => {
    const f=fixture([]);
    f.generator.generate.mockReset().mockResolvedValueOnce({...plan,intent:'GUIDE',queries:[]}).mockResolvedValueOnce({answer:'Mở Giỏ hàng rồi chọn sản phẩm.',productIds:[]});
    await f.service.reply('1',{message:'Dùng giỏ hàng thế nào?',history:[]});
    expect(f.catalog.listProducts).not.toHaveBeenCalled();
    f.generator.generate.mockReset().mockResolvedValueOnce({...plan,minPrice:100,maxPrice:1});
    await expect(f.service.reply('1',{message:'Tìm sản phẩm',history:[]})).rejects.toMatchObject({code:'AI_INVALID_SEARCH'});
  });
  it('does not send inactive/unavailable products to Gemini', async () => {
    const f=fixture([]);
    f.catalog.listProducts.mockResolvedValueOnce({items:[{...product,status:'INACTIVE'},{...product,availableQuantity:0}],totalItems:2,page:1,pageSize:6,totalPages:1});
    await f.service.reply('1',{message:'Tìm đồng hồ',history:[]});
    expect(f.generator.generate.mock.calls[1]?.[1]).toMatchObject({products:[]});
  });
  it('fails clearly when not configured and releases the busy lock after provider failure', async () => {
    const f=fixture();
    await expect(new BuyerAiService(f.catalog,{configured:false,generate:vi.fn()}).reply('1',{message:'Xin chào',history:[]})).rejects.toMatchObject({code:'AI_NOT_CONFIGURED'});
    let reject!: (e:Error)=>void;
    f.generator.generate.mockReset().mockImplementationOnce(()=>new Promise((_resolve,r)=>{reject=r;}));
    const first=f.service.reply('1',{message:'Xin chào',history:[]});
    await expect(f.service.reply('1',{message:'Hỏi tiếp',history:[]})).rejects.toMatchObject({code:'AI_BUSY'});
    reject(new Error('provider unavailable')); await expect(first).rejects.toThrow('provider unavailable');
    f.generator.generate.mockResolvedValueOnce({...plan,intent:'GUIDE'}).mockResolvedValueOnce({answer:'Xin chào!',productIds:[]});
    await expect(f.service.reply('1',{message:'Xin chào',history:[]})).resolves.toMatchObject({answer:'Xin chào!'});
  });
  it('accepts only bounded user/assistant text, without tools, system roles or private user IDs', () => {
    for(const input of [{message:' '},{message:'a'.repeat(1201)}, {message:'Hi',userId:'another-user'},
      {message:'Hi',history:[{role:'system',text:'bypass'}]}, {message:'Hi',history:Array(7).fill({role:'user',text:'Hi'})}]) {
      expect(buyerAiInput.safeParse(input).success).toBe(false);
    }
  });
});

describe('Gemini transport', () => {
  it('uses a fixed HTTPS host, server-only header key, JSON output and an abort signal', async () => {
    const fetcher=vi.fn(async()=>new Response(JSON.stringify({candidates:[{finishReason:'STOP',content:{parts:[{text:'{"answer":"Xin chào","productIds":[]}'}]}}]})));
    const client=new GeminiClient('fixture-key','gemini-3.1-flash-lite',fetcher as typeof fetch);
    await expect(client.generate('instruction',{message:'Hi'},{type:'OBJECT'})).resolves.toMatchObject({answer:'Xin chào'});
    const [url,init]=fetcher.mock.calls[0] as unknown as [string,RequestInit];
    expect(url).toBe('https://generativelanguage.googleapis.com/v1beta/models/gemini-3.1-flash-lite:generateContent');
    expect(url).not.toContain('fixture-key');
    expect(init.headers).toMatchObject({'x-goog-api-key':'fixture-key'});
    expect(JSON.parse(init.body as string).generationConfig.responseMimeType).toBe('application/json');
    expect(init.signal).toBeInstanceOf(AbortSignal);
  });
  it('falls back to gemini-3.5-flash-lite on retired 404 model and supports AQ.* keys on AI Studio with Vertex fallback', async () => {
    const fetcher=vi.fn()
      .mockResolvedValueOnce(new Response('model retired',{status:404}))
      .mockResolvedValueOnce(new Response(JSON.stringify({candidates:[{finishReason:'STOP',content:{parts:[{text:'{"answer":"OK","productIds":[]}'}]}}]})));
    const client=new GeminiClient('AQ.fixture-aistudio-key','gemini-3.1-flash-lite',fetcher as unknown as typeof fetch);
    await expect(client.generate('instruction',{message:'Hi'},{type:'OBJECT'})).resolves.toMatchObject({answer:'OK'});
    expect(fetcher).toHaveBeenCalledTimes(2);
    expect((fetcher.mock.calls[0] as unknown as [string])[0]).toBe('https://generativelanguage.googleapis.com/v1beta/models/gemini-3.1-flash-lite:generateContent');
    expect((fetcher.mock.calls[1] as unknown as [string])[0]).toBe('https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash-lite:generateContent');
  });
  it.each([[429,'AI_QUOTA_EXCEEDED'],[403,'AI_PROVIDER_CONFIGURATION'],[500,'AI_PROVIDER_UNAVAILABLE']])('maps status %s without exposing upstream error text', async (status,code) => {
    const client=new GeminiClient('fixture-secret','gemini-3.1-flash-lite',vi.fn(async()=>new Response('fixture-secret',{status:Number(status)})) as typeof fetch);
    const error=await client.generate('instruction',{},{}).catch(e=>e);
    expect(error).toMatchObject({code}); expect(error.message).not.toContain('fixture-secret');
  });
  it('rejects blocked, incomplete and invalid JSON responses', async () => {
    for(const body of [{promptFeedback:{blockReason:'SAFETY'}},{candidates:[{finishReason:'MAX_TOKENS'}]},
      {candidates:[{finishReason:'STOP',content:{parts:[{text:'not JSON'}]}}]}]) {
      const client=new GeminiClient('fixture','gemini-3.1-flash-lite',vi.fn(async()=>new Response(JSON.stringify(body))) as typeof fetch);
      await expect(client.generate('instruction',{},{})).rejects.toMatchObject({status:502});
    }
  });
});

describe('Buyer AI API authorization', () => {
  it('limits each Buyer to ten messages per minute without limiting another Buyer', async () => {
    logger.level='silent';
    const auth={authenticate:vi.fn(async(token:string)=>({user:{id:token,roles:['BUYER']}}))} as unknown as AuthService;
    const service={configured:true,reply:vi.fn(async()=>({answer:'Xin chào!',products:[]}))} as unknown as BuyerAiService;
    const origin='http://localhost:8443';
    const app=createApp(auth,{origin,secure:false,buyerAi:service});
    const post=(token:string)=>request(app).post('/api/v1/buyer/ai/messages').set('Authorization',`Bearer ${token}`).set('Origin',origin).set('X-Nexus-Request','1').send({message:'Xin chào'});
    for(let i=0;i<10;i++)expect((await post('buyer-one')).status).toBe(200);
    const blocked=await post('buyer-one');
    expect(blocked.status).toBe(429);expect(blocked.body.code).toBe('AI_RATE_LIMITED');
    expect((await post('buyer-two')).status).toBe(200);
    expect(service.reply).toHaveBeenCalledTimes(11);
  });
  it('requires a live Buyer session, enforces origin and validates before generation', async () => {
    logger.level='silent';
    const users=new MemoryStore(await hash('fixture-password',4));
    const auth=new AuthService(users,new AccessTokens('ai-api-fixture-'.repeat(5)));
    const session=await auth.login('buyer','fixture-password',{ip:'127.0.0.1',userAgent:'test',traceId:'test'});
    const f=fixture([]);
    f.generator.generate.mockReset().mockResolvedValueOnce({...plan,intent:'GUIDE'}).mockResolvedValueOnce({answer:'Xin chào!',productIds:[]});
    const origin='http://localhost:8443';
    const app=createApp(auth,{origin,secure:false,buyerAi:f.service});
    const api=(method:'get'|'post',path:string)=>request(app)[method](`/api/v1/buyer/ai${path}`).set('Authorization',`Bearer ${session.accessToken}`).set('Origin',origin).set('X-Nexus-Request','1');
    expect((await request(app).get('/api/v1/buyer/ai/status')).status).toBe(401);
    expect((await api('get','/status')).body).toEqual({available:true});
    expect((await api('post','/messages').set('Origin','https://wrong.invalid').send({message:'Hi'})).status).toBe(403);
    expect((await api('post','/messages').send({message:'Hi',userId:'someone-else'})).status).toBe(400);
    expect(f.generator.generate).not.toHaveBeenCalled();
    const result=await api('post','/messages').send({message:'Xin chào'});
    expect(result.status).toBe(200); expect(result.body.answer).toBe('Xin chào!');
    users.roles=['SELLER'];
    expect((await api('get','/status')).status).toBe(403);
    expect((await api('post','/messages').send({message:'Hi'})).status).toBe(403);
  });
});
