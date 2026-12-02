export type CategoryStatus = 'ACTIVE' | 'INACTIVE';
export type ProductConditionType = 'NEW' | 'LIKE_NEW' | 'USED' | 'REFURBISHED';
export type ProductStatus = 'DRAFT' | 'ACTIVE' | 'INACTIVE';
export type ProductListingType = 'FIXED_PRICE' | 'AUCTION' | 'BOTH';
export type SkuStatus = 'ACTIVE' | 'INACTIVE' | 'OUT_OF_STOCK';
export type SellerTrustLevel = 'LOW' | 'STANDARD' | 'HIGH' | 'VERIFIED';

export interface ApiResponseEnvelope<T> {
  statusCode: number;
  message: string;
  data: T;
  timestamp: string;
  traceId: string;
}

export interface PaginatedResponse<T> {
  items: T[];
  totalItems: number;
  page: number;
  pageSize: number;
  totalPages: number;
}

export interface CategoryResponse {
  categoryId: string;
  parentCategoryId: string | null;
  categoryName: string;
  categorySlug: string;
  description: string | null;
  sortOrder: number;
  status: CategoryStatus | string;
  level: number;
  productCount: number;
  children: CategoryResponse[];
}

export interface ProductImageResponse {
  imageId: string;
  productId: string;
  imageUrl: string;
  altText: string | null;
  sortOrder: number;
  isPrimary: boolean;
}

export interface ProductSkuResponse {
  skuId: string;
  productId: string;
  skuCode: string;
  variantName: string;
  attributes: Record<string, unknown> | null;
  price: number;
  weightGrams: number | null;
  status: SkuStatus | string;
  availableQuantity: number;
  warehouseCode: string | null;
  warehouseName: string | null;
}

export interface ProductResponse {
  productId: string;
  sellerId: string;
  sellerName: string;
  sellerReputationScore: number;
  sellerTrustLevel: SellerTrustLevel | string;
  categoryId: string;
  categoryName: string;
  categorySlug: string;
  productName: string;
  slug: string;
  description: string | null;
  conditionType: ProductConditionType | string;
  status: ProductStatus | string;
  listingType: ProductListingType | string;
  basePrice: number;
  currency: string;
  brand: string | null;
  weightGrams: number | null;
  viewCount: number;
  soldCount: number;
  primaryImageUrl: string | null;
  primarySkuCode: string | null;
  primaryVariantName: string | null;
  availableQuantity: number;
  warehouseName: string | null;
  createdAt: string;
}

export interface ProductDetailResponse extends ProductResponse {
  images: ProductImageResponse[];
  skus: ProductSkuResponse[];
}

export type CatalogCategoryNode = CategoryResponse;
export type CatalogProductImage = ProductImageResponse;
export type CatalogProductSku = ProductSkuResponse;
export type CatalogProductSummary = ProductResponse;
export type CatalogProductDetail = ProductDetailResponse;
export type PaginatedCatalogProducts = PaginatedResponse<ProductResponse>;
