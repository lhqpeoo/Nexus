export interface AiProduct {
  productId: string; name: string; price: string; category: string; brand: string | null;
  condition: string; listingType: string; availableQuantity: number; imageUrl: string | null; href: string;
}
export interface AiHistory { role: 'user' | 'assistant'; text: string }
export interface AiInput { message: string; history: AiHistory[]; context?: { productIds: string[]; auctionIds: string[] } }
export interface AiAuction { auctionId: string; name: string; code: string; status: string; currentPrice: string; imageUrl: string | null; href: string }
export type AiPage = 'PRODUCTS' | 'CART' | 'ORDERS' | 'AUCTIONS';
export type AiAction = { type: 'OPEN_PAGE'; page: AiPage } | { type: 'OPEN_PRODUCT' | 'ADD_TO_CART'; productId: string; quantity: number } | { type: 'OPEN_AUCTION'; auctionId: string };
export interface AiReply { answer: string; products: AiProduct[]; auctions: AiAuction[]; actions: AiAction[] }
export interface AiMessage { id: string; role: 'user' | 'assistant'; text: string; products?: AiProduct[]; auctions?: AiAuction[]; actions?: AiAction[] }
