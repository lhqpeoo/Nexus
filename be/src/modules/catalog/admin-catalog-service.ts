import { AppError } from '../../shared/errors.js';
import type { RequestMeta } from '../user/types/auth.js';
import type { CatalogStore, AdminCategory } from './admin-catalog-types.js';
import type { CatalogQuery, CategoryInput, ProductInput } from './admin-catalog-dto.js';
import type { ProductImageService } from './product-image-service.js';

export function validateCategoryTree(rows:AdminCategory[],id:string|null,input:CategoryInput,maxDepth:number) {
  if(!Number.isInteger(maxDepth)||maxDepth<1||maxDepth>3)throw new AppError(503,'INVALID_POLICY','Cấu hình số cấp danh mục không hợp lệ.');
  if(id&&!rows.some(r=>r.categoryId===id))throw new AppError(404,'CATEGORY_NOT_FOUND','Không tìm thấy danh mục.');
  if(input.parentCategoryId&&!rows.some(r=>r.categoryId===input.parentCategoryId))throw new AppError(409,'CATEGORY_PARENT_MISSING','Danh mục cha không tồn tại.');
  const key=id??'new-category',parents=new Map(rows.map(r=>[r.categoryId,r.parentCategoryId]));parents.set(key,input.parentCategoryId);
  for(const node of parents.keys()){
    let current:string|null=node,depth=0;const seen=new Set<string>();
    while(current){
      if(seen.has(current))throw new AppError(409,'CATEGORY_CYCLE','Danh mục cha tạo thành vòng lặp.');
      seen.add(current);depth++;current=parents.get(current)??null;
      if(depth>maxDepth)throw new AppError(409,'CATEGORY_DEPTH','Cây danh mục vượt quá số cấp cho phép.');
    }
  }
}
export class AdminCatalogService {
  constructor(private store:CatalogStore,private images?:ProductImageService) {}
  categories(){return this.store.transaction(async db=>{
    const rows=await this.store.categories(db),sort=await this.store.policy(db,'CATEGORY_DEFAULT_SORT','NAME_ASC');
    return sort==='NAME_ASC'?rows:rows.sort((a,b)=>a.sortOrder-b.sortOrder||a.categoryName.localeCompare(b.categoryName));
  });}
  options(){return this.store.transaction(async db=>({sellers:await this.store.sellers(db),maxImages:await this.store.policy(db,'MAX_PRODUCT_IMAGES',5)}));}
  productCategories(){return this.store.transaction(db=>this.store.productCategories(db));}
  list(query:CatalogQuery){return this.store.transaction(db=>this.store.list(db,query));}
  detail(id:string){return this.store.transaction(db=>this.store.detail(db,id));}
  saveCategory(actor:string,id:string|null,input:CategoryInput,meta:RequestMeta){return this.store.transaction(async db=>{
    validateCategoryTree(await this.store.categories(db),id,input,Number(await this.store.policy(db,'CATEGORY_MAX_LEVEL',3)));
    const result=await this.store.saveCategory(db,id,input);await this.store.record(db,actor,'CATEGORY',result,id?'UPDATE':'CREATE',meta);return {categoryId:result};
  });}
  saveProduct(actor:string,id:string|null,input:ProductInput,meta:RequestMeta){return this.store.transaction(async db=>{
    const limit=Number(await this.store.policy(db,'MAX_PRODUCT_IMAGES',5));
    if(input.images.length>limit)throw new AppError(400,'TOO_MANY_IMAGES','Số ảnh vượt quá giới hạn hệ thống.');
    const allowed=String(await this.store.policy(db,'PRODUCT_STATUSES','DRAFT, ACTIVE, INACTIVE')).split(',').map(s=>s.trim());
    if(!allowed.includes(input.status))throw new AppError(400,'INVALID_PRODUCT_STATUS','Trạng thái không được cấu hình cho sản phẩm.');
    if(input.listingType!=='FIXED_PRICE'&&!await this.store.policy(db,'PRODUCT_AUCTION_ENABLED',true))throw new AppError(409,'AUCTION_DISABLED','Đăng sản phẩm đấu giá hiện bị tắt.');
    const result=await this.store.saveProduct(db,id,input);await this.store.record(db,actor,'PRODUCT',result,id?'UPDATE':'CREATE',meta);return {productId:result};
  });}
  delete(actor:string,kind:'PRODUCT'|'CATEGORY',id:string,meta:RequestMeta){return this.store.transaction(async db=>{
    await this.store.delete(db,kind,id);await this.store.record(db,actor,kind,id,'DELETE',meta);return {deleted:true};
  });}
  upload(bytes:unknown,mime:string){
    if(!this.images)throw new AppError(503,'UPLOAD_UNAVAILABLE','Dịch vụ ảnh chưa được cấu hình.');
    return this.images.upload(bytes,mime);
  }
}
