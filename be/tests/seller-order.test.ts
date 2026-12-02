import 'dotenv/config';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { hash } from 'bcryptjs';
import { randomUUID, createHmac } from 'node:crypto';
import type { Pool, PoolClient } from 'pg';
import request from 'supertest';
import { createApp, logger } from '../src/app.js';
import { AuthService } from '../src/modules/user/services/auth.service.js';
import { AccessTokens } from '../src/shared/tokens.js';
import { MemoryStore } from './memory-store.js';
import { SellerOrderService, canCancelSellerOrder } from '../src/modules/commerce/seller-order-service.js';
import { PgSellerOrderStore } from '../src/modules/commerce/seller-order-repository.js';
import type { SellerOrderDetail, SellerOrderState, SellerOrderStore } from '../src/modules/commerce/seller-order-types.js';
import { sellerOrderQueryDto } from '../src/modules/commerce/seller-order-dto.js';
import { StockReservationService } from '../src/modules/fulfillment/stock-reservation-service.js';
import { StockReservationRepository } from '../src/modules/fulfillment/stock-reservation-repository.js';
import { CheckoutRepository } from '../src/modules/checkout/checkout-repository.js';
import { CheckoutService } from '../src/modules/checkout/checkout-service.js';
import { OrderStockService } from '../src/modules/checkout/order-stock-service.js';
import { OrderStockRepository } from '../src/modules/checkout/order-stock-repository.js';
import { ShippingRepository } from '../src/modules/shipping/shipping-repository.js';
import { ShippingService } from '../src/modules/shipping/shipping-service.js';
import { createPool } from '../src/db/pool.js';
import { readEnv } from '../src/config/env.js';

const id='067438ab-7904-4527-923d-11da03e20748', version='a'.repeat(32), origin='http://localhost:8443';
const base: SellerOrderState={id:'17',orderId:id,status:'PROCESSING',method:'COD',version,hasPaid:false,hasShipment:false,hasCommitted:false,completeHold:true};
function fixture() {
  const store:SellerOrderStore={list:vi.fn(async()=>({items:[],totalItems:0,page:1,pageSize:10,totalPages:1})),detail:vi.fn(async()=>({orderId:id,version} as SellerOrderDetail)),
    state:vi.fn(async()=>({...base})),transaction:async work=>work({} as PoolClient),cancel:vi.fn(async()=>undefined)};
  return {store,service:new SellerOrderService(store)};
}
describe('Seller order domain guards',()=>{
  it.each(['PENDING_PAYMENT','PAYMENT_FAILED','PROCESSING'])('permits unpaid pre-dispatch cancellation: %s',status=>expect(canCancelSellerOrder({...base,status})).toBe(true));
  it.each([{hasPaid:true},{hasShipment:true},{hasCommitted:true},{status:'SHIPPING'},{status:'COMPLETED'},{status:'PAYMENT_REVIEW'},{status:'PAID'},{status:'PROCESSING',method:'STRIPE'}])('rejects unsafe cancellation %j',change=>expect(canCancelSellerOrder({...base,...change})).toBe(false));
  it('scopes detail and action capabilities to the actor and current stock state',async()=>{
    const f=fixture();const detail=await f.service.detail('8',id,['ORDER.CANCEL','PRODUCT.UPDATE','SHIPPING.VIEW_SHIPMENT']);
    expect(detail.actions).toEqual({canCancel:true,canDispatch:false,canViewShipping:true});
    expect(f.store.detail).toHaveBeenCalledWith('8',id);
    expect((await f.service.detail('8',id,[])).actions).toEqual({canCancel:false,canDispatch:false,canViewShipping:false});
    vi.mocked(f.store.detail).mockResolvedValueOnce(null);
    await expect(f.service.detail('99',id,[])).rejects.toMatchObject({status:404});
  });
  it('rejects foreign, stale, paid and shipped cancellation before releasing stock',async()=>{
    const f=fixture(),release=vi.spyOn(StockReservationService.prototype,'release').mockResolvedValue();
    vi.mocked(f.store.state).mockResolvedValueOnce(null).mockResolvedValueOnce({...base,version:'b'.repeat(32)}).mockResolvedValueOnce({...base,hasPaid:true});
    for(const code of ['ORDER_NOT_FOUND','ORDER_CHANGED','ORDER_CANNOT_CANCEL'])await expect(f.service.cancel('8',id,{version,reason:'Cancel test'},'trace')).rejects.toMatchObject({code});
    expect(release).not.toHaveBeenCalled();expect(f.store.cancel).not.toHaveBeenCalled();release.mockRestore();
  });
  it('releases through Fulfillment and writes one cancellation; repeated cancelled state is safe',async()=>{
    const f=fixture(),release=vi.spyOn(StockReservationService.prototype,'release').mockResolvedValue();
    await f.service.cancel('8',id,{version,reason:'Cancel test'},'trace');
    expect(release).toHaveBeenCalledWith({type:'ORDER',id:'17'},false,'8');expect(f.store.cancel).toHaveBeenCalledOnce();
    vi.mocked(f.store.state).mockResolvedValueOnce({...base,status:'CANCELLED'});
    await f.service.cancel('8',id,{version,reason:'Cancel test'},'trace');expect(release).toHaveBeenCalledOnce();release.mockRestore();
  });
  it('keeps the transaction failed when inventory cannot be released',async()=>{
    const f=fixture(),release=vi.spyOn(StockReservationService.prototype,'release').mockRejectedValue(new Error('stock failure'));
    await expect(f.service.cancel('8',id,{version,reason:'Cancel test'},'trace')).rejects.toThrow('stock failure');expect(f.store.cancel).not.toHaveBeenCalled();release.mockRestore();
  });
  it('validates date ranges and bounded filters without allowing ownership injection',()=>{
    for(const query of [{sellerId:'9'},{pageSize:999},{status:'ANYTHING'},{from:'2026-02-30'},{from:'2026-02-02',to:'2026-01-01'}])expect(sellerOrderQueryDto.safeParse(query).success).toBe(false);
    expect(sellerOrderQueryDto.parse({})).toEqual({page:1,pageSize:10,q:''});
  });
});
describe('Seller order HTTP security and checkout compatibility',()=>{
  it('enforces live Seller permissions, strict bodies, UUIDs and CSRF; dispatch delegates existing stock service',async()=>{
    logger.level='silent';const f=fixture(),users=new MemoryStore(await hash('orders-password',4));
    users.roles=['SELLER'];users.permissions.push('ORDER.LIST','ORDER.VIEW','ORDER.CANCEL','PRODUCT.UPDATE');
    const auth=new AuthService(users,new AccessTokens('seller-order-secret-'.repeat(4)));
    const login=()=>auth.login('buyer','orders-password',{ip:'127.0.0.1',userAgent:'test',traceId:'test'});
    let session=await login();
    const dispatch=vi.fn(async()=>({orderId:id,status:'SHIPPING'}));
    const app=createApp(auth,{origin,secure:false,sellerOrders:f.service,orderStock:{dispatch} as unknown as OrderStockService});
    const api=(method:'get'|'post',path:string)=>request(app)[method]('/api/v1/seller/orders'+path).set('Authorization',`Bearer ${session.accessToken}`).set('Origin',origin).set('X-Nexus-Request','1');
    expect((await request(app).get('/api/v1/seller/orders')).status).toBe(401);
    expect((await api('get','')).status).toBe(200);expect(f.store.list).toHaveBeenCalledWith('1',expect.objectContaining({page:1}));
    expect((await api('get','?sellerId=99')).status).toBe(400);
    expect((await api('get','/123')).status).toBe(400);
    expect((await api('post',`/${id}/cancel`).send({version,reason:'Cancel test',status:'CANCELLED'})).status).toBe(400);
    expect((await api('post',`/${id}/dispatch`).send({version,note:'Dispatch test'})).status).toBe(400);
    expect((await api('post',`/${id}/dispatch`).set('Idempotency-Key',id).send({version,note:'Dispatch test'})).status).toBe(200);
    expect(dispatch).toHaveBeenCalledWith('1',id,{version,note:'Dispatch test'},id);
    expect((await api('post',`/${id}/cancel`).set('Origin','https://foreign.invalid').send({version,reason:'Cancel test'})).status).toBe(403);
    users.roles=['BUYER'];session=await login();expect((await api('get','')).status).toBe(403);
    users.roles=['SELLER'];users.permissions=['AUTH.LOGIN'];session=await login();expect((await api('get',`/${id}`)).status).toBe(403);
  });
});

describe.skipIf(process.env.NEXUS_SELLER_ORDER_SQL_TEST!=='1')('Seller Orders DEV PostgreSQL rollback integration',{timeout:60000},()=>{
  let pool:Pool,db:PoolClient,adapter:Pool,seller:string,other:string,buyer:string,sku:string,inventory:string;
  let checkout:CheckoutService,service:SellerOrderService,stock:OrderStockService,shipping:ShippingService;
  beforeAll(async()=>{
    pool=createPool(readEnv(process.env));db=await pool.connect();
    const config=await db.query<{value:string}>("SELECT config_value AS value FROM system_configs WHERE config_key='SYSTEM_ENV'");
    if(JSON.parse(config.rows[0]?.value??'null')!=='DEV')throw new Error('DEV database required');
    await db.query('BEGIN');
    adapter={query:(sql:string,args?:unknown[])=>db.query(sql,args),connect:async()=>({query:async(sql:string,args?:unknown[])=>{
      if(sql==='BEGIN')return db.query('SAVEPOINT seller_orders');
      if(sql==='COMMIT')return db.query('RELEASE SAVEPOINT seller_orders');
      if(sql==='ROLLBACK'){await db.query('ROLLBACK TO SAVEPOINT seller_orders');return db.query('RELEASE SAVEPOINT seller_orders');}
      return db.query(sql,args);
    },release:()=>undefined})} as unknown as Pool;
    const ids:string[]=[];
    for(let n=0;n<3;n++){
      const key=`sorder_${randomUUID().slice(0,8)}_${n}`;
      const result=await db.query<{id:string}>(`INSERT INTO users(username,email,phone,identity_number,full_name,password_hash,gender,status)
        VALUES($1,$2,$1,$1,'Seller order fixture','test-only','UNSPECIFIED','ACTIVE') RETURNING user_id::text AS id`,[key,`${key}@example.invalid`]);ids.push(result.rows[0]!.id);
    }
    [seller,other,buyer]=ids as [string,string,string];
    const category=(await db.query<{id:string}>("SELECT category_id::text AS id FROM categories WHERE deleted_at IS NULL LIMIT 1")).rows[0]!.id;
    const product=(await db.query<{id:string}>(`INSERT INTO products(seller_id,category_id,product_name,slug,description,base_price,status)
      VALUES($1::bigint,$2::bigint,'Checkout snapshot item',$3,'Fixture',100000,'ACTIVE') RETURNING product_id::text AS id`,[seller,category,randomUUID()])).rows[0]!.id;
    sku=(await db.query<{id:string}>(`INSERT INTO product_skus(product_id,sku_code,price,weight_grams,status) VALUES($1::bigint,$2,100000,500,'ACTIVE') RETURNING sku_id::text AS id`,[product,randomUUID()])).rows[0]!.id;
    const policy=await new StockReservationRepository(db).policy();
    const warehouse=(await db.query<{id:string}>('SELECT warehouse_id::text AS id FROM warehouses WHERE warehouse_code=$1',[policy.defaultWarehouse])).rows[0]!.id;
    inventory=(await db.query<{id:string}>('INSERT INTO inventory(sku_id,warehouse_id,total_quantity,reserved_quantity,unavailable_quantity) VALUES($1::bigint,$2::bigint,10,0,0) RETURNING inventory_id::text AS id',[sku,warehouse])).rows[0]!.id;
    checkout=new CheckoutService(new CheckoutRepository(adapter),'seller-order-callback');service=new SellerOrderService(new PgSellerOrderStore(adapter));
    stock=new OrderStockService(new OrderStockRepository(adapter));shipping=new ShippingService(new ShippingRepository(adapter));
  },60000);
  afterAll(async()=>{if(db){await db.query('ROLLBACK').catch(()=>undefined);db.release();}await pool?.end();});
  it('uses actual checkout snapshots, enforces foreign ownership, releases COD holds and preserves history',async()=>{
    const address=await checkout.createAddress(buyer,{recipientName:'Snapshot recipient',phone:'0900000000',addressLine:'1 Test Street',ward:'Ward',district:'District',province:'HCMC',postalCode:'',country:'Vietnam',isDefault:false});
    const created=await checkout.createOrder(buyer,randomUUID(),{addressId:address.addressId,items:[{skuId:sku,quantity:2}],shippingMethod:'GHN',paymentMethod:'COD'});
    const internal=created.orders[0]!.orderId;
    const uuid=(await db.query<{uuid:string}>('SELECT uuid::text FROM orders WHERE order_id=$1::bigint',[internal])).rows[0]!.uuid;
    const detail=await service.detail(seller,uuid,['ORDER.CANCEL','PRODUCT.UPDATE']);
    expect(detail.status).toBe('PROCESSING');expect(detail.items[0]?.unitPrice).toBe('100000.00');expect(detail.address?.addressLine).toBe('1 Test Street');expect(detail.address).not.toHaveProperty('addressId');
    expect(detail.actions).toMatchObject({canCancel:true,canDispatch:false});
    await expect(service.detail(other,uuid,[])).rejects.toMatchObject({status:404});
    expect((await service.list(other,{page:1,pageSize:10,q:detail.orderCode})).totalItems).toBe(0);
    expect((await service.list(seller,{page:1,pageSize:1,q:detail.orderCode,status:'PROCESSING',paymentStatus:'PENDING',from:'2000-01-01',to:'2099-12-31'})).items[0]?.orderId).toBe(uuid);
    await expect(service.cancel(seller,uuid,{version:detail.version,reason:'x'.repeat(1000)},'test')).rejects.toThrow();
    expect((await service.detail(seller,uuid,[])).status).toBe('PROCESSING');
    expect((await db.query<{qty:number}>('SELECT reserved_quantity AS qty FROM inventory WHERE inventory_id=$1::bigint',[inventory])).rows[0]!.qty).toBe(2);
    await service.cancel(seller,uuid,{version:detail.version,reason:'Seller fixture cancellation'},'test');
    await service.cancel(seller,uuid,{version:detail.version,reason:'Seller fixture cancellation'},'test');
    const cancelled=await service.detail(seller,uuid,[]);expect(cancelled.status).toBe('CANCELLED');expect(cancelled.history.filter(h=>h.newStatus==='CANCELLED')).toHaveLength(1);
    expect(cancelled.items[0]?.productName).toBe('Checkout snapshot item');
    expect((await db.query<{qty:number}>('SELECT reserved_quantity AS qty FROM inventory WHERE inventory_id=$1::bigint',[inventory])).rows[0]!.qty).toBe(0);
  });
  it('tracks paid checkout through existing dispatch and shipment services without direct Seller status override',async()=>{
    const address=(await checkout.listAddresses(buyer))[0]!;
    const created=await checkout.createOrder(buyer,randomUUID(),{addressId:address.addressId,items:[{skuId:sku,quantity:1}],shippingMethod:'GHN',paymentMethod:'STRIPE'});
    const order=created.orders[0]!,uuid=(await db.query<{uuid:string}>('SELECT uuid::text FROM orders WHERE order_id=$1::bigint',[order.orderId])).rows[0]!.uuid;
    const input={eventId:randomUUID(),paymentId:order.paymentId,orderId:order.orderId,provider:'STRIPE' as const,status:'SUCCEEDED' as const};
    const body=Buffer.from(JSON.stringify(input));await checkout.applyPaymentCallback(input,body,createHmac('sha256','seller-order-callback').update(body).digest('hex'));
    let detail=await service.detail(seller,uuid,['ORDER.CANCEL','PRODUCT.UPDATE']);expect(detail.status).toBe('PAID');expect(detail.actions.canCancel).toBe(false);
    await expect(service.cancel(seller,uuid,{version:detail.version,reason:'Cannot cancel paid order'},'test')).rejects.toMatchObject({code:'ORDER_CANNOT_CANCEL'});
    const key=randomUUID();await stock.dispatch(seller,uuid,{version:detail.version,note:'Fixture dispatched goods'},key);
    await stock.dispatch(seller,uuid,{version:detail.version,note:'Fixture dispatched goods'},key);
    const shipment=await shipping.createShipment(seller,randomUUID(),{orderId:uuid,carrierCode:'GHN'});
    for(const status of ['PICKED_UP','IN_TRANSIT','DELIVERED'] as const)await shipping.updateStatus(seller,shipment.shipmentId,{status,eventKey:randomUUID()});
    detail=await service.detail(seller,uuid,[]);expect(detail.status).toBe('COMPLETED');expect(detail.shipments[0]?.status).toBe('DELIVERED');expect(detail.items[0]?.unitPrice).toBe('100000.00');
    expect(detail.history.some(event=>event.newStatus==='SHIPPING')).toBe(true);expect(detail.history.some(event=>event.newStatus==='COMPLETED')).toBe(true);
  });
});
