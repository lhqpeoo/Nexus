import 'dotenv/config';
import { randomUUID } from 'node:crypto';
import type { Pool, PoolClient } from 'pg';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import request from 'supertest';
import { hash } from 'bcryptjs';
import { createApp, logger } from '../src/app.js';
import { AuthService } from '../src/modules/user/services/auth.service.js';
import { AccessTokens } from '../src/shared/tokens.js';
import { MemoryStore } from './memory-store.js';
import { AdminService } from '../src/modules/admin/admin-service.js';
import type { AdminRepository } from '../src/modules/admin/admin-types.js';
import { AdminOrderRepository } from '../src/modules/admin/admin-order-repository.js';
import { AdminOrderService } from '../src/modules/admin/admin-order-service.js';
import { adminOrderQueryDto } from '../src/modules/admin/admin-order-dto.js';
import { SellerOrderService } from '../src/modules/commerce/seller-order-service.js';
import { DrizzleSellerOrderStore } from '../src/modules/commerce/drizzle-seller-order-repository.js';
import { PgSellerOrderStore } from '../src/modules/commerce/seller-order-repository.js';
import { CheckoutRepository } from '../src/modules/checkout/checkout-repository.js';
import { OrderStockService } from '../src/modules/checkout/order-stock-service.js';
import { OrderStockRepository } from '../src/modules/checkout/order-stock-repository.js';
import { createPool } from '../src/db/pool.js';
import { readEnv } from '../src/config/env.js';

describe('Admin order authorization and input validation', () => {
  it('validates UUIDs, pagination, real dates, status and date order', () => {
    for (const query of [{page:0}, {pageSize:101}, {status:'ANY'}, {from:'2026-02-30'},
      {from:'2026-11-06',to:'2026-11-01'}, {sellerId:'9'}]) {
      expect(adminOrderQueryDto.safeParse(query).success).toBe(false);
    }
    expect(adminOrderQueryDto.parse({})).toEqual({status:'ALL',page:1,pageSize:20});
  });

  it('requires live staff roles/permissions and rejects unsafe commands', async () => {
    logger.level = 'silent';
    const users = new MemoryStore(await hash('admin-order-password',4));
    users.roles = ['ADMIN'];
    users.permissions = ['AUTH.LOGIN','ORDER.LIST','ORDER.VIEW','ORDER.CANCEL'];
    const auth = new AuthService(users,new AccessTokens('admin-order-key-'.repeat(4)));
    const login = () => auth.login('buyer','admin-order-password',{ip:'127.0.0.1',userAgent:'test',traceId:'test'});
    let session = await login();
    const orders = {list:vi.fn(async()=>({items:[]})),detail:vi.fn(async()=>({actions:{canCancel:true}})),
      cancel:vi.fn(async()=>({status:'CANCELLED'}))};
    const service = new AdminService({} as AdminRepository,orders as unknown as AdminOrderService);
    const origin = 'http://localhost:8443';
    const app = createApp(auth,{origin,secure:false,admin:service});
    const id = randomUUID();
    const api = (method:'get'|'post',path:string) => request(app)[method](`/api/v1/admin/orders${path}`)
      .set('Authorization',`Bearer ${session.accessToken}`).set('Origin',origin).set('X-Nexus-Request','1');
    expect((await request(app).get('/api/v1/admin/orders')).status).toBe(401);
    expect((await api('get','')).status).toBe(200);
    expect((await api('get','/123')).status).toBe(400);
    expect((await api('get','?page=-1')).status).toBe(400);
    expect((await api('get',`/${id}`)).status).toBe(200);
    expect((await api('post',`/${id}/cancel`).send({reason:'a',version:'a'.repeat(32)})).status).toBe(400);
    expect((await api('post',`/${id}/cancel`).send({reason:'Valid reason',version:'a'.repeat(32),status:'COMPLETED'})).status).toBe(400);
    expect((await api('post',`/${id}/cancel`).set('Origin','https://foreign.invalid').send({reason:'Valid reason',version:'a'.repeat(32)})).status).toBe(403);
    expect((await api('post',`/${id}/cancel`).send({reason:'Valid reason',version:'a'.repeat(32)})).status).toBe(200);
    expect(orders.cancel).toHaveBeenCalledWith('1',id,expect.any(Object),expect.any(String),'Admin');
    users.roles = ['SUPPORT'];
    users.permissions = ['AUTH.LOGIN','ORDER.LIST','ORDER.VIEW'];
    expect((await api('get',`/${id}`)).status).toBe(401);
    session = await login();
    expect((await api('get',`/${id}`)).status).toBe(200);
    expect(orders.detail).toHaveBeenLastCalledWith(id,false);
    expect((await api('post',`/${id}/cancel`).send({reason:'Valid reason',version:'a'.repeat(32)})).status).toBe(403);
    users.roles = ['BUYER'];
    session = await login();
    expect((await api('get','')).status).toBe(403);
    users.roles = ['ADMIN']; users.permissions = ['AUTH.LOGIN'];
    session = await login();
    expect((await api('get','')).status).toBe(403);
  });
});

describe.skipIf(process.env.NEXUS_ADMIN_ORDER_SQL_TEST !== '1').each([false, true])('Admin orders PostgreSQL rollback integration (ORM=%s)', (useOrm) => {
  let pool: Pool, db: PoolClient, adapter: Pool, seller: string, buyer: string, admin: string, sku: string;
  let checkout: CheckoutRepository, service: AdminOrderService, repository: AdminOrderRepository;
  let makeOrder: () => Promise<{id:string;uuid:string;code:string}>;
  beforeAll(async () => {
    const env = readEnv(process.env);
    if (env.NODE_ENV !== 'development') throw new Error('Development only');
    pool = createPool(env); db = await pool.connect();
    const guard = await db.query("SELECT config_value FROM system_configs WHERE config_key='SYSTEM_ENV'");
    if (JSON.parse(guard.rows[0]?.config_value ?? 'null') !== 'DEV') throw new Error('DEV database required');
    await db.query('BEGIN'); await db.query("SET LOCAL TIME ZONE 'UTC'");
    adapter = {query:(sql:string,args?:unknown[])=>db.query(sql,args),connect:async()=>({
      query:async(sql:string,args?:unknown[])=>{
        if(sql==='BEGIN')return db.query('SAVEPOINT admin_orders');
        if(sql==='COMMIT')return db.query('RELEASE SAVEPOINT admin_orders');
        if(sql==='ROLLBACK'){await db.query('ROLLBACK TO SAVEPOINT admin_orders');return db.query('RELEASE SAVEPOINT admin_orders');}
        return db.query(sql,args);
      },release() {},
    })} as unknown as Pool;
    const ids: string[] = [];
    for (let n=0;n<3;n++) {
      const tag = `aorder_${randomUUID().slice(0,12)}_${n}`;
      const user = await db.query("INSERT INTO users(username,email,phone,identity_number,full_name,password_hash,status) VALUES($1,$2,$1,$1,'Admin order fixture','unused','ACTIVE') RETURNING user_id::text AS id",[tag,`${tag}@example.invalid`]);
      ids.push(user.rows[0].id);
    }
    [seller,buyer,admin] = ids as [string,string,string];
    const product = await db.query("INSERT INTO products(seller_id,category_id,product_name,slug,status,listing_type,base_price) SELECT $1::bigint,category_id,'Admin snapshot fixture',$2,'ACTIVE','FIXED_PRICE',1000 FROM categories WHERE deleted_at IS NULL LIMIT 1 RETURNING product_id::text AS id",[seller,randomUUID()]);
    sku = (await db.query("INSERT INTO product_skus(product_id,sku_code,price,status) VALUES($1::bigint,$2,1000,'ACTIVE') RETURNING sku_id::text AS id",[product.rows[0].id,randomUUID()])).rows[0].id;
    await db.query("INSERT INTO inventory(sku_id,warehouse_id,total_quantity) SELECT $1::bigint,w.warehouse_id,20 FROM warehouses w JOIN system_configs c ON c.config_key='DEFAULT_WAREHOUSE_ID' AND trim(both '\"' from c.config_value)=w.warehouse_code WHERE w.status='ACTIVE'",[sku]);
    checkout = new CheckoutRepository(adapter);
    repository = new AdminOrderRepository(adapter);
    service = new AdminOrderService(repository,new SellerOrderService(useOrm ? new DrizzleSellerOrderStore(adapter) : new PgSellerOrderStore(adapter)));
    const address = await checkout.createAddress(buyer,{recipientName:'QA',phone:'0900000000',addressLine:'Fixture street',ward:'',district:'',province:'HCMC',postalCode:'',country:'Vietnam',isDefault:false});
    makeOrder = async () => {
      const items = await checkout.getPricedItems([{skuId:sku,quantity:2}]);
      const order = (await checkout.createOrders(buyer,randomUUID(),'COD','GHN',address,items)).orders[0]!;
      const row = await db.query('SELECT uuid::text FROM orders WHERE order_id=$1::bigint',[order.orderId]);
      return {id:order.orderId,uuid:row.rows[0].uuid,code:order.orderCode};
    };
  },45000);
  afterAll(async () => { if(db){await db.query('ROLLBACK').catch(()=>undefined);db.release();} await pool?.end(); });

  it('reads order snapshots, cancels COD with the Admin actor, and releases holds only once', async () => {
    const order = await makeOrder();
    expect((await service.detail(order.uuid,true)).items[0]?.imageUrl).toBeNull();
    await db.query(`INSERT INTO product_images(product_id,image_url,is_primary,sort_order)
      SELECT product_id,'https://example.invalid/secondary.jpg',false,0 FROM product_skus WHERE sku_id=$1::bigint`,[sku]);
    await db.query(`INSERT INTO product_images(product_id,image_url,is_primary,sort_order)
      SELECT product_id,'https://example.invalid/primary.jpg',true,10 FROM product_skus WHERE sku_id=$1::bigint`,[sku]);
    const detail = await service.detail(order.uuid,true);
    expect(detail.items[0]?.imageUrl).toBe('https://example.invalid/primary.jpg');
    expect(detail.items[0]?.productName).toBe('Admin snapshot fixture');
    expect(detail.address?.addressLine).toBe('Fixture street');
    expect(detail.actions.canCancel).toBe(true);
    const input = {version:detail.version,reason:'Admin cancellation fixture'};
    await service.cancel(admin,order.uuid,input,'admin-test');
    await service.cancel(admin,order.uuid,input,'admin-test');
    const history = await db.query("SELECT changed_by::text,note FROM order_status_history WHERE order_id=$1::bigint AND new_status='CANCELLED'",[order.id]);
    expect(history.rows).toHaveLength(1);
    expect(history.rows[0]).toMatchObject({changed_by:admin,note:'Admin: Admin cancellation fixture'});
    const inventory = await db.query('SELECT total_quantity,reserved_quantity FROM inventory WHERE sku_id=$1::bigint',[sku]);
    expect(inventory.rows[0]).toEqual({total_quantity:20,reserved_quantity:0});
    const audit = await db.query("SELECT actor_user_id::text FROM audit_logs WHERE entity_id=$1 AND action='ORDER.CANCEL'",[order.uuid]);
    expect(audit.rows[0].actor_user_id).toBe(admin);
  },30000);

  it('records Support cancellation with the Support actor and label', async () => {
    const order = await makeOrder();
    const detail = await service.detail(order.uuid, true);
    await service.cancel(admin, order.uuid, { version: detail.version, reason: 'Support cancellation fixture' }, 'support-test', 'Support');
    const history = await db.query("SELECT changed_by::text,note FROM order_status_history WHERE order_id=$1::bigint AND new_status='CANCELLED'", [order.id]);
    expect(history.rows).toEqual([{ changed_by: admin, note: 'Support: Support cancellation fixture' }]);
  }, 30000);

  it('rejects stale versions, paid orders and explicitly dispatched orders', async () => {
    const order = await makeOrder();
    const detail = await service.detail(order.uuid,true);
    await expect(service.cancel(admin,order.uuid,{version:'0'.repeat(32),reason:'Stale attempt'},'test')).rejects.toMatchObject({code:'ORDER_CHANGED'});
    const stock = new OrderStockService(new OrderStockRepository(adapter));
    await stock.dispatch(seller,order.uuid,{version:detail.version,note:'Fixture dispatch'},randomUUID());
    const shipped = await service.detail(order.uuid,true);
    expect(shipped.actions.canCancel).toBe(false);
    await expect(service.cancel(admin,order.uuid,{version:shipped.version,reason:'Blocked after dispatch'},'test')).rejects.toMatchObject({code:'ORDER_CANNOT_CANCEL'});
    const paid = await makeOrder();
    await db.query("UPDATE orders SET status='PAID' WHERE order_id=$1::bigint",[paid.id]);
    await db.query("UPDATE payments SET status='SUCCEEDED' WHERE order_id=$1::bigint",[paid.id]);
    const paidDetail = await service.detail(paid.uuid,true);
    expect(paidDetail.actions.canCancel).toBe(false);
    await expect(service.cancel(admin,paid.uuid,{version:paidDetail.version,reason:'Blocked paid cancellation'},'test')).rejects.toMatchObject({code:'ORDER_CANNOT_CANCEL'});
  },30000);

  it('keeps filter counts aligned and includes the full Vietnam calendar day across UTC boundaries', async () => {
    const first = await makeOrder(), second = await makeOrder();
    await db.query("UPDATE orders SET created_at='2026-11-01 17:01:00' WHERE order_id=$1::bigint",[first.id]);
    await db.query("UPDATE orders SET created_at='2026-11-02 17:00:00' WHERE order_id=$1::bigint",[second.id]);
    const page = await repository.list({from:'2026-11-02',to:'2026-11-02',search:'Admin order fixture',status:'PACKING',page:999,pageSize:1});
    expect(page.totalItems).toBe(1);
    expect(page.page).toBe(1);
    expect(page.items[0]?.orderCode).toBe(first.code);
    expect(page.summary.pendingCount).toBe(1);
    expect((await repository.list({search:first.code,status:'CANCELLED',page:1,pageSize:20})).items).toEqual([]);
  },15000);

  it('separates cancellations from refunds and includes legacy refund/payment statuses', async () => {
    for (const status of ['CANCELLED', 'REFUNDED', 'REFUND_REQUESTED']) {
      const order = await makeOrder();
      await db.query('UPDATE orders SET status=$1 WHERE order_id=$2::bigint',[status,order.id]);
      await db.query("UPDATE payments SET status='SUCCESS' WHERE order_id=$1::bigint",[order.id]);
      const query = {search:order.code,page:1,pageSize:20};
      const all = await repository.list({...query,status:'ALL'});
      expect(all.items[0]?.paymentStatus).toBe('SUCCEEDED');
      expect(all.summary.cancelledCount).toBe(status==='CANCELLED'?1:0);
      expect(all.summary.refundedCount).toBe(status==='REFUNDED'?1:0);
      const filter = status==='REFUND_REQUESTED'?'REFUND_PENDING':status;
      const filtered = await repository.list({...query,status:filter});
      expect(filtered.totalItems).toBe(1);
      expect(filtered.items[0]?.displayStatus).toBe(filter);
      if(status==='REFUND_REQUESTED')expect(all.summary.refundPendingCount).toBe(1);
    }
  },15000);
});
