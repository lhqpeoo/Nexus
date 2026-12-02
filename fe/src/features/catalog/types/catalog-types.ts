// ============================================================================
// 1. DOMAIN ENUMS & UNION TYPES (Synced with AGENT_CORE.md & Supabase Schema)
// ============================================================================

export type CategoryStatus = 'ACTIVE' | 'INACTIVE';

/** SRS: PRODUCT_STATUSES = 'DRAFT, ACTIVE, INACTIVE' */
export type ProductStatus = 'DRAFT' | 'ACTIVE' | 'INACTIVE';

export type ProductConditionType = 'NEW' | 'LIKE_NEW' | 'USED' | 'REFURBISHED';

export type ProductListingType = 'FIXED_PRICE' | 'AUCTION' | 'BOTH';

export type SkuStatus = 'ACTIVE' | 'INACTIVE' | 'OUT_OF_STOCK';

export type SellerTrustLevel = 'LOW' | 'STANDARD' | 'HIGH' | 'VERIFIED';

export type CurrencyCode = 'VND' | string;

export type IsoTimestamp = string | Date;

export type CatalogSortOption =
  | 'NEWEST'
  | 'PRICE_ASC'
  | 'PRICE_DESC'
  | 'NAME_ASC'
  | 'REPUTATION_DESC';

// ============================================================================
// 2. STANDARDIZED API ENVELOPE & PAGINATION (AGENT_BACKEND.md Section 6.1)
// ============================================================================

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

// ============================================================================
// 3. CATEGORY INTERFACES (Table: public.categories — Max Depth = 3)
// ============================================================================

/** Base 1-to-1 mapping with public.categories */
export interface CategoryBase {
  categoryId: string;
  parentCategoryId: string | null;
  categoryName: string;
  categorySlug: string;
  description: string | null;
  sortOrder: number;
  status: CategoryStatus | string;
  createdAt?: IsoTimestamp;
  updatedAt?: IsoTimestamp;
}

/**
 * Optimized Category DTO for UI Components (Category Tree, Sidebar Filter, Breadcrumb)
 */
export interface CategoryResponse extends CategoryBase {
  /** Hierarchy level (1..3, enforced by CATEGORY_MAX_LEVEL = 3) */
  level: number;
  /** Number of active products in this category */
  productCount: number;
  /** Nested child categories for hierarchical menu/tree */
  children: CategoryResponse[];
}

// ============================================================================
// 4. PRODUCT IMAGE & SKU INTERFACES (public.product_images & public.product_skus)
// ============================================================================

/**
 * Mapped from public.product_images
 * Enforces MAX_PRODUCT_IMAGES = 5 per product in UI/Domain
 */
export interface ProductImageResponse {
  imageId: string;
  productId: string;
  imageUrl: string;
  altText: string | null;
  sortOrder: number;
  isPrimary: boolean;
  createdAt?: IsoTimestamp;
}

/**
 * Mapped from public.product_skus + JOIN public.inventory & public.warehouses
 * Note: availableQuantity is a PostgreSQL GENERATED column:
 * (total_quantity - reserved_quantity) - unavailable_quantity
 */
export interface ProductSkuResponse {
  skuId: string;
  productId: string;
  skuCode: string;
  variantName: string;
  /** Parsed JSON object from public.product_skus.attributes (text) */
  attributes: Record<string, unknown> | null;
  price: number | string;
  weightGrams: number | null;
  status: SkuStatus | string;
  /** Aggregated or warehouse-specific available stock from public.inventory */
  availableQuantity: number;
  warehouseId?: string | null;
  warehouseCode: string | null;
  warehouseName: string | null;
  createdAt?: IsoTimestamp;
  updatedAt?: IsoTimestamp;
}

// ============================================================================
// 5. PRODUCT INTERFACES FOR BUYER UI (public.products + Joined Context)
// ============================================================================

/**
 * Reusable Product Card / List Item interface (`ProductResponse`).
 * Used by: BuyerProductCard, BuyerCatalogView (Grid/List), BuyerStorefrontHome, Related Products.
 */
export interface ProductResponse {
  // --- Core columns from public.products ---
  productId: string;
  sellerId: string;
  categoryId: string;
  productName: string;
  slug: string;
  description: string | null;
  conditionType: ProductConditionType | string;
  status: ProductStatus | string;
  listingType: ProductListingType | string;
  basePrice: number | string;
  currency: CurrencyCode;
  brand: string | null;
  weightGrams: number | null;
  viewCount: number;
  soldCount: number;
  publishedAt?: IsoTimestamp | null;
  createdAt: string;
  updatedAt?: IsoTimestamp;

  // --- Joined Category snapshot (public.categories) ---
  categoryName: string;
  categorySlug: string;

  // --- Joined Seller & Reputation snapshot (public.users + public.reputation_summaries) ---
  sellerName: string;
  sellerReputationScore: number;
  sellerTrustLevel: SellerTrustLevel | string;

  // --- Joined Primary Display & Inventory Summary (product_images + product_skus + inventory) ---
  primaryImageUrl: string | null;
  primarySkuCode: string | null;
  primaryVariantName: string | null;
  availableQuantity: number;
  warehouseName: string | null;
}

/**
 * Full Product Detail interface (`ProductDetailResponse`).
 * Extends ProductResponse so all summary UI helpers/badges work seamlessly,
 * while adding the complete SKU list and Image gallery for BuyerProductDetailView.
 */
export interface ProductDetailResponse extends ProductResponse {
  images: ProductImageResponse[];
  skus: ProductSkuResponse[];
}

// ============================================================================
// 6. BACKWARD-COMPATIBLE ALIASES & FILTER STATE FOR EXISTING COMPONENTS
// ============================================================================

export type CatalogCategoryNode = CategoryResponse;
export type CatalogProductImage = ProductImageResponse;
export type CatalogProductSku = ProductSkuResponse;
export type CatalogProductSummary = ProductResponse;
export type CatalogProductDetail = ProductDetailResponse;
export type PaginatedCatalogProducts = PaginatedResponse<ProductResponse>;

export interface CatalogFilterState {
  search: string;
  categorySlug: string;
  conditionType: ProductConditionType | 'ALL' | string;
  trustLevel: SellerTrustLevel | 'ALL' | string;
  minPrice: number;
  maxPrice: number;
  sortBy: CatalogSortOption;
  page: number;
  pageSize: number;
}
