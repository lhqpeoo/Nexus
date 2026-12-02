import { createHash, randomUUID } from 'node:crypto';
import { AppError } from '../../shared/errors.js';
import { wholeVnd } from '../../shared/utils/numeric-parser.js';
import type { RequestMeta } from '../user/types/auth.js';
import type { CreateSellerProductInput, SellerProductQuery, UpdateSellerProductInput } from './seller-product-dto.js';
import type { CreatedSellerProduct, SellerProductDetail, SellerProductStore } from './seller-product-types.js';
import type { ProductImageService } from './product-image-service.js';

export class SellerProductService {
  constructor(private store: SellerProductStore, private images?: ProductImageService) {}
  uploadImage(bytes: unknown, mime: string) {
    if (!this.images) throw new AppError(503, 'IMAGE_UPLOAD_UNAVAILABLE', 'Dịch vụ tải ảnh chưa được cấu hình.');
    return this.images.upload(bytes, mime);
  }
  readImage(name: string) {
    if (!this.images) throw new AppError(404, 'IMAGE_NOT_FOUND', 'Không tìm thấy ảnh.');
    return this.images.read(name);
  }
  options() { return this.store.transaction(tx => tx.options()); }
  list(sellerId: string, query: SellerProductQuery) { return this.store.transaction(tx => tx.list(sellerId, query)); }
  async getById(sellerId: string, productId: string): Promise<SellerProductDetail> {
    return this.store.transaction(async tx => {
      const product = await tx.getById(sellerId, productId);
      if (!product) throw new AppError(404, 'PRODUCT_NOT_FOUND', 'Không tìm thấy sản phẩm.');
      return product;
    });
  }
  update(sellerId: string, productId: string, input: UpdateSellerProductInput, meta: RequestMeta) {
    return this.store.transaction(tx => tx.updateProduct(sellerId, productId, input, meta));
  }
  updateStatus(sellerId: string, productId: string, status: 'ACTIVE' | 'INACTIVE' | 'DRAFT', meta: RequestMeta) {
    return this.store.transaction(tx => tx.updateStatus(sellerId, productId, status, meta));
  }
  delete(sellerId: string, productId: string, meta: RequestMeta) {
    return this.store.transaction(tx => tx.deleteProduct(sellerId, productId, meta));
  }
  create(sellerId: string, input: CreateSellerProductInput, key: string, meta: RequestMeta): Promise<CreatedSellerProduct> {
    const requestHash = createHash('sha256').update(JSON.stringify(input)).digest('hex');
    return this.store.transaction(async tx => {
      await tx.lock(`product-create:${sellerId}:${key}`);
      const previous = await tx.priorRequest(sellerId, key);
      if (previous) {
        if (previous.requestHash !== requestHash) throw new AppError(409, 'IDEMPOTENCY_CONFLICT', 'Yêu cầu này đã được dùng cho dữ liệu khác. Vui lòng tải lại form.');
        return previous.response;
      }
      const category = await tx.category(input.categoryId);
      if (!category) throw new AppError(409, 'CATEGORY_UNAVAILABLE', 'Danh mục không còn hoạt động. Vui lòng chọn lại.');
      if (input.images.length > await tx.maxImages()) throw new AppError(400, 'TOO_MANY_IMAGES', 'Số ảnh vượt quá giới hạn cho phép.');
      wholeVnd(input.basePrice);
      const skuCode = input.skuCode ?? `SKU-${randomUUID()}`;
      await tx.lock(`product-sku:${skuCode.toLowerCase()}`);
      if (await tx.skuExists(skuCode)) throw new AppError(409, 'SKU_EXISTS', 'Mã SKU đã được sử dụng. Vui lòng nhập mã khác.');
      const slug = `${input.productName.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/gi, 'd').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 200) || 'san-pham'}-${randomUUID()}`;
      const product = await tx.insertProduct(sellerId, input, slug, category.categoryId);
      const internalId = product.internalId;
      const skuId = await tx.insertSku(internalId, skuCode, input);
      await tx.insertImages(internalId, input.images);
      await tx.initializeStock(skuId, internalId, sellerId, input, key);
      await tx.record(sellerId, product.productId, meta);
      const result: CreatedSellerProduct = { ...product, skuId, skuCode, warehouseId: input.warehouseId,
        productName: input.productName, categoryId: category.uuid, categoryName: category.categoryName,
        basePrice: input.basePrice, status: input.status, quantity: input.quantity, imageUrl: input.images[0]?.imageUrl ?? null };
      await tx.saveRequest(sellerId, key, requestHash, result);
      return result;
    });
  }
}
