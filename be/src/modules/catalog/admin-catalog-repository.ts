import type { Pool, PoolClient } from 'pg';
import { randomUUID } from 'node:crypto';
import { AppError } from '../../shared/errors.js';
import { utcTimestamp } from '../../shared/utc-timestamp.js';
import { wholeVnd } from '../../shared/utils/numeric-parser.js';
import type { RequestMeta } from '../user/types/auth.js';
import type { CatalogQuery, CategoryInput, ProductInput } from './admin-catalog-dto.js';
import type { AdminCategory, AdminProduct, AdminProductDetail, CatalogStore } from './admin-catalog-types.js';

export class PgAdminCatalogRepository implements CatalogStore {
  constructor(protected pool:Pool) {}
  protected async query<T extends import('pg').QueryResultRow>(db:PoolClient,text:string,values:unknown[]=[]):Promise<{rows:T[]}> {return db.query<T>(text,values);}
  async transaction<T>(work:(client:PoolClient)=>Promise<T>) {
    const db=await this.pool.connect();
    try {await db.query('BEGIN');await db.query("SET LOCAL lock_timeout='3s'");
      await db.query("SET LOCAL statement_timeout='15s'");
      await db.query("SELECT pg_advisory_xact_lock(hashtextextended('admin-catalog',0))");
      const result=await work(db);await db.query('COMMIT');return result;
    } catch(error) {await db.query('ROLLBACK');
      if(error&&typeof error==='object'&&'code' in error&&error.code==='23505')throw new AppError(409,'CATALOG_DUPLICATE','Tên hoặc mã đã tồn tại. Vui lòng chọn giá trị khác.');
      throw error;
    } finally {db.release();}
  }
  async sellers(db:PoolClient) {
    return (await this.query<{sellerId:string;sellerName:string}>(db,`SELECT u.uuid::text AS "sellerId",u.full_name AS "sellerName" FROM public.users u
      WHERE u.deleted_at IS NULL AND u.status='ACTIVE' AND EXISTS(SELECT 1 FROM public.user_roles ur JOIN public.roles r ON r.role_id=ur.role_id WHERE ur.user_id=u.user_id AND r.role_code='SELLER' AND r.deleted_at IS NULL) ORDER BY u.full_name,u.user_id`)).rows;
  }
  async policy(db:PoolClient,key:string,fallback:number|boolean|string) {
    const row=(await this.query<{value:string}>(db,'SELECT config_value AS value FROM public.system_configs WHERE config_key=$1 AND is_secret=false',[key])).rows[0];
    if(!row)return fallback;
    let value:unknown;try{value=JSON.parse(row.value);}catch{value=row.value;}
    if(key==='PRODUCT_STATUSES'&&typeof fallback==='string'&&Array.isArray(value)) {
      if(!value.length||!value.every(item=>typeof item==='string'&&item.trim().length>0))throw new AppError(503,'INVALID_POLICY','Cấu hình trạng thái sản phẩm không hợp lệ.');
      value=value.map(item=>item.trim()).join(',');
    }
    if(typeof value!==typeof fallback)throw new AppError(503,'INVALID_POLICY','Cấu hình hệ thống không hợp lệ.');
    return value as number|boolean|string;
  }
  async categories(db:PoolClient):Promise<AdminCategory[]> {
    return (await this.query<AdminCategory>(db,`SELECT c.uuid::text AS "categoryId",p.uuid::text AS "parentCategoryId",c.category_name AS "categoryName",
      c.category_slug AS "categorySlug",c.description,c.sort_order AS "sortOrder",c.status,
      (SELECT count(product_id)::int FROM public.products WHERE category_id=c.category_id AND deleted_at IS NULL) AS "productCount"
      FROM public.categories c LEFT JOIN public.categories p ON p.category_id=c.parent_category_id
      WHERE c.deleted_at IS NULL ORDER BY c.category_name,c.category_id`)).rows;
  }
  async productCategories(db:PoolClient) {
    return (await this.query<Pick<AdminCategory,'categoryId'|'categoryName'|'status'>>(db,`SELECT uuid::text AS "categoryId",category_name AS "categoryName",status
      FROM public.categories WHERE deleted_at IS NULL ORDER BY category_name,category_id`)).rows;
  }
  async list(db:PoolClient,input:CatalogQuery) {
    const where=`p.deleted_at IS NULL AND ($1='ALL' OR p.status=$1) AND (p.product_name ILIKE $2 OR u.full_name ILIKE $2 OR EXISTS(SELECT 1 FROM public.product_skus s WHERE s.product_id=p.product_id AND s.sku_code ILIKE $2))
      AND ($3::uuid IS NULL OR c.uuid=$3::uuid) AND ($4::text IS NULL OR p.listing_type=$4)`;
    const args=[input.status,`%${input.q.replace(/[\\%_]/g,'\\$&')}%`,input.categoryId??null,input.listingType??null];
    const total=(await this.query<{total:number}>(db,`SELECT count(p.product_id)::int AS total FROM public.products p JOIN public.users u ON u.user_id=p.seller_id JOIN public.categories c ON c.category_id=p.category_id WHERE ${where}`,args)).rows[0]!.total;
    const sort={newest:'p.created_at DESC',name:'p.product_name ASC',price_asc:'p.base_price ASC',price_desc:'p.base_price DESC'}[input.sort];
    const rows=(await this.query<AdminProduct>(db,`SELECT p.uuid::text AS "productId",u.uuid::text AS "sellerId",u.full_name AS "sellerName",c.uuid::text AS "categoryId",c.category_name AS "categoryName",
      p.product_name AS "productName",p.base_price::text AS "basePrice",p.status,p.listing_type AS "listingType",p.created_at::text AS "createdAt",
      (SELECT image_url FROM public.product_images WHERE product_id=p.product_id ORDER BY is_primary DESC,sort_order,image_id LIMIT 1) AS "imageUrl"
      FROM public.products p JOIN public.users u ON u.user_id=p.seller_id JOIN public.categories c ON c.category_id=p.category_id
      WHERE ${where} ORDER BY ${sort},p.product_id LIMIT $5 OFFSET $6`,[...args,input.pageSize,(input.page-1)*input.pageSize])).rows;
    return {items:rows.map(r=>({...r,basePrice:wholeVnd(r.basePrice).toString(),createdAt:utcTimestamp(r.createdAt)})),totalItems:total,page:input.page,pageSize:input.pageSize,totalPages:Math.ceil(total/input.pageSize)};
  }
  async detail(db:PoolClient,id:string):Promise<AdminProductDetail> {
    const row=(await this.query<AdminProductDetail>(db,`SELECT p.uuid::text AS "productId",u.uuid::text AS "sellerId",u.full_name AS "sellerName",c.uuid::text AS "categoryId",c.category_name AS "categoryName",
      p.product_name AS "productName",p.base_price::text AS "basePrice",p.status,p.listing_type AS "listingType",p.created_at::text AS "createdAt",p.description,p.condition_type AS "conditionType",COALESCE(p.brand,'') AS brand,p.weight_grams AS "weightGrams",
      (SELECT image_url FROM public.product_images WHERE product_id=p.product_id ORDER BY is_primary DESC,sort_order,image_id LIMIT 1) AS "imageUrl",
      COALESCE((SELECT jsonb_agg(jsonb_build_object('skuCode',sku_code,'variantName',COALESCE(variant_name,''),'price',price::text,'status',status) ORDER BY sku_id) FROM public.product_skus WHERE product_id=p.product_id),'[]') AS skus,
      COALESCE((SELECT jsonb_agg(jsonb_build_object('imageUrl',image_url,'altText',COALESCE(alt_text,'')) ORDER BY is_primary DESC,sort_order,image_id) FROM public.product_images WHERE product_id=p.product_id),'[]') AS images
      FROM public.products p JOIN public.users u ON u.user_id=p.seller_id JOIN public.categories c ON c.category_id=p.category_id WHERE p.uuid=$1::uuid AND p.deleted_at IS NULL`,[id])).rows[0];
    if(!row)throw new AppError(404,'PRODUCT_NOT_FOUND','Không tìm thấy sản phẩm.');
    return {...row,basePrice:wholeVnd(row.basePrice).toString(),skus:row.skus.map(s=>({...s,price:wholeVnd(s.price).toString()})),createdAt:utcTimestamp(row.createdAt)};
  }
  async saveCategory(db:PoolClient,id:string|null,input:CategoryInput) {
    const slug=`category-${randomUUID()}`;
    if(id){const rows=await this.query(db,`UPDATE public.categories SET category_name=$2,description=$3,sort_order=$4,status=$5,
      parent_category_id=(SELECT category_id FROM public.categories WHERE uuid=$6::uuid AND deleted_at IS NULL),updated_at=CURRENT_TIMESTAMP WHERE uuid=$1::uuid AND deleted_at IS NULL RETURNING uuid`,[id,input.categoryName,input.description,input.sortOrder,input.status,input.parentCategoryId]);
      if(!rows.rows.length)throw new AppError(404,'CATEGORY_NOT_FOUND','Không tìm thấy danh mục.');return id;}
    return (await this.query<{id:string}>(db,`INSERT INTO public.categories(category_name,category_slug,description,sort_order,status,parent_category_id)
      VALUES($1,$2,$3,$4,$5,(SELECT category_id FROM public.categories WHERE uuid=$6::uuid AND deleted_at IS NULL)) RETURNING uuid::text AS id`,[input.categoryName,slug,input.description,input.sortOrder,input.status,input.parentCategoryId])).rows[0]!.id;
  }
  async saveProduct(db:PoolClient,id:string|null,input:ProductInput) {
    const old=id?(await this.query<{id:string;sellerId:string;categoryId:string}>(db,'SELECT product_id::text AS id,seller_id::text AS "sellerId",category_id::text AS "categoryId" FROM public.products WHERE uuid=$1::uuid AND deleted_at IS NULL FOR UPDATE',[id])).rows[0]:null;
    if(id&&!old)throw new AppError(404,'PRODUCT_NOT_FOUND','Không tìm thấy sản phẩm.');
    const seller=(await this.query<{id:string}>(db,`SELECT u.user_id::text AS id FROM public.users u WHERE u.uuid=$1::uuid AND u.deleted_at IS NULL
      AND (u.user_id=$2::bigint OR (u.status='ACTIVE' AND EXISTS(SELECT 1 FROM public.user_roles ur JOIN public.roles r ON r.role_id=ur.role_id WHERE ur.user_id=u.user_id AND r.role_code='SELLER' AND r.deleted_at IS NULL))) FOR SHARE`,[input.sellerId,old?.sellerId??null])).rows[0];
    if(!seller)throw new AppError(409,'SELLER_UNAVAILABLE','Người bán không tồn tại hoặc chưa hoạt động.');
    const category=(await this.query<{id:string}>(db,"SELECT category_id::text AS id FROM public.categories WHERE uuid=$1::uuid AND deleted_at IS NULL AND (status='ACTIVE' OR category_id=$2::bigint) FOR SHARE",[input.categoryId,old?.categoryId??null])).rows[0];
    if(!category)throw new AppError(409,'CATEGORY_UNAVAILABLE','Danh mục không còn hoạt động.');
    const values=[seller.id,category.id,input.productName,input.description,input.conditionType,input.status,input.listingType,input.basePrice,input.brand,input.weightGrams];
    let internal:string;
    if(old){
      if(old.sellerId!==seller.id)throw new AppError(409,'SELLER_CHANGE_DENIED','Không được đổi người bán của sản phẩm đã tạo.');
      internal=old.id;
      if((await this.query(db,"SELECT auction_id FROM public.auctions WHERE product_id=$1::bigint AND status IN ('ACTIVE','SCHEDULED') LIMIT 1",[internal])).rows.length)throw new AppError(409,'PRODUCT_AUCTION_LOCKED','Sản phẩm có phiên đấu giá đang diễn ra hoặc đã lên lịch.');
      await this.query(db,`UPDATE public.products SET category_id=$2::bigint,product_name=$3,description=$4,condition_type=$5,status=$6::varchar,listing_type=$7,base_price=$8::numeric,brand=NULLIF($9,''),weight_grams=$10,updated_at=CURRENT_TIMESTAMP,
        published_at=CASE WHEN $6::varchar='ACTIVE' THEN COALESCE(published_at,CURRENT_TIMESTAMP) ELSE published_at END WHERE product_id=$11::bigint AND seller_id=$1::bigint`,[...values,internal]);
    } else {
      const row=(await this.query<{id:string;uuid:string}>(db,`INSERT INTO public.products(seller_id,category_id,product_name,description,condition_type,status,listing_type,base_price,brand,weight_grams,slug,currency,published_at)
        VALUES($1::bigint,$2::bigint,$3,$4,$5,$6::varchar,$7,$8::numeric,NULLIF($9,''),$10,$11,'VND',CASE WHEN $6::varchar='ACTIVE' THEN CURRENT_TIMESTAMP ELSE NULL END) RETURNING product_id::text AS id,uuid::text`,[...values,`product-${randomUUID()}`])).rows[0]!;internal=row.id;id=row.uuid;
    }
    await this.saveSkus(db,internal,input);
    await this.query(db,'DELETE FROM public.product_images WHERE product_id=$1::bigint',[internal]);
    for(const [index,img] of input.images.entries())await this.query(db,'INSERT INTO public.product_images(product_id,image_url,alt_text,sort_order,is_primary) VALUES($1::bigint,$2,$3,$4,$5)',[internal,img.imageUrl,img.altText,index,index===0]);
    return id!;
  }
  private async saveSkus(db:PoolClient,product:string,input:ProductInput) {
    const existing=(await this.query<{code:string}>(db,'SELECT sku_code AS code FROM public.product_skus WHERE product_id=$1::bigint',[product])).rows;
    if(existing.some(s=>!input.skus.some(v=>v.skuCode===s.code)))throw new AppError(409,'SKU_REMOVE_DENIED','Giữ lại mã SKU hiện có; có thể đổi trạng thái thành ngừng hoạt động.');
    for(const sku of input.skus){
      const owner=(await this.query<{id:string}>(db,'SELECT product_id::text AS id FROM public.product_skus WHERE lower(sku_code)=lower($1) FOR UPDATE',[sku.skuCode])).rows[0];
      if(owner&&owner.id!==product)throw new AppError(409,'SKU_EXISTS','Mã SKU đã được dùng cho sản phẩm khác.');
      if(owner)await this.query(db,'UPDATE public.product_skus SET variant_name=$2,price=$3::numeric,status=$4,updated_at=CURRENT_TIMESTAMP WHERE sku_code=$1 AND product_id=$5::bigint',[sku.skuCode,sku.variantName,sku.price,sku.status,product]);
      else await this.query(db,"INSERT INTO public.product_skus(product_id,sku_code,variant_name,price,status,attributes,weight_grams) VALUES($1::bigint,$2,$3,$4::numeric,$5,'{}',$6)",[product,sku.skuCode,sku.variantName,sku.price,sku.status,input.weightGrams]);
    }
  }
  async delete(db:PoolClient,kind:'PRODUCT'|'CATEGORY',id:string) {
    if(kind==='PRODUCT'){
      const product=(await this.query<{id:string}>(db,'SELECT product_id::text AS id FROM public.products WHERE uuid=$1::uuid AND deleted_at IS NULL FOR UPDATE',[id])).rows[0];
      if(!product)throw new AppError(404,'PRODUCT_NOT_FOUND','Không tìm thấy sản phẩm.');
      const ordered=(await this.query(db,'SELECT order_item_id FROM public.order_items WHERE product_id=$1::bigint LIMIT 1',[product.id])).rows.length;
      const auction=(await this.query(db,"SELECT auction_id FROM public.auctions WHERE product_id=$1::bigint AND status IN ('ACTIVE','SCHEDULED') LIMIT 1",[product.id])).rows.length;
      if(auction||(ordered&&!await this.policy(db,'ALLOW_PRODUCT_DELETE_WITH_ORDER',false)))throw new AppError(409,'PRODUCT_IN_USE','Không thể xóa sản phẩm đã có đơn hàng hoặc có phiên đấu giá đang hoạt động.');
      await this.query(db,"UPDATE public.products SET deleted_at=CURRENT_TIMESTAMP,status='INACTIVE',updated_at=CURRENT_TIMESTAMP WHERE uuid=$1::uuid",[id]);return;
    }
    const category=(await this.query<{id:string}>(db,'SELECT category_id::text AS id FROM public.categories WHERE uuid=$1::uuid AND deleted_at IS NULL FOR UPDATE',[id])).rows[0];
    if(!category)throw new AppError(404,'CATEGORY_NOT_FOUND','Không tìm thấy danh mục.');
    const child=(await this.query(db,'SELECT category_id FROM public.categories WHERE parent_category_id=$1::bigint AND deleted_at IS NULL LIMIT 1',[category.id])).rows.length;
    const product=(await this.query(db,'SELECT product_id FROM public.products WHERE category_id=$1::bigint AND deleted_at IS NULL LIMIT 1',[category.id])).rows.length;
    if(child||(product&&!await this.policy(db,'ALLOW_CATEGORY_DELETE_WITH_PRODUCT',false)))throw new AppError(409,'CATEGORY_IN_USE','Không thể xóa danh mục còn sản phẩm hoặc danh mục con.');
    await this.query(db,"UPDATE public.categories SET deleted_at=CURRENT_TIMESTAMP,status='INACTIVE',updated_at=CURRENT_TIMESTAMP WHERE uuid=$1::uuid",[id]);
  }
  async record(db:PoolClient,actor:string,kind:'PRODUCT'|'CATEGORY',id:string,action:'CREATE'|'UPDATE'|'DELETE',meta:RequestMeta) {
    const eventId=randomUUID(),type=`${kind==='PRODUCT'?'Product':'Category'}${action==='CREATE'?'Created':action==='UPDATE'?'Updated':'Deleted'}`;
    const payload=JSON.stringify({[kind==='PRODUCT'?'productId':'categoryId']:id});
    await this.query(db,'INSERT INTO public.audit_logs(actor_user_id,action,entity_type,entity_id,ip_address,user_agent) VALUES($1::bigint,$2,$3,$4,$5,$6)',[actor,`${kind}.${action}`,kind,id,meta.ip,meta.userAgent]);
    await this.query(db,'INSERT INTO public.event_logs(event_id,event_type,aggregate_type,aggregate_id,operator_user_id,message,payload,trace_id,occurred_at) VALUES($1,$2::varchar,$3,$4,$5::bigint,$2::varchar,$6,$7,CURRENT_TIMESTAMP)',[eventId,type,kind,id,actor,payload,meta.traceId]);
    await this.query(db,'INSERT INTO public.integration_outbox(event_id,event_type,aggregate_type,aggregate_id,payload,correlation_id) VALUES($1::uuid,$2,$3,$4,$5,$6)',[eventId,type,kind,id,payload,meta.traceId]);
  }
}
