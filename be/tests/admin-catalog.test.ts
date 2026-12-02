import 'dotenv/config';
import { describe,it,expect,vi } from 'vitest';
import { hash } from 'bcryptjs';
import request from 'supertest';
import type { PoolClient } from 'pg';
import { categoryInputDto,productInputDto,catalogQueryDto } from '../src/modules/catalog/admin-catalog-dto.js';
import { AdminCatalogService,validateCategoryTree } from '../src/modules/catalog/admin-catalog-service.js';
import type { AdminCategory,CatalogStore } from '../src/modules/catalog/admin-catalog-types.js';
import { PgAdminCatalogRepository } from '../src/modules/catalog/admin-catalog-repository.js';
import { DrizzleAdminCatalogRepository } from '../src/modules/catalog/drizzle-admin-catalog-repository.js';
import { createApp,logger } from '../src/app.js';
import { AuthService } from '../src/modules/user/services/auth.service.js';
import { AccessTokens } from '../src/shared/tokens.js';
import { MemoryStore } from './memory-store.js';
import { createPool } from '../src/db/pool.js';
import { readEnv } from '../src/config/env.js';
const ids=['11111111-1111-4111-8111-111111111111','22222222-2222-4222-8222-222222222222','33333333-3333-4333-8333-333333333333','44444444-4444-4444-8444-444444444444'];
const category=categoryInputDto.parse({categoryName:'Category'});
const product=productInputDto.parse({sellerId:ids[0],categoryId:ids[1],productName:'Product test',description:'Description',basePrice:'100000',status:'DRAFT',listingType:'FIXED_PRICE',conditionType:'NEW',weightGrams:100,skus:[{skuCode:'SKU-A',variantName:'Default',price:'100000',status:'ACTIVE'}],images:[]});
const meta={ip:'127.0.0.1',userAgent:'test',traceId:'test'};
const node=(i:number,parent:number|null):AdminCategory=>({categoryId:ids[i]!,parentCategoryId:parent===null?null:ids[parent]!,categoryName:`Category ${i}`,categorySlug:`c-${i}`,description:'',sortOrder:i,status:'ACTIVE',productCount:0});
function fixture(){
  const record=vi.fn(async()=>{}),saveCategory=vi.fn(async()=>ids[0]!),saveProduct=vi.fn(async()=>ids[0]!),remove=vi.fn(async()=>{});
  const policies:Record<string,number|boolean|string>={};
  const store:CatalogStore={transaction:work=>work({} as PoolClient),categories:async()=>[],productCategories:async()=>[],sellers:async()=>[],list:async()=>({items:[],totalItems:0,page:1,pageSize:12,totalPages:0}),detail:vi.fn(),saveCategory,saveProduct,delete:remove,record,policy:async(_db,key,fallback)=>policies[key]??fallback};
  return {store,record,saveCategory,saveProduct,remove,policies,service:new AdminCatalogService(store)};
}
describe('Admin catalog SRS validation and service',()=>{
  it('rejects unknown fields, invalid prices and duplicate SKUs',()=>{
    expect(categoryInputDto.safeParse({...category,commissionRate:5}).success).toBe(false);
    for(const price of ['-1','1.5','1e3','9999999999999'])expect(productInputDto.safeParse({...product,basePrice:price}).success).toBe(false);
    expect(productInputDto.safeParse({...product,skus:[product.skus[0],product.skus[0]]}).success).toBe(false);
    expect(catalogQueryDto.safeParse({sort:'DROP TABLE products'}).success).toBe(false);
    expect(productInputDto.safeParse({...product,images:Array.from({length:6},()=>({imageUrl:'https://example.org/a.png'}))}).success).toBe(false);
  });
  it('allows omitted weight and more than fifty distinct SKUs, and validates image sources',()=>{
    const {weightGrams:_weight,...withoutWeight}=product;
    expect(productInputDto.parse(withoutWeight).weightGrams).toBeNull();
    expect(productInputDto.parse({...product,weightGrams:null}).weightGrams).toBeNull();
    for(const weightGrams of [-1,0,1.5,2147483648])expect(productInputDto.safeParse({...product,weightGrams}).success).toBe(false);
    const skus=Array.from({length:51},(_,i)=>({...product.skus[0]!,skuCode:`SKU-${i}`}));
    expect(productInputDto.parse({...withoutWeight,skus}).skus).toHaveLength(51);
    const local='/api/v1/seller/products/images/0123456789abcdef0123456789abcdef.png';
    expect(productInputDto.parse({...product,images:[{imageUrl:local}]}).images[0]?.imageUrl).toBe(local);
    for(const imageUrl of ['http://example.org/image.png','javascript:alert(1)','//example.org/image.png','/api/v1/seller/products/images/../../secret','/api/v1/seller/products/images/name.svg'])expect(productInputDto.safeParse({...product,images:[{imageUrl}]}).success).toBe(false);
  });
  it('accepts three levels and rejects cycles, fourth levels, missing parents and descendant moves',()=>{
    const rows=[node(0,null),node(1,0),node(2,1)];
    expect(()=>validateCategoryTree(rows,ids[2]!,{...category,parentCategoryId:ids[1]!},3)).not.toThrow();
    expect(()=>validateCategoryTree(rows,null,{...category,parentCategoryId:ids[2]!},3)).toThrow('số cấp');
    expect(()=>validateCategoryTree(rows,ids[0]!,{...category,parentCategoryId:ids[2]!},3)).toThrow();
    expect(()=>validateCategoryTree(rows,null,{...category,parentCategoryId:ids[3]!},3)).toThrow('không tồn tại');
    expect(()=>validateCategoryTree(rows,ids[3]!,category,3)).toThrow('Không tìm thấy');
    expect(()=>validateCategoryTree(rows,null,category,NaN)).toThrow('Cấu hình');
    const deep=[...rows,node(3,null)];expect(()=>validateCategoryTree(deep,ids[1]!,{...category,parentCategoryId:ids[2]!},3)).toThrow();
  });
  it('writes audit/events only after successful mutations and observes policies',async()=>{
    const f=fixture();await f.service.saveCategory('1',null,category,meta);expect(f.record).toHaveBeenCalledWith(expect.anything(),'1','CATEGORY',ids[0],'CREATE',meta);
    await f.service.saveProduct('1',null,product,meta);await f.service.saveProduct('1',ids[0]!,product,meta);
    await f.service.delete('1','PRODUCT',ids[0]!,meta);expect(f.record).toHaveBeenLastCalledWith(expect.anything(),'1','PRODUCT',ids[0],'DELETE',meta);
    f.policies.MAX_PRODUCT_IMAGES=0;await expect(f.service.saveProduct('1',null,{...product,images:[{imageUrl:'https://example.org/a.jpg',altText:''}]},meta)).rejects.toThrow('Số ảnh');
    f.policies.PRODUCT_STATUSES='ACTIVE';await expect(f.service.saveProduct('1',null,product,meta)).rejects.toThrow('Trạng thái');
    f.policies.PRODUCT_STATUSES='DRAFT';f.policies.PRODUCT_AUCTION_ENABLED=false;await expect(f.service.saveProduct('1',null,{...product,listingType:'AUCTION'},meta)).rejects.toThrow('bị tắt');
    f.remove.mockRejectedValueOnce(Error('in use'));const count=f.record.mock.calls.length;await expect(f.service.delete('1','CATEGORY',ids[0]!,meta)).rejects.toThrow('in use');expect(f.record).toHaveBeenCalledTimes(count);
    expect(()=>f.service.upload(Buffer.from('x'),'image/png')).toThrow();
  });
  it('provides required lists, detail/options and configured category ordering',async()=>{
    const f=fixture();f.store.categories=async()=>[node(1,null),node(0,null)];f.policies.CATEGORY_DEFAULT_SORT='SORT_ORDER';
    expect((await f.service.categories())[0]?.sortOrder).toBe(0);expect(await f.service.options()).toEqual({sellers:[],maxImages:5});
    expect((await f.service.list(catalogQueryDto.parse({}))).items).toEqual([]);f.store.detail=async()=>({...product,productId:ids[0]!,sellerName:'Seller',categoryName:'Category',imageUrl:null,createdAt:new Date().toISOString()});expect((await f.service.detail(ids[0]!)).productName).toBe(product.productName);
  });
  it('protects every endpoint by Admin role and exact permission, validates DTOs and returns envelopes',async()=>{
    logger.level='silent';const users=new MemoryStore(await hash('catalog-password',4));users.roles=['ADMIN'];users.permissions=['AUTH.LOGIN','PRODUCT.LIST','PRODUCT.VIEW','PRODUCT.CREATE','PRODUCT.UPDATE','PRODUCT.DELETE','CATEGORY.LIST','CATEGORY.VIEW','CATEGORY.CREATE','CATEGORY.UPDATE','CATEGORY.DELETE'];
    const auth=new AuthService(users,new AccessTokens('admin-catalog-secret-'.repeat(4))),f=fixture();
    const token=(await auth.login('buyer','catalog-password',meta)).accessToken;
    const app=createApp(auth,{origin:'http://localhost:8443',secure:false,adminCatalog:f.service});
    const get=(path:string)=>request(app).get(`/api/v1/admin/catalog${path}`).set('Authorization',`Bearer ${token}`);
    expect((await request(app).get('/api/v1/admin/catalog/products')).status).toBe(401);
    const result=await get('/products');expect(result.status).toBe(200);expect(result.body).toMatchObject({statusCode:200,data:{items:[]}});expect(result.body.traceId).toBeTruthy();
    const invalid=await request(app).post('/api/v1/admin/catalog/categories').set('Authorization',`Bearer ${token}`).set('Origin','http://localhost:8443').set('X-Nexus-Request','1').send({categoryName:''});expect(invalid.status).toBe(400);expect(invalid.body.errors[0].field).toBe('categoryName');
    users.permissions=['AUTH.LOGIN','PRODUCT.LIST'];expect((await get('/categories')).status).toBe(403);
    expect((await get('/products/categories')).status).toBe(200);
    users.permissions=['AUTH.LOGIN'];
    expect((await get('/products/categories')).status).toBe(403);
    const endpoints:[string,string][]=[['get','/products'],['get',`/products/${ids[0]}`],['get','/products/options'],['post','/products'],['put',`/products/${ids[0]}`],['delete',`/products/${ids[0]}`],['post','/products/images'],['get','/categories'],['get',`/categories/${ids[0]}`],['post','/categories'],['put',`/categories/${ids[0]}`],['delete',`/categories/${ids[0]}`]];
    for(const [method,path] of endpoints){const agent=request(app);const call=method==='post'?agent.post.bind(agent):method==='put'?agent.put.bind(agent):method==='delete'?agent.delete.bind(agent):agent.get.bind(agent);
      expect((await call(`/api/v1/admin/catalog${path}`).set('Authorization',`Bearer ${token}`).set('Origin','http://localhost:8443').set('X-Nexus-Request','1')).status).toBe(403);}
    users.permissions=['AUTH.LOGIN','PRODUCT.LIST'];
    users.roles=['SELLER'];expect((await get('/products')).status).toBe(403);
  });
  it('opens edit data with UPDATE only while keeping detail VIEW and mutation permissions separate',async()=>{
    logger.level='silent';const users=new MemoryStore(await hash('catalog-password',4));users.roles=['ADMIN'];users.permissions=['AUTH.LOGIN','CATEGORY.UPDATE','PRODUCT.UPDATE'];
    const auth=new AuthService(users,new AccessTokens('admin-edit-secret-'.repeat(4))),f=fixture();
    f.store.categories=async()=>[node(0,null)];f.store.detail=async()=>({...product,productId:ids[0]!,sellerName:'Seller',categoryName:'Category',imageUrl:null,createdAt:new Date().toISOString()});
    const token=(await auth.login('buyer','catalog-password',meta)).accessToken;
    const app=createApp(auth,{origin:'http://localhost:8443',secure:false,adminCatalog:f.service});
    const get=(path:string)=>request(app).get(`/api/v1/admin/catalog${path}`).set('Authorization',`Bearer ${token}`);
    for(const kind of ['products','categories']){
      expect((await get(`/${kind}/${ids[0]}/edit`)).status).toBe(200);
      expect((await get(`/${kind}/${ids[0]}`)).status).toBe(403);
    }
    expect((await get('/products/categories')).status).toBe(200);
    for(const [kind,input] of [['categories',category],['products',product]] as const){
      expect((await request(app).put(`/api/v1/admin/catalog/${kind}/${ids[0]}`).set('Authorization',`Bearer ${token}`).set('Origin','http://localhost:8443').set('X-Nexus-Request','1').send(input)).status).toBe(200);
    }
    users.permissions=['AUTH.LOGIN','CATEGORY.VIEW','PRODUCT.VIEW'];
    for(const kind of ['products','categories']){
      expect((await get(`/${kind}/${ids[0]}`)).status).toBe(200);
      expect((await get(`/${kind}/${ids[0]}/edit`)).status).toBe(403);
    }
  });
});
describe.skipIf(process.env.NEXUS_ADMIN_CATALOG_SQL_TEST!=='1')('Admin catalog SQL/Drizzle parity with rollback-only fixture writes',()=>{
  it('reads DEV data and validates catalog mutations without persisting fixture records',async()=>{
    const pool=createPool(readEnv(process.env));try{
      const row=(await pool.query("SELECT config_value FROM public.system_configs WHERE config_key='SYSTEM_ENV'")).rows[0];if(JSON.parse(row?.config_value??'null')!=='DEV')throw Error('DEV required');
      const results=[];
      for(const repo of [new PgAdminCatalogRepository(pool),new DrizzleAdminCatalogRepository(pool)])results.push(await repo.transaction(async db=>{
        await db.query('SET TRANSACTION READ ONLY');const categories=await repo.categories(db),page=await repo.list(db,catalogQueryDto.parse({}));
        const detail=page.items[0]?await repo.detail(db,page.items[0].productId):null;
        expect(categories.every(c=>categoryInputDto.shape.parentCategoryId.safeParse(c.parentCategoryId).success)).toBe(true);
        expect(page.items.every(p=>/^\d+$/.test(p.basePrice))).toBe(true);expect(detail?.productId??null).toBe(page.items[0]?.productId??null);
        await repo.sellers(db);const categoryOptions=await repo.productCategories(db);expect(categoryOptions.every(c=>Object.keys(c).sort().join(',')==='categoryId,categoryName,status')).toBe(true);return {categories,page,detail,categoryOptions};
      }));expect(results[0]).toEqual(results[1]);
      const seller=results[0]?.page.items[0]?.sellerId;
      if(seller){
        const actor=(await pool.query("SELECT u.user_id::text AS id FROM public.users u WHERE u.deleted_at IS NULL AND EXISTS(SELECT 1 FROM public.user_roles ur JOIN public.roles r ON r.role_id=ur.role_id WHERE ur.user_id=u.user_id AND r.role_code='ADMIN' AND r.deleted_at IS NULL) LIMIT 1")).rows[0]?.id as string|undefined;
        if(!actor)throw Error('DEV Admin required');
        for(const repo of [new PgAdminCatalogRepository(pool),new DrizzleAdminCatalogRepository(pool)]){
          const rollback=Error('ROLLBACK_TEST_ONLY');
          await expect(repo.transaction(async db=>{
            const id=await repo.saveCategory(db,null,{...category,categoryName:`SRS test ${crypto.randomUUID()}`});
            const createTestSeller=async()=>{
              const fixtureId=crypto.randomUUID(),digits=(BigInt(`0x${fixtureId.replaceAll('-','')}`)%100000000000n).toString().padStart(11,'0');
              const row=(await db.query<{id:string;uuid:string}>(`INSERT INTO public.users(username,email,full_name,password_hash,status,phone,identity_number) VALUES($1,$2,'Catalog rollback fixture',$3,'ACTIVE',$4,$5) RETURNING user_id::text AS id,uuid::text`,[`catalog_${fixtureId}`,`catalog-${fixtureId}@example.invalid`,await hash(crypto.randomUUID(),4),`0${digits}`,`9${digits}`])).rows[0]!;
              await db.query("INSERT INTO public.user_roles(user_id,role_id) SELECT $1::bigint,role_id FROM public.roles WHERE role_code='SELLER' AND deleted_at IS NULL",[row.id]);return row;
            };
            const testSeller=await createTestSeller(),otherSeller=await createTestSeller();
            const input={...product,sellerId:testSeller.uuid,categoryId:id,weightGrams:null,images:[{imageUrl:'/api/v1/seller/products/images/0123456789abcdef0123456789abcdef.png',altText:'Legacy image'}],skus:[{...product.skus[0]!,skuCode:`TEST-${crypto.randomUUID()}`}]};
            const created=await repo.saveProduct(db,null,input);await repo.record(db,actor,'PRODUCT',created,'CREATE',meta);
            const detail=await repo.detail(db,created);expect(detail.basePrice).toBe(input.basePrice);expect(detail.sellerId).toBe(testSeller.uuid);expect(detail.weightGrams).toBeNull();expect(detail.images).toEqual(input.images);
            await repo.saveProduct(db,created,{...input,productName:'Updated test product'});expect((await repo.detail(db,created)).productName).toBe('Updated test product');
            await db.query("UPDATE public.users SET status='INACTIVE' WHERE user_id=$1::bigint",[testSeller.id]);
            await repo.saveCategory(db,id,{...category,status:'INACTIVE'});
            await repo.saveProduct(db,created,{...input,status:'INACTIVE'});expect((await repo.detail(db,created)).status).toBe('INACTIVE');
            await expect(repo.saveProduct(db,null,input)).rejects.toMatchObject({code:'SELLER_UNAVAILABLE'});
            await expect(repo.saveProduct(db,null,{...input,sellerId:otherSeller.uuid})).rejects.toMatchObject({code:'CATEGORY_UNAVAILABLE'});
            await expect(repo.saveProduct(db,created,{...input,sellerId:otherSeller.uuid})).rejects.toMatchObject({code:'SELLER_CHANGE_DENIED'});
            await expect(repo.delete(db,'CATEGORY',id)).rejects.toThrow('Không thể xóa');
            await repo.delete(db,'PRODUCT',created);await expect(repo.detail(db,created)).rejects.toThrow('Không tìm thấy');
            await repo.delete(db,'CATEGORY',id);throw rollback;
          })).rejects.toBe(rollback);
        }
      }
    }finally{await pool.end();}
  },60000);
});
