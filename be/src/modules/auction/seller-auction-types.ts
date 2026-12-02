import type { RequestMeta } from '../user/types/auth.js';

export type AuctionStatus =
  | 'DRAFT'
  | 'SCHEDULED'
  | 'ACTIVE'
  | 'ENDED'
  | 'SETTLED'
  | 'CANCELLED';

export type SellerAuctionQuery = {
  page: number;
  pageSize: number;
  status?: AuctionStatus | undefined;
  q?: string | undefined;
};

/**
 * Dữ liệu tối ưu nghiêm ngặt cho F12 tại GET /api/v1/seller/auctions:
 * CHỈ chứa đúng 8 trường cần thiết để vẽ Card trên UI.
 */
export type SellerAuctionCardItem = {
  auction_id: string;
  auction_code: string;
  product_name: string;
  starting_price: string;
  current_price: string;
  start_at: string;
  end_at: string;
  status: string;
};

export type SellerAuctionListResult = {
  items: SellerAuctionCardItem[];
  totalItems: number;
  page: number;
  pageSize: number;
  totalPages: number;
};

export type SellerAuctionBidItem = {
  bid_id: string;
  bid_amount: string;
  status: string;
  placed_at: string;
};

export type SellerAuctionStatusHistoryItem = {
  old_status: string | null;
  new_status: string;
  reason: string | null;
  created_at: string;
};

export type SellerAuctionDetail = {
  auction_id: string;
  auction_code: string;
  product_id: string;
  product_name: string;
  sku_id: string;
  sku_code: string;
  image_url: string | null;
  starting_price: string;
  current_price: string;
  bid_increment: string;
  reserve_price: string | null;
  final_price: string | null;
  start_at: string;
  end_at: string;
  original_end_at: string;
  visibility: string;
  status: string;
  cancellation_reason: string | null;
  settled_at: string | null;
  extension_count: number;
  max_extension_count: number;
  bid_count: number;
  created_at: string;
  updated_at: string;
  recent_bids: SellerAuctionBidItem[];
  status_history: SellerAuctionStatusHistoryItem[];
};

export type CreateSellerAuctionInput = {
  product_id: string;
  sku_id?: string;
  starting_price: string;
  bid_increment: string;
  reserve_price?: string | null | undefined;
  start_at: string;
  end_at: string;
  status: 'DRAFT' | 'SCHEDULED';
};

export type UpdateSellerAuctionInput = {
  starting_price: string;
  bid_increment: string;
  reserve_price?: string | null | undefined;
  start_at: string;
  end_at: string;
  status?: 'DRAFT' | 'SCHEDULED' | undefined;
};

export type CancelSellerAuctionInput = {
  reason?: string | undefined;
};

export type CancelSellerAuctionResult = {
  auction_id: string;
  auction_code: string;
  old_status: string;
  status: string;
  cancellation_reason: string;
  cancelled_at: string;
};

export interface SellerAuctionRepository {
  createOptions(sellerId: string, query: SellerAuctionQuery): Promise<AuctionCreateOptions>;
  listBySeller(sellerId: string, query: SellerAuctionQuery): Promise<SellerAuctionListResult>;
  findDetailBySeller(sellerId: string, auctionId: string): Promise<SellerAuctionDetail | null>;
  createBySeller(
    sellerId: string,
    input: CreateSellerAuctionInput,
    meta: RequestMeta,
    validate: (context: AuctionCreateContext) => void
  ): Promise<SellerAuctionCardItem>;
  updateBySeller(
    sellerId: string,
    auctionId: string,
    input: UpdateSellerAuctionInput,
    meta: RequestMeta
  ): Promise<SellerAuctionCardItem>;
  cancelBySeller(
    sellerId: string,
    auctionId: string,
    reason: string,
    meta: RequestMeta
  ): Promise<CancelSellerAuctionResult>;
}

export interface AuctionCreateContext {
  now: string; reputation: string; activeCount: number; active: boolean;
  config: Record<string, string>;
}
export interface AuctionCreateProduct {
  productId: string; productName: string;
  skus: { skuId: string; skuCode: string; label: string; price: string; availableQuantity: number }[];
}
export interface AuctionCreateOptions {
  context: AuctionCreateContext; items: AuctionCreateProduct[]; page: number; totalPages: number;
}
