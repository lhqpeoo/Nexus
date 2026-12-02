import { useEffect, useState } from 'react';
import { useDebounce } from '../../../hooks/use-debounce';
import { catalogService } from '../services/catalog-service';
import type {
  CatalogFilterState,
  CatalogSortOption,
  CategoryResponse,
  ProductResponse,
} from '../types/catalog-types';

export const initialCatalogFilters: CatalogFilterState = {
  search: '',
  categorySlug: 'ALL',
  conditionType: 'ALL',
  trustLevel: 'ALL',
  minPrice: 0,
  maxPrice: 1500000000,
  sortBy: 'NEWEST',
  page: 1,
  pageSize: 12,
};

export function useCatalogProducts(initialCategory = 'ALL', initialSearch = '') {
  const [filters, setFilters] = useState<CatalogFilterState>(() => ({
    ...initialCatalogFilters,
    categorySlug: initialCategory || 'ALL',
    search: initialSearch || '',
  }));
  const [categories, setCategories] = useState<CategoryResponse[]>([]);
  const [products, setProducts] = useState<ProductResponse[]>([]);
  const [totalItems, setTotalItems] = useState(0);
  const [totalPages, setTotalPages] = useState(1);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [reloadTick, setReloadTick] = useState(0);

  const debouncedSearch = useDebounce(filters.search, 350);

  useEffect(() => {
    setFilters(prev => ({
      ...prev,
      categorySlug: initialCategory || 'ALL',
      search: initialSearch || prev.search,
      page: 1,
    }));
  }, [initialCategory, initialSearch]);

  useEffect(() => {
    const controller = new AbortController();
    void catalogService
      .getCategories(controller.signal)
      .then(envelope => {
        if (!controller.signal.aborted) {
          setCategories(envelope.data);
        }
      })
      .catch(() => {
        if (!controller.signal.aborted) {
          setCategories([]);
        }
      });
    return () => controller.abort();
  }, [reloadTick]);

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setError('');

    void catalogService
      .getProducts(
        {
          ...filters,
          search: debouncedSearch,
        },
        controller.signal
      )
      .then(envelope => {
        if (!controller.signal.aborted) {
          setProducts(envelope.data.items);
          setTotalItems(envelope.data.totalItems);
          setTotalPages(envelope.data.totalPages);
          setLoading(false);
        }
      })
      .catch(err => {
        if (!controller.signal.aborted) {
          setError(err instanceof Error ? err.message : 'Không thể tải danh sách sản phẩm.');
          setLoading(false);
        }
      });

    return () => controller.abort();
  }, [
    debouncedSearch,
    filters.categorySlug,
    filters.conditionType,
    filters.trustLevel,
    filters.minPrice,
    filters.maxPrice,
    filters.sortBy,
    filters.page,
    filters.pageSize,
    reloadTick,
  ]);

  const updateFilter = <K extends keyof CatalogFilterState>(
    key: K,
    value: CatalogFilterState[K]
  ) => {
    setFilters(prev => ({
      ...prev,
      [key]: value,
      page: key === 'page' ? (value as number) : 1,
    }));
  };

  const updateSort = (sortBy: CatalogSortOption) => {
    updateFilter('sortBy', sortBy);
  };

  const resetFilters = () => {
    setFilters(initialCatalogFilters);
  };

  const reload = () => {
    setReloadTick(t => t + 1);
  };

  return {
    filters,
    categories,
    products,
    totalItems,
    totalPages,
    loading,
    error,
    updateFilter,
    updateSort,
    resetFilters,
    reload,
    setFilters,
  };
}
