import type { RequestMeta } from '../user/types/auth.js';

export type BuyerAuctionStatus = 'SCHEDULED' | 'ACTIVE' | 'ENDED' | 'SETTLED' | 'CANCELLED';
export type BuyerAuctionPaymentStatus = 'PENDING' | 'PAID' | 'PAYMENT_TIMEOUT' | 'FAILED';

export interface BuyerAuctionQuery {
  page: number;
  pageSize: number;
  status?: BuyerAuctionStatus;
  q?: string;
  productId?: string;
}

export interface BuyerMyAuctionQuery extends BuyerAuctionQuery {
  result?: 'ALL' | 'WON' | 'LOST' | 'PENDING_PAYMENT';
}

export interface BuyerAuctionItem {
  auction_id: string;
  auction_code: string;
  product_id: string;
  product_name: string;
  image_url: string | null;
  starting_price: string;
  current_price: string;
  bid_increment: string;
  start_at: string;
  end_at: string;
  status: BuyerAuctionStatus;
  bid_count: number;
}

export interface BuyerAuctionDetail extends BuyerAuctionItem {
  product_id: string;
  sku_id: string;
  seller_name: string;
  final_price: string | null;
  winner: 'YOU' | 'OTHER' | null;
  your_highest_bid: string | null;
  is_outbid: boolean;
  payment_deadline_at: string | null;
  payment_status: BuyerAuctionPaymentStatus | null;
  order_id: string | null;
}

export interface BuyerBidHistoryItem {
  bid_id: string;
  bidder_label: string;
  bid_amount: string;
  placed_at: string;
  is_you: boolean;
}

export interface BuyerBidResult {
  bid_id: string;
  auction_id: string;
  bid_amount: string;
  current_price: string;
  bid_increment: string;
  bid_count: number;
  end_at: string;
  status: BuyerAuctionStatus;
  idempotent_replay: boolean;
}

export interface BuyerBidOutcome extends BuyerBidResult {
  outbid_user_id?: string;
  extension_limit_user_ids?: string[];
}

export interface BuyerMyAuctionItem extends BuyerAuctionItem {
  your_highest_bid: string;
  your_bid_count: number;
  participation: 'LEADING' | 'OUTBID' | 'WON' | 'LOST';
  final_price: string | null;
  payment_deadline_at: string | null;
  payment_status: BuyerAuctionPaymentStatus | null;
}

export interface BuyerAuctionPage<T> {
  items: T[];
  totalItems: number;
  page: number;
  pageSize: number;
  totalPages: number;
}

export interface PlaceBuyerBidInput {
  amount: string;
  idempotencyKey: string;
}

export interface BuyerAuctionRepository {
  list(userId: string, query: BuyerAuctionQuery): Promise<BuyerAuctionPage<BuyerAuctionItem>>;
  detail(userId: string, auctionId: string): Promise<BuyerAuctionDetail | null>;
  bidHistory(userId: string, auctionId: string, page: number, pageSize: number): Promise<BuyerAuctionPage<BuyerBidHistoryItem> | null>;
  myAuctions(userId: string, query: BuyerMyAuctionQuery): Promise<BuyerAuctionPage<BuyerMyAuctionItem>>;
  placeBid(userId: string, auctionId: string, input: PlaceBuyerBidInput, meta: RequestMeta): Promise<BuyerBidOutcome>;
  settleExpired(limit: number, onNotification?: (userId: string) => void, earlyEnd?: EarlyAuctionEnd): Promise<number>;
}

export interface EarlyAuctionEnd {
  auctionId: string;
  actorId: string;
  meta: RequestMeta;
}
