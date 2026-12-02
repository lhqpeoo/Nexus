import type { AiAction, AiAuction, AiPage, AiProduct } from '../types/buyer-ai-types';

export const aiPages: Record<AiPage, { label: string; href: string }> = {
  PRODUCTS: { label: 'Sản phẩm', href: '/buyer/products' },
  CART: { label: 'Giỏ hàng', href: '/buyer/cart' },
  ORDERS: { label: 'Đơn hàng', href: '/buyer/orders' },
  AUCTIONS: { label: 'Phiên đấu giá', href: '/buyer/auctions' },
};

export function aiNavigation(action: AiAction, products: AiProduct[], auctions: AiAuction[]) {
  if (action.type === 'OPEN_PAGE') return { ...aiPages[action.page], label: `Mở ${aiPages[action.page].label.toLowerCase()}` };
  if (action.type === 'OPEN_PRODUCT') {
    const product = products.find(p => p.productId === action.productId);
    if (product) return { label: `Mở ${product.name}`, href: `/buyer/product/${encodeURIComponent(product.productId)}` };
  }
  if (action.type === 'OPEN_AUCTION') {
    const auction = auctions.find(a => a.auctionId === action.auctionId);
    if (auction) return { label: `Mở phiên ${auction.code}`, href: `/buyer/auctions/${encodeURIComponent(auction.auctionId)}` };
  }
  return null;
}
