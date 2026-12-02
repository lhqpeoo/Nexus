import { AppError } from '../../shared/errors.js';
import type { ListProductsQueryInput } from './catalog-dto.js';
import type { CatalogRepository } from './catalog-repository.js';
import type {
  CatalogCategoryNode,
  CatalogProductDetail,
  PaginatedCatalogProducts,
} from './catalog-types.js';

const CATEGORY_MAX_LEVEL = 3;

export class CatalogService {
  constructor(private readonly repository: Pick<CatalogRepository, keyof CatalogRepository>) {}

  async getCategoryTree(): Promise<CatalogCategoryNode[]> {
    const flatList = await this.repository.listActiveCategories();
    const byId = new Map<string, CatalogCategoryNode>();
    for (const item of flatList) {
      byId.set(item.categoryId, { ...item, children: [] });
    }

    const roots: CatalogCategoryNode[] = [];
    for (const item of byId.values()) {
      if (!item.parentCategoryId || !byId.has(item.parentCategoryId)) {
        item.level = 1;
        roots.push(item);
        continue;
      }
      const parent = byId.get(item.parentCategoryId)!;
      const nextLevel = Math.min(CATEGORY_MAX_LEVEL, parent.level + 1);
      item.level = nextLevel;
      parent.children.push(item);
    }

    const sortByNameAsc = (nodes: CatalogCategoryNode[]) => {
      nodes.sort((a, b) => {
        if (a.sortOrder !== b.sortOrder) {
          return a.sortOrder - b.sortOrder;
        }
        return a.categoryName.localeCompare(b.categoryName, 'vi');
      });
      for (const node of nodes) {
        if (node.children.length > 0) {
          sortByNameAsc(node.children);
        }
      }
    };

    sortByNameAsc(roots);
    return roots;
  }

  async getCategoryByIdOrSlug(identifier: string): Promise<CatalogCategoryNode> {
    const flatList = await this.repository.listActiveCategories();
    const match = flatList.find(
      c => c.categoryId === identifier || c.categorySlug === identifier
    );
    if (!match) {
      throw new AppError(404, 'CATEGORY_NOT_FOUND', 'Không tìm thấy danh mục sản phẩm.');
    }
    return match;
  }

  async listProducts(filters: ListProductsQueryInput): Promise<PaginatedCatalogProducts> {
    const page = filters.page ?? 1;
    const pageSize = filters.limit ?? filters.pageSize ?? 12;
    const { items, totalItems } = await this.repository.listProductsPaginated(
      filters,
      page,
      pageSize,
    );
    const totalPages = Math.max(1, Math.ceil(totalItems / pageSize));

    return {
      items,
      totalItems,
      page,
      pageSize,
      totalPages,
    };
  }

  async getProductDetail(identifier: string): Promise<CatalogProductDetail> {
    const product = await this.repository.findProductByIdOrSlug(identifier);
    if (!product) {
      throw new AppError(404, 'PRODUCT_NOT_FOUND', 'Không tìm thấy sản phẩm yêu cầu.');
    }
    return product;
  }
}
