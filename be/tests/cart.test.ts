import { beforeEach,describe,expect,it } from 'vitest';
import request from 'supertest';
import { hash } from 'bcryptjs';
import { MemoryCartStore } from './cart-memory-store.js';
import { MemoryStore } from './memory-store.js';
import { CartService } from '../src/modules/commerce/cart-service.js';
import { AuthService } from '../src/modules/user/services/auth.service.js';
import { AccessTokens } from '../src/shared/tokens.js';
import { createApp,logger } from '../src/app.js';

const meta={ip:'127.0.0.1',userAgent:'cart-test',traceId:'cart-test'};
const origin='http://localhost:8443';
let store:MemoryCartStore,cart:CartService;
beforeEach(()=>{logger.level='silent';store=new MemoryCartStore();cart=new CartService(store);});

describe('Buyer cart service',()=>{
  it('creates one cart, preserves money precision and serializes concurrent adds',async()=>{
    const first=await cart.execute('1',{kind:'get'},meta);expect(first.items).toEqual([]);expect(first.checkoutAllowed).toBe(false);
    await Promise.all([cart.execute('1',{kind:'add',skuId:'1',quantity:2},meta),cart.execute('1',{kind:'add',skuId:'1',quantity:3},meta)]);
    const result=await cart.execute('1',{kind:'get'},meta);
    expect(store.carts.size).toBe(1);expect(result.totalQuantity).toBe(5);expect(result.totalAmount).toBe('45035996273704965');expect(result.discount).toBeNull();
    expect(result.revision).toBeGreaterThan(first.revision);
  });
  it('sets absolute quantity, validates stock and deletes idempotently',async()=>{
    const added=await cart.execute('1',{kind:'add',skuId:'1',quantity:2},meta);const itemId=added.items[0]!.cartItemId;
    expect((await cart.execute('1',{kind:'update',itemId,quantity:3},meta)).totalQuantity).toBe(3);
    await expect(cart.execute('1',{kind:'update',itemId,quantity:11},meta)).rejects.toMatchObject({code:'INSUFFICIENT_STOCK'});
    const result=await cart.execute('1',{kind:'remove',itemId},meta);expect(result.totalAmount).toBe('0');expect(result.checkoutAllowed).toBe(false);
    expect((await cart.execute('1',{kind:'remove',itemId},meta)).items).toEqual([]);
  });
  it('cannot update or delete another buyer cart item',async()=>{
    const owner=await cart.execute('1',{kind:'add',skuId:'1',quantity:1},meta);const itemId=owner.items[0]!.cartItemId;
    await expect(cart.execute('2',{kind:'update',itemId,quantity:2},meta)).rejects.toMatchObject({code:'CART_ITEM_NOT_FOUND'});
    await cart.execute('2',{kind:'remove',itemId},meta);
    expect((await cart.execute('1',{kind:'get'},meta)).totalQuantity).toBe(1);
  });
  it('keeps GET and same-SKU cart contents separate for each buyer',async()=>{
    const first=await cart.execute('1',{kind:'add',skuId:'1',quantity:2},meta);
    const second=await cart.execute('2',{kind:'get'},meta);
    expect(second.items).toEqual([]);
    await cart.execute('2',{kind:'add',skuId:'1',quantity:4},meta);
    expect((await cart.execute('1',{kind:'get'},meta)).totalQuantity).toBe(2);
    expect((await cart.execute('2',{kind:'get'},meta)).totalQuantity).toBe(4);
    expect(first.cartId).not.toBe(second.cartId);
  });
  it('rechecks prices, inactive SKUs and lowered stock before checkout',async()=>{
    await cart.execute('1',{kind:'add',skuId:'1',quantity:3},meta);
    Object.assign(store.skus.get('1')!,{unitPrice:'200',maxQuantity:2});
    const changed=await cart.execute('1',{kind:'validate'},meta);
    expect(changed.totalAmount).toBe('600');expect(changed.checkoutAllowed).toBe(false);expect(changed.items[0]!.unavailableReason).toContain('2');
    store.skus.get('1')!.active=false;
    expect((await cart.execute('1',{kind:'get'},meta)).items[0]!.availability).toBe('UNAVAILABLE');
  });
  it('expires old cart and rolls back all changes if audit/outbox fails',async()=>{
    const first=await cart.execute('1',{kind:'get'},meta);store.carts.get('1')!.expired=true;
    const next=await cart.execute('1',{kind:'get'},meta);expect(next.cartId).not.toBe(first.cartId);expect(store.events).toContain('CartExpired');
    store.failEvent=true;await expect(cart.execute('1',{kind:'add',skuId:'1',quantity:2},meta)).rejects.toThrow();
    store.failEvent=false;expect((await cart.execute('1',{kind:'get'},meta)).items).toEqual([]);
  });
});

describe('Cart API security and DTOs',()=>{
  async function fixture() {
    const authStore=new MemoryStore(await hash('cart-test-password',4));
    authStore.permissions.push('CART.VIEW','CART.CREATE','CART.UPDATE','CART.REMOVE_ITEM','CHECKOUT.START');
    const auth=new AuthService(authStore,new AccessTokens('isolated-cart-test-secret-'.repeat(3)));
    const session=await auth.login('buyer','cart-test-password',meta);
    const app=createApp(auth,{origin,secure:false,cart});
    const api=(method:'get'|'post'|'patch'|'delete',path:string)=>request(app)[method]('/api/v1/cart'+path).set('Authorization',`Bearer ${session.accessToken}`).set('Origin',origin).set('X-Nexus-Request','1');
    return {app,api,authStore,session};
  }
  it('requires a real session, role and per-operation permission',async()=>{
    const {app,api,authStore}=await fixture();expect((await request(app).get('/api/v1/cart')).status).toBe(401);
    authStore.roles=['SELLER'];expect((await api('get','')).status).toBe(403);
    authStore.roles=['BUYER'];authStore.permissions=authStore.permissions.filter(p=>p!=='CART.CREATE');
    expect((await api('post','/items').send({skuId:'1',quantity:1})).status).toBe(403);
  });
  it('supports PUT updates on the authenticated buyer cart',async()=>{
    const {app,api,session}=await fixture();
    const added=await api('post','/items').send({skuId:'1',quantity:1});
    expect(added.status).toBe(200);
    const itemId=added.body.data.items[0].cartItemId;
    const updated=await request(app).put(`/api/v1/cart/items/${itemId}`)
      .set('Authorization',`Bearer ${session.accessToken}`).set('Origin',origin).set('X-Nexus-Request','1')
      .send({quantity:3});
    expect(updated.status).toBe(200);
    expect(updated.body.data.totalQuantity).toBe(3);
  });
  it('returns envelope snapshots, validates bodies and IDs, rejects CSRF and hides SQL errors',async()=>{
    const {app,api}=await fixture();
    const add=await api('post','/items').send({skuId:'1',quantity:2});expect(add.status).toBe(200);expect(add.body.data.totalQuantity).toBe(2);expect(add.body.traceId).toBeTruthy();
    for(const body of [{skuId:'1',quantity:0},{skuId:'1',quantity:1.5},{skuId:1,quantity:1},{skuId:'9223372036854775808',quantity:1},{skuId:'1',quantity:1,price:'1'}])expect((await api('post','/items').send(body)).status).toBe(400);
    expect((await api('patch','/items/not-an-id').send({quantity:1})).status).toBe(400);
    expect((await request(app).post('/api/v1/cart/items').set('Origin','https://other.example').send({skuId:'1',quantity:1})).status).toBe(403);
    store.failEvent=true;const failed=await api('post','/items').send({skuId:'1',quantity:1});expect(failed.status).toBe(503);expect(JSON.stringify(failed.body)).not.toContain('SQL secret');
  });
});
