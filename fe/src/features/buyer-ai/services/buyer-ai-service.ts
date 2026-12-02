import { ApiError, request } from '../../../api/client';
import type { AiAction, AiAuction, AiInput, AiProduct, AiReply } from '../types/buyer-ai-types';

const uuid = /^[a-f\d]{8}-[a-f\d]{4}-[a-f\d]{4}-[a-f\d]{4}-[a-f\d]{12}$/i;
const safeImage = (url: unknown) => typeof url === 'string' && /^(https:\/\/|\/api\/v1\/)/.test(url) ? url : null;
const invalidAction = () => new ApiError(502, 'AI_INVALID_ACTION', 'Chưa xác minh được thao tác AI. Vui lòng thử lại.');

export function parseAiReply(value: unknown): AiReply {
  const raw = value as Partial<AiReply> | null;
  if (!raw || typeof raw.answer !== 'string' || !raw.answer.trim() || raw.answer.length > 6000 || !Array.isArray(raw.products) || raw.products.length > 4) {
    throw new ApiError(502, 'AI_INVALID_RESPONSE', 'Phản hồi AI chưa hợp lệ. Vui lòng thử lại.');
  }
  const products: AiProduct[] = raw.products.map(product => {
    if (!product || typeof product.productId !== 'string' || !uuid.test(product.productId) ||
      typeof product.name !== 'string' || typeof product.price !== 'string' || !/^\d{1,16}(?:\.\d{1,2})?$/.test(product.price) ||
      typeof product.category !== 'string' || typeof product.listingType !== 'string' || !Number.isFinite(product.availableQuantity) || product.availableQuantity <= 0) {
      throw new ApiError(502, 'AI_INVALID_PRODUCT', 'Chưa tải được sản phẩm gợi ý. Vui lòng thử lại.');
    }
    return { ...product, imageUrl: safeImage(product.imageUrl),
      href: `/buyer/product/${encodeURIComponent(product.productId)}` };
  });
  if ((raw.auctions !== undefined && (!Array.isArray(raw.auctions) || raw.auctions.length > 4)) ||
    (raw.actions !== undefined && (!Array.isArray(raw.actions) || raw.actions.length > 4))) throw invalidAction();
  const auctions: AiAuction[] = (raw.auctions ?? []).map(auction => {
    if (!auction || typeof auction.auctionId !== 'string' || !uuid.test(auction.auctionId) || typeof auction.name !== 'string' ||
      typeof auction.code !== 'string' || !['SCHEDULED','ACTIVE','ENDED','SETTLED'].includes(auction.status) ||
      typeof auction.currentPrice !== 'string' || !/^\d{1,16}(?:\.\d{1,2})?$/.test(auction.currentPrice)) throw invalidAction();
    return { ...auction, imageUrl: safeImage(auction.imageUrl), href: `/buyer/auctions/${encodeURIComponent(auction.auctionId)}` };
  });
  const actions: AiAction[] = (raw.actions ?? []).map(action => {
    if (!action) throw invalidAction();
    if (action.type === 'OPEN_PAGE' && ['PRODUCTS','CART','ORDERS','AUCTIONS'].includes(action.page)) return { type: action.type, page: action.page };
    if ((action.type === 'OPEN_PRODUCT' || action.type === 'ADD_TO_CART') && Number.isInteger(action.quantity) && action.quantity >= 1 && action.quantity <= 99 &&
      products.some(p => p.productId === action.productId && (action.type !== 'ADD_TO_CART' || ['FIXED_PRICE','BOTH'].includes(p.listingType)))) {
      return { type: action.type, productId: action.productId, quantity: action.quantity };
    }
    if (action.type === 'OPEN_AUCTION' && auctions.some(a => a.auctionId === action.auctionId)) return { type: action.type, auctionId: action.auctionId };
    throw invalidAction();
  });
  return { answer: raw.answer.trim(), products, auctions, actions };
}

export const buyerAiService = {
  async status(signal?: AbortSignal): Promise<boolean> {
    const bounded = AbortSignal.any([AbortSignal.timeout(10000), ...(signal ? [signal] : [])]);
    try {
      const result = await request<{ available: boolean }>('/buyer/ai/status', { signal: bounded, cache: 'no-store' }, true);
      if (!result || typeof result.available !== 'boolean') throw new ApiError(502, 'AI_INVALID_RESPONSE', 'Không kiểm tra được trạng thái trợ lý AI.');
      return result.available;
    } catch (error) {
      if (bounded.aborted && !signal?.aborted) throw new ApiError(504, 'AI_STATUS_TIMEOUT', 'Kết nối trợ lý AI quá lâu. Vui lòng kết nối lại.');
      throw error;
    }
  },
  async send(input: AiInput, signal?: AbortSignal): Promise<AiReply> {
    return parseAiReply(await request<unknown>('/buyer/ai/messages', { method: 'POST', body: JSON.stringify(input), signal }, true));
  },
};
