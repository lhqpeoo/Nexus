import type { CreateSellerProductInput, SellerProductQuery, UpdateSellerProductInput } from './seller-product-dto.js';
import type { RequestMeta } from '../user/types/auth.js';

export interface SellerProduct {
  productId: string; productName: string; categoryId: string; categoryName: string;
  basePrice: string; status: string; quantity: number; imageUrl: string | null; createdAt: string;
}
export interface CreatedSellerProduct extends SellerProduct { skuId: string; skuCode: string; warehouseId: string }
export interface SellerProductPage { items: SellerProduct[]; totalItems: number; page: number; pageSize: number; totalPages: number }
export interface SellerProductOptions { warehouses: { warehouseId: string; warehouseName: string; warehouseCode: string }[]; maxImages: number }
export interface SellerProductImage {
  imageId: string; imageUrl: string; altText: string; isPrimary: boolean; sortOrder: number;
}
export interface SellerProductSku {
  skuId: string; skuCode: string; variantName: string | null; price: string;
  weightGrams: number | null; quantity: number; status: string; warehouseId?: string | null; warehouseName?: string | null;
}
export interface SellerProductDetail extends SellerProduct {
  internalId: string; slug: string; description: string | null; conditionType: string;
  brand: string | null; weightGrams: number | null; warehouseId: string | null; warehouseName: string | null;
  skuId?: string; skuCode?: string; skus: SellerProductSku[]; images: SellerProductImage[]; updatedAt?: string;
}
export interface SellerProductTx {
  lock(key: string): Promise<void>;
  priorRequest(sellerId: string, key: string): Promise<{ requestHash: string; response: CreatedSellerProduct } | null>;
  saveRequest(sellerId: string, key: string, requestHash: string, response: CreatedSellerProduct): Promise<void>;
  category(categoryId: string): Promise<{ categoryId: string; categoryName: string; uuid: string } | null>;
  maxImages(): Promise<number>;
  skuExists(skuCode: string): Promise<boolean>;
  insertProduct(sellerId: string, input: CreateSellerProductInput, slug: string, internalCategoryId: string): Promise<{ productId: string; internalId: string; createdAt: string }>;
  insertSku(productId: string, skuCode: string, input: CreateSellerProductInput): Promise<string>;
  insertImages(productId: string, images: CreateSellerProductInput['images']): Promise<void>;
  initializeStock(skuId: string, productId: string, sellerId: string, input: CreateSellerProductInput, key: string): Promise<void>;
  record(sellerId: string, productId: string, meta: RequestMeta, action?: string): Promise<void>;
  list(sellerId: string, query: SellerProductQuery): Promise<SellerProductPage>;
  options(): Promise<SellerProductOptions>;
  getById(sellerId: string, productId: string): Promise<SellerProductDetail | null>;
  updateProduct(sellerId: string, productId: string, input: UpdateSellerProductInput, meta: RequestMeta): Promise<SellerProductDetail>;
  updateStatus(sellerId: string, productId: string, status: 'ACTIVE' | 'INACTIVE' | 'DRAFT', meta: RequestMeta): Promise<{ productId: string; status: string }>;
  deleteProduct(sellerId: string, productId: string, meta: RequestMeta): Promise<{ productId: string; deleted: boolean }>;
}
export interface SellerProductStore { transaction<T>(work: (tx: SellerProductTx) => Promise<T>): Promise<T> }

