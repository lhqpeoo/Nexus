export type BuyerAuctionStatus = 'SCHEDULED' | 'ACTIVE' | 'ENDED' | 'SETTLED' | 'CANCELLED';
export type BuyerAuctionTab = 'all' | 'following' | 'ended';
export type BuyerAuctionResult = 'ALL' | 'WON' | 'LOST' | 'PENDING_PAYMENT';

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
  payment_status: 'PENDING' | 'PAID' | 'PAYMENT_TIMEOUT' | 'FAILED' | null;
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

export interface BuyerMyAuctionItem extends BuyerAuctionItem {
  your_highest_bid: string;
  your_bid_count: number;
  participation: 'LEADING' | 'OUTBID' | 'WON' | 'LOST';
  final_price: string | null;
  payment_deadline_at: string | null;
  payment_status: BuyerAuctionDetail['payment_status'];
}

export interface BuyerAuctionPage<T> {
  items: T[];
  totalItems: number;
  page: number;
  pageSize: number;
  totalPages: number;
}

export interface BuyerAuctionQuery {
  page?: number;
  pageSize?: number;
  status?: BuyerAuctionStatus;
  q?: string;
  productId?: string;
}

export interface ApiEnvelope<T> {
  statusCode: number;
  message: string;
  data: T;
  timestamp: string;
  traceId: string;
}
