import { z } from 'zod';

export const buyerAiInput = z.object({
  message: z.string().trim().min(1).max(1200),
  history: z.array(z.object({ role: z.enum(['user', 'assistant']), text: z.string().trim().min(1).max(600) }).strict()).max(6).default([]),
  context: z.object({ productIds: z.array(z.string().uuid()).max(4).default([]), auctionIds: z.array(z.string().uuid()).max(4).default([]) }).strict().optional(),
}).strict();
export type BuyerAiInput = z.infer<typeof buyerAiInput>;

export const searchPlan = z.object({
  intent: z.enum(['PRODUCT', 'GUIDE', 'AUCTION', 'PRODUCT_ACTION', 'AUCTION_ACTION']),
  queries: z.array(z.string().trim().min(1).max(90)).max(3),
  minPrice: z.number().finite().nonnegative().max(1e12).nullable(),
  maxPrice: z.number().finite().nonnegative().max(1e12).nullable(),
  sortBy: z.enum(['PRICE_ASC', 'NEWEST']),
}).refine(v => v.minPrice === null || v.maxPrice === null || v.minPrice <= v.maxPrice);

export const generatedReply = z.object({
  answer: z.string().trim().min(1).max(6000),
  productIds: z.array(z.string().min(1).max(150)).max(4),
  auctionIds: z.array(z.string().min(1).max(150)).max(4).default([]),
  actions: z.array(z.object({
    type: z.enum(['OPEN_PAGE', 'OPEN_PRODUCT', 'OPEN_AUCTION', 'ADD_TO_CART']),
    page: z.enum(['PRODUCTS', 'CART', 'ORDERS', 'AUCTIONS']).nullable().optional(),
    productId: z.string().max(150).nullable().optional(),
    auctionId: z.string().max(150).nullable().optional(),
    quantity: z.number().int().min(1).max(99).default(1),
  }).strict()).max(4).default([]),
});

export interface AiProduct {
  productId: string;
  name: string;
  price: string;
  category: string;
  brand: string | null;
  condition: string;
  listingType: string;
  availableQuantity: number;
  imageUrl: string | null;
  href: string;
}
export interface AiAuction {
  auctionId: string; name: string; code: string; status: string; currentPrice: string; imageUrl: string | null; href: string;
}
export type AiPage = 'PRODUCTS' | 'CART' | 'ORDERS' | 'AUCTIONS';
export type AiAction = { type: 'OPEN_PAGE'; page: AiPage } | { type: 'OPEN_PRODUCT' | 'ADD_TO_CART'; productId: string; quantity: number } | { type: 'OPEN_AUCTION'; auctionId: string };
export interface BuyerAiReply { answer: string; products: AiProduct[]; auctions: AiAuction[]; actions: AiAction[] }

export interface AiJsonGenerator {
  readonly configured: boolean;
  generate(instruction: string, input: unknown, schema: Record<string, unknown>, signal?: AbortSignal): Promise<unknown>;
}
