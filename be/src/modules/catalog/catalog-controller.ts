import type { Request, Response } from 'express';
import { ZodError } from 'zod';
import { AppError } from '../../shared/errors.js';
import {
  categoryIdentifierParamDto,
  listProductsQueryDto,
  productIdentifierParamDto,
} from './catalog-dto.js';
import type { CatalogService } from './catalog-service.js';
import type { ApiResponseEnvelope } from './catalog-types.js';

function createEnvelope<T>(
  res: Response,
  data: T,
  statusCode = 200,
  message = 'Success',
): ApiResponseEnvelope<T> {
  return {
    statusCode,
    message,
    data,
    timestamp: new Date().toISOString(),
    traceId: String(res.locals.traceId ?? ''),
  };
}

function handleControllerError(error: unknown, res: Response): void {
  if (error instanceof ZodError) {
    const errors = error.issues.map(issue => ({
      field: issue.path.join('.') || 'query',
      message: issue.message,
    }));
    res.status(400).json({
      ...createEnvelope(res, null, 400, 'Dữ liệu truy vấn không hợp lệ.'),
      errors,
    });
    return;
  }

  if (error instanceof AppError) {
    res
      .status(error.status)
      .json(createEnvelope(res, null, error.status, error.message));
    return;
  }

  res
    .status(500)
    .json(
      createEnvelope(
        res,
        null,
        500,
        'Không thể truy vấn dữ liệu danh mục/sản phẩm. Vui lòng thử lại sau.',
      ),
    );
}

export class CatalogController {
  constructor(private readonly service: CatalogService) {}

  /** GET /api/v1/categories */
  listCategories = async (_req: Request, res: Response): Promise<void> => {
    try {
      const categories = await this.service.getCategoryTree();
      res.status(200).json(createEnvelope(res, categories, 200, 'Lấy danh sách danh mục thành công.'));
    } catch (error: unknown) {
      handleControllerError(error, res);
    }
  };

  /** GET /api/v1/categories/:categoryId */
  getCategoryDetail = async (req: Request, res: Response): Promise<void> => {
    try {
      const { categoryId } = categoryIdentifierParamDto.parse(req.params);
      const category = await this.service.getCategoryByIdOrSlug(categoryId);
      res.status(200).json(createEnvelope(res, category, 200, 'Lấy thông tin danh mục thành công.'));
    } catch (error: unknown) {
      handleControllerError(error, res);
    }
  };

  /** GET /api/v1/products */
  listProducts = async (req: Request, res: Response): Promise<void> => {
    try {
      const query = listProductsQueryDto.parse(req.query);
      const result = await this.service.listProducts(query);
      res.status(200).json(createEnvelope(res, result, 200, 'Lấy danh sách sản phẩm thành công.'));
    } catch (error: unknown) {
      handleControllerError(error, res);
    }
  };

  /** GET /api/v1/products/:productId */
  getProductDetail = async (req: Request, res: Response): Promise<void> => {
    try {
      const { productId } = productIdentifierParamDto.parse(req.params);
      const product = await this.service.getProductDetail(productId);
      res.status(200).json(createEnvelope(res, product, 200, 'Lấy chi tiết sản phẩm thành công.'));
    } catch (error: unknown) {
      handleControllerError(error, res);
    }
  };
}
