import { apiClient } from '../../../api/api-client';
import { parseSafeMoney } from '../../../utils/currency';
import type {
  ApiResponseEnvelope,
  CatalogFilterState,
  CategoryResponse,
  PaginatedResponse,
  ProductDetailResponse,
  ProductResponse,
  ProductSkuResponse,
} from '../types/catalog-types';

// ============================================================================
// 1. QUERY PARAMETERS INTERFACE (Supports page, limit/pageSize, categoryId...)
// ============================================================================

export interface ProductQueryParams extends Partial<CatalogFilterState> {
  page?: number;
  limit?: number;
  pageSize?: number;
  categoryId?: string;
  categorySlug?: string;
}

// ============================================================================
// 2. SAFE NUMERIC NORMALIZERS (PostgreSQL numeric/bigint -> JS number)
// ============================================================================

function normalizeProductSummary(product: ProductResponse): ProductResponse {
  return {
    ...product,
    basePrice: parseSafeMoney(product.basePrice, 0),
    sellerReputationScore: parseSafeMoney(product.sellerReputationScore, 85),
    viewCount: parseSafeMoney(product.viewCount, 0),
    soldCount: parseSafeMoney(product.soldCount, 0),
    availableQuantity: parseSafeMoney(product.availableQuantity, 0),
  };
}

function normalizeSku(sku: ProductSkuResponse): ProductSkuResponse {
  return {
    ...sku,
    price: parseSafeMoney(sku.price, 0),
    availableQuantity: parseSafeMoney(sku.availableQuantity, 0),
  };
}

function normalizeProductDetail(detail: ProductDetailResponse): ProductDetailResponse {
  return {
    ...normalizeProductSummary(detail),
    images: detail.images ?? [],
    skus: (detail.skus ?? []).map(normalizeSku),
  };
}

// ============================================================================
// 3. REAL API SERVICE (ZERO MOCK DATA — Powered by Axios apiClient)
// ============================================================================

export const catalogService = {
  /**
   * GET /api/v1/categories (or /api/v1/catalog/categories)
   * Fetches active category tree (up to 3 levels: CATEGORY_MAX_LEVEL = 3)
   */
  async getCategories(
    signal?: AbortSignal
  ): Promise<ApiResponseEnvelope<CategoryResponse[]>> {
    const response = await apiClient.get<ApiResponseEnvelope<CategoryResponse[]>>(
      '/categories',
      { signal }
    );
    return response.data;
  },

  /**
   * GET /api/v1/products (or /api/v1/catalog/products)
   * Supports query params: page, limit (or pageSize), categoryId, categorySlug,
   * search, conditionType, trustLevel, minPrice, maxPrice, sortBy.
   * The storefront only lists products available for purchase.
   */
  async getProducts(
    filters: ProductQueryParams = {},
    signal?: AbortSignal
  ): Promise<ApiResponseEnvelope<PaginatedResponse<ProductResponse>>> {
    const params: Record<string, string | number> = { inStockOnly: 'true' };

    if (filters.page !== undefined) {
      params.page = Math.max(1, filters.page);
    }

    const effectiveLimit = filters.limit ?? filters.pageSize;
    if (effectiveLimit !== undefined) {
      params.limit = effectiveLimit;
      params.pageSize = effectiveLimit;
    }

    if (filters.categoryId?.trim()) {
      params.categoryId = filters.categoryId.trim();
    } else if (filters.categorySlug && filters.categorySlug !== 'ALL') {
      if (/^\d+$/.test(filters.categorySlug)) {
        params.categoryId = filters.categorySlug;
      } else {
        params.categorySlug = filters.categorySlug;
      }
    }

    if (filters.search?.trim()) {
      params.search = filters.search.trim();
    }
    if (filters.conditionType && filters.conditionType !== 'ALL') {
      params.conditionType = filters.conditionType;
    }
    if (filters.trustLevel && filters.trustLevel !== 'ALL') {
      params.trustLevel = filters.trustLevel;
    }
    if (filters.minPrice !== undefined && filters.minPrice > 0) {
      params.minPrice = filters.minPrice;
    }
    if (filters.maxPrice !== undefined && filters.maxPrice < 1500000000) {
      params.maxPrice = filters.maxPrice;
    }
    if (filters.sortBy) {
      params.sortBy = filters.sortBy;
    }

    const response = await apiClient.get<
      ApiResponseEnvelope<PaginatedResponse<ProductResponse>>
    >('/products', { params, signal });

    const envelope = response.data;
    return {
      ...envelope,
      data: {
        ...envelope.data,
        items: (envelope.data.items ?? []).map(normalizeProductSummary),
      },
    };
  },

  /**
   * GET /api/v1/products/{id} (or /api/v1/catalog/products/{id})
   * Fetches full product detail including images[] and skus[] by ID or slug.
   */
  async getProductDetail(
    productIdOrSlug: string,
    signal?: AbortSignal
  ): Promise<ApiResponseEnvelope<ProductDetailResponse>> {
    const response = await apiClient.get<ApiResponseEnvelope<ProductDetailResponse>>(
      `/products/${encodeURIComponent(productIdOrSlug)}`,
      { signal }
    );

    const envelope = response.data;
    return {
      ...envelope,
      data: normalizeProductDetail(envelope.data),
    };
  },

  /**
   * Alias of getProductDetail for components calling getProductById(id)
   */
  async getProductById(
    id: string,
    signal?: AbortSignal
  ): Promise<ApiResponseEnvelope<ProductDetailResponse>> {
    return catalogService.getProductDetail(id, signal);
  },
};

export const productService = catalogService;
