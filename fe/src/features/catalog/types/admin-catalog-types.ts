export interface AdminCategory {categoryId:string;parentCategoryId:string|null;categoryName:string;categorySlug:string;description:string|null;sortOrder:number;status:string;productCount:number}
export type ProductCategoryOption=Pick<AdminCategory,'categoryId'|'categoryName'|'status'>;
export interface AdminProduct {productId:string;sellerId:string;sellerName:string;categoryId:string;categoryName:string;productName:string;basePrice:string;status:string;listingType:string;imageUrl:string|null;createdAt:string}
export interface ProductSkuInput {skuCode:string;variantName:string;price:string;status:string}
export interface ProductImageInput {imageUrl:string;altText:string}
export interface ProductInput {sellerId:string;categoryId:string;productName:string;description:string;basePrice:string;status:string;listingType:string;conditionType:string;brand:string;weightGrams:number|null;skus:ProductSkuInput[];images:ProductImageInput[]}
export interface AdminProductDetail extends AdminProduct {description:string;conditionType:string;brand:string;weightGrams:number|null;skus:ProductSkuInput[];images:ProductImageInput[]}
export interface CategoryInput {categoryName:string;parentCategoryId:string|null;description:string;sortOrder:number;status:string}
export interface CatalogPage {items:AdminProduct[];totalItems:number;page:number;pageSize:number;totalPages:number}
export interface ProductFilters {q:string;status:string;categoryId:string;listingType:string;sort:string;page:number}
export interface CatalogOptions {sellers:{sellerId:string;sellerName:string}[];maxImages:number}
