import { z } from 'zod';
const money=z.string().regex(/^(0|[1-9]\d{0,11})$/,'Giá phải là số nguyên VNĐ không âm, tối đa 12 chữ số.');
export const catalogId=z.uuid();
export const categoryInputDto=z.object({
  categoryName:z.string().trim().min(1,'Vui lòng nhập tên danh mục.').max(255),
  parentCategoryId:catalogId.nullable().default(null), description:z.string().trim().max(5000).default(''),
  sortOrder:z.number().int().min(0).max(2147483647).default(0),status:z.enum(['ACTIVE','INACTIVE']).default('ACTIVE'),
}).strict();
export const productInputDto=z.object({
  sellerId:catalogId,categoryId:catalogId,productName:z.string().trim().min(3).max(255),
  description:z.string().trim().min(1).max(5000),basePrice:money,
  conditionType:z.enum(['NEW','LIKE_NEW','USED','REFURBISHED']),status:z.enum(['DRAFT','ACTIVE','INACTIVE']),
  listingType:z.enum(['FIXED_PRICE','AUCTION','BOTH']),brand:z.string().trim().max(120).default(''),
  weightGrams:z.number().int().min(1).max(2147483647).nullable().default(null),
  skus:z.array(z.object({skuCode:z.string().trim().regex(/^[A-Za-z0-9_-]{1,100}$/),variantName:z.string().trim().min(1).max(255),price:money,status:z.enum(['ACTIVE','INACTIVE','OUT_OF_STOCK'])}).strict()).min(1),
  images:z.array(z.object({imageUrl:z.string().max(1000).refine(value=>{
    if(/^\/api\/v1\/seller\/products\/images\/[a-f0-9]{32}\.(jpg|png|webp)$/.test(value))return true;
    try{return new URL(value).protocol==='https:';}catch{return false;}
  },'Cần URL ảnh HTTPS hoặc đường dẫn ảnh hợp lệ của hệ thống.'),altText:z.string().trim().max(255).default('')}).strict()).max(5),
}).strict().superRefine((input,ctx)=>{
  const codes=input.skus.map(s=>s.skuCode.toLowerCase());
  if(new Set(codes).size!==codes.length)ctx.addIssue({code:'custom',path:['skus'],message:'Mã SKU không được trùng nhau.'});
});
export const catalogQueryDto=z.object({
  q:z.string().trim().max(100).default(''),status:z.enum(['ALL','DRAFT','ACTIVE','INACTIVE']).default('ALL'),
  categoryId:catalogId.optional(),listingType:z.enum(['FIXED_PRICE','AUCTION','BOTH']).optional(),
  sort:z.enum(['newest','name','price_asc','price_desc']).default('newest'),
  page:z.coerce.number().int().min(1).max(100000).default(1),pageSize:z.coerce.number().int().min(1).max(50).default(12),
}).strict();
export type CategoryInput=z.infer<typeof categoryInputDto>;
export type ProductInput=z.infer<typeof productInputDto>;
export type CatalogQuery=z.infer<typeof catalogQueryDto>;
