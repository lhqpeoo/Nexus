import type { PoolClient } from 'pg';
import type { RequestMeta } from '../user/types/auth.js';
import type { CategoryInput, ProductInput, CatalogQuery } from './admin-catalog-dto.js';
export interface AdminCategory {
  categoryId:string; parentCategoryId:string|null; categoryName:string; categorySlug:string;
  description:string|null; sortOrder:number; status:string; productCount:number;
}
export interface AdminProduct {
  productId:string; sellerId:string; sellerName:string; categoryId:string; categoryName:string;
  productName:string; basePrice:string; status:string; listingType:string; imageUrl:string|null; createdAt:string;
}
export interface AdminProductDetail extends AdminProduct {
  description:string; conditionType:string; brand:string; weightGrams:number|null;
  skus:{skuCode:string; variantName:string; price:string; status:string}[];
  images:{imageUrl:string; altText:string}[];
}
export interface CatalogPage { items:AdminProduct[]; totalItems:number; page:number; pageSize:number; totalPages:number }
export interface CatalogStore {
  productCategories(client:PoolClient):Promise<Pick<AdminCategory,'categoryId'|'categoryName'|'status'>[]>;
  sellers(client:PoolClient):Promise<{sellerId:string;sellerName:string}[]>;
  transaction<T>(work:(client:PoolClient)=>Promise<T>):Promise<T>;
  categories(client:PoolClient):Promise<AdminCategory[]>;
  list(client:PoolClient,query:CatalogQuery):Promise<CatalogPage>;
  detail(client:PoolClient,id:string):Promise<AdminProductDetail>;
  saveCategory(client:PoolClient,id:string|null,input:CategoryInput):Promise<string>;
  saveProduct(client:PoolClient,id:string|null,input:ProductInput):Promise<string>;
  delete(client:PoolClient,kind:'PRODUCT'|'CATEGORY',id:string):Promise<void>;
  record(client:PoolClient,actor:string,kind:'PRODUCT'|'CATEGORY',id:string,action:'CREATE'|'UPDATE'|'DELETE',meta:RequestMeta):Promise<void>;
  policy(client:PoolClient,key:string,fallback:number|boolean|string):Promise<number|boolean|string>;
}
