import 'dotenv/config';
import { afterAll,beforeAll,describe,expect,it } from 'vitest';
import type pg from 'pg';
import request from 'supertest';
import { hash } from 'bcryptjs';
import { createPool } from '../src/db/pool.js';
import { readEnv } from '../src/config/env.js';
import { PgCartStore } from '../src/modules/commerce/cart-repository.js';
import { CartService } from '../src/modules/commerce/cart-service.js';
import { CatalogRepository } from '../src/modules/catalog/catalog-repository.js';
import { CatalogService } from '../src/modules/catalog/catalog-service.js';
import { listProductsQueryDto } from '../src/modules/catalog/catalog-dto.js';
import { createApp,logger } from '../src/app.js';
import { AuthService } from '../src/modules/user/services/auth.service.js';
import { PgAuthStore } from '../src/modules/user/repositories/auth.repository.js';
import { AccessTokens } from '../src/shared/tokens.js';

describe.skipIf(process.env.NEXUS_CART_SQL_TEST!=='1')('Cart PostgreSQL DEV rollback integration',()=>{
  let pool:pg.Pool,client:pg.PoolClient,cart:CartService,catalog:CatalogService,userId:string,skuId:string,adapter:pg.Pool;
  const meta={ip:'127.0.0.1',userAgent:'cart-rollback-test',traceId:'cart-rollback-test'};
  beforeAll(async()=>{
    const env=readEnv(process.env);if(env.NODE_ENV!=='development')throw new Error('DEV only');
    pool=createPool(env);client=await pool.connect();
    const guard=await client.query<{value:string}>("SELECT config_value AS value FROM public.system_configs WHERE config_key='SYSTEM_ENV'");
    if(JSON.parse(guard.rows[0]?.value??'null')!=='DEV')throw new Error('DEV database required');
    await client.query('BEGIN');
    // All application commits below are savepoints in one outer rollback transaction.
    adapter={query:(text:string,values?:unknown[])=>client.query(text,values),connect:async()=>({query:async(text:string,values?:unknown[])=>{
      if(text==='BEGIN')return client.query('SAVEPOINT cart_sql_test');
      if(text==='COMMIT')return client.query('RELEASE SAVEPOINT cart_sql_test');
      if(text==='ROLLBACK'){await client.query('ROLLBACK TO SAVEPOINT cart_sql_test');return client.query('RELEASE SAVEPOINT cart_sql_test');}
      return client.query(text,values);
    },release:()=>{}})} as unknown as pg.Pool;
    cart=new CartService(new PgCartStore(adapter));catalog=new CatalogService(new CatalogRepository(adapter));
    const user=await client.query<{id:string}>(`SELECT u.user_id::text AS id FROM public.users u
      JOIN public.user_roles ur ON ur.user_id=u.user_id JOIN public.roles r ON r.role_id=ur.role_id
      WHERE r.role_code='BUYER' AND u.status='ACTIVE' AND u.deleted_at IS NULL ORDER BY u.user_id LIMIT 1`);
    userId=user.rows[0]!.id;
    // Expire only within this rollback, so an existing user's cart is never changed permanently.
    await client.query("UPDATE public.carts SET status='EXPIRED' WHERE user_id=$1::bigint AND status='ACTIVE'",[userId]);
    const list=await catalog.listProducts(listProductsQueryDto.parse({inStockOnly:'true'}));
    for(const product of list.items){const detail=await catalog.getProductDetail(product.productId);const sku=detail.skus.find(item=>item.availableQuantity>=3);if(sku){skuId=sku.skuId;break;}}
    if(!skuId)throw new Error('No active stocked fixture SKU');
  },30000);
  afterAll(async()=>{if(client){await client.query('ROLLBACK').catch(()=>{});client.release();}await pool?.end();});
  it('reads real catalog/category data and persists cart snapshots across service instances',async()=>{
    expect((await catalog.getCategoryTree()).length).toBeGreaterThan(0);
    const empty=await cart.execute(userId,{kind:'get'},meta);expect(empty.items).toEqual([]);
    const added=await cart.execute(userId,{kind:'add',skuId,quantity:2},meta);expect(added.totalQuantity).toBe(2);expect(added.items[0]!.skuId).toBe(skuId);
    const changed=await cart.execute(userId,{kind:'update',itemId:added.items[0]!.cartItemId,quantity:3},meta);expect(changed.totalQuantity).toBe(3);expect(changed.revision).toBeGreaterThan(added.revision);
    expect(BigInt(changed.totalAmount)).toBe(BigInt(changed.items[0]!.unitPrice)*3n);
    expect((await cart.execute(userId,{kind:'validate'},meta)).checkoutAllowed).toBe(true);
    await expect(cart.execute(userId,{kind:'add',skuId,quantity:2147483647},meta)).rejects.toMatchObject({code:'INVALID_QUANTITY'});
    const removed=await cart.execute(userId,{kind:'remove',itemId:changed.items[0]!.cartItemId},meta);expect(removed.items).toEqual([]);expect(removed.totalAmount).toBe('0');
  },30000);
  it('uses real login JWT and HTTP routes with PostgreSQL; refresh/read retains cart and cleanup rolls back',async()=>{
    logger.level='silent';
    const suffix=Date.now().toString();const username=`cart_http_${suffix}`;const password='isolated-rollback-cart-test';
    const buyer=await client.query<{id:string}>(`INSERT INTO public.users(username,email,phone,identity_number,full_name,password_hash,gender,status)
      VALUES($1,$2,$3,$4,'Cart rollback test',$5,'UNSPECIFIED','ACTIVE') RETURNING user_id::text AS id`,
      [username,`${username}@example.invalid`,`CART-${suffix}`,`CART-${suffix}`,await hash(password,4)]);
    await client.query(`INSERT INTO public.user_roles(user_id,role_id) SELECT $1::bigint,role_id FROM public.roles WHERE role_code='BUYER' AND deleted_at IS NULL`,[buyer.rows[0]!.id]);
    const auth=new AuthService(new PgAuthStore(adapter),new AccessTokens('isolated-rollback-test-secret-'.repeat(3)));
    const origin='http://localhost:8443';const app=createApp(auth,{origin,secure:false,cart,catalog});
    const login=await request(app).post('/api/v1/auth/login').set('Origin',origin).set('X-Nexus-Request','1').send({username,password});
    expect(login.status).toBe(200);
    const api=(method:'get'|'post'|'patch'|'delete',path:string)=>request(app)[method]('/api/v1'+path).set('Authorization',`Bearer ${login.body.accessToken}`).set('Origin',origin).set('X-Nexus-Request','1');
    const detail=await api('get','/catalog/products/'+(await catalog.listProducts(listProductsQueryDto.parse({}))).items[0]!.productId);expect(detail.status).toBe(200);expect(detail.body.data.skus.length).toBeGreaterThan(0);
    const added=await api('post','/cart/items').send({skuId,quantity:1});expect(added.status).toBe(200);expect(added.body.data.totalQuantity).toBe(1);
    const stored=await api('get','/cart');expect(stored.status).toBe(200);expect(stored.body.data.items[0].cartItemId).toBe(added.body.data.items[0].cartItemId);
    const changed=await api('patch','/cart/items/'+stored.body.data.items[0].cartItemId).send({quantity:2});expect(changed.status).toBe(200);expect(changed.body.data.totalQuantity).toBe(2);
    const validated=await api('post','/cart/validate').send({});expect(validated.status).toBe(200);expect(validated.body.data.checkoutAllowed).toBe(true);
    const removed=await api('delete','/cart/items/'+stored.body.data.items[0].cartItemId);expect(removed.status).toBe(200);expect(removed.body.data.totalAmount).toBe('0');
  },60000);
});
