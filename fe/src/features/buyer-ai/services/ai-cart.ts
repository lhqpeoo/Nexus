import type { ProductDetailResponse } from '../../catalog/types/catalog-types';

export function aiCartOptions(detail: ProductDetailResponse, productId: string) {
  if (detail.productId !== productId || detail.status !== 'ACTIVE' || !['FIXED_PRICE', 'BOTH'].includes(detail.listingType)) {
    throw new Error('Sản phẩm không còn hỗ trợ mua trực tiếp.');
  }
  return detail.skus.filter(s => s.productId === productId && s.status === 'ACTIVE' && Number.isSafeInteger(s.availableQuantity) && s.availableQuantity > 0 &&
    Number.isSafeInteger(Number(s.price)) && Number(s.price) >= 0);
}
