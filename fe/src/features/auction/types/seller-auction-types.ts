export type AuctionStatus =
  | 'DRAFT'
  | 'SCHEDULED'
  | 'ACTIVE'
  | 'ENDED'
  | 'SETTLED'
  | 'CANCELLED';

/**
 * Chuẩn Envelope trả về từ Backend (AGENT_BACKEND.md)
 */
export interface ApiEnvelope<T> {
  statusCode: number;
  message: string;
  data: T;
  timestamp: string;
  traceId: string;
}

/**
 * Cấu trúc phân trang chuẩn trả về từ Backend (data của GET /api/v1/seller/auctions)
 */
export interface PaginatedResponse<T> {
  items: T[];
  totalItems: number;
  page: number;
  pageSize: number;
  totalPages: number;
}

/**
 * Tham số truy vấn danh sách đấu giá của Seller
 */
export interface SellerAuctionQueryParams {
  page?: number;
  pageSize?: number;
  limit?: number;
  status?: AuctionStatus | 'ALL' | '';
  q?: string;
}

/**
 * Item tối ưu nghiêm ngặt F12 từ GET /api/v1/seller/auctions
 * Chỉ chứa đúng 8 trường cần thiết để vẽ Card trên UI (auction_id là UUID)
 */
export interface SellerAuctionItem {
  auction_id: string;
  auction_code: string;
  product_name: string;
  starting_price: string;
  current_price: string;
  start_at: string;
  end_at: string;
  status: AuctionStatus;
}

/**
 * Lượt đặt giá trong chi tiết phiên đấu giá
 */
export interface SellerAuctionBidItem {
  bid_id: string;
  bid_amount: string;
  status: string;
  placed_at: string;
}

/**
 * Lịch sử chuyển trạng thái bất biến của phiên đấu giá
 */
export interface SellerAuctionStatusHistoryItem {
  old_status: AuctionStatus | null;
  new_status: AuctionStatus;
  reason: string | null;
  created_at: string;
}

/**
 * Chi tiết 1 phiên đấu giá của Seller từ GET /api/v1/auctions/:id
 */
export interface SellerAuctionDetail {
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
  visibility: 'PUBLIC' | 'PRIVATE' | string;
  status: AuctionStatus;
  cancellation_reason: string | null;
  settled_at: string | null;
  extension_count: number;
  max_extension_count: number;
  bid_count: number;
  created_at: string;
  updated_at: string;
  recent_bids: SellerAuctionBidItem[];
  status_history: SellerAuctionStatusHistoryItem[];
}

/**
 * Payload gửi lên khi tạo mới phiên đấu giá POST /api/v1/seller/auctions
 */
export interface CreateSellerAuctionPayload {
  product_id: string;
  sku_id?: string;
  starting_price: string;
  bid_increment: string;
  reserve_price?: string | null;
  start_at: string;
  end_at: string;
  status?: 'DRAFT' | 'SCHEDULED';
}

export interface SellerAuctionCreateOptions {
  items: { productId: string; productName: string; skus: {
    skuId: string; skuCode: string; label: string; price: string; availableQuantity: number;
  }[] }[];
  page: number; totalPages: number; serverTime: string;
  policy: { minMinutes: number; maxHours: number; minIncrement: number; minReputation: number; maxAuctions: number };
}
export interface SellerAuctionFormData {
  product_id: string; sku_id: string; starting_price: string; bid_increment: string; reserve_price: string;
  start_at: string; end_at: string; status: 'DRAFT' | 'SCHEDULED';
}
export type SellerAuctionFormErrors = Partial<Record<keyof SellerAuctionFormData, string>>;

/**
 * Payload gửi lên khi cập nhật cấu hình phiên đấu giá DRAFT PUT /api/v1/auctions/:id
 */
export interface UpdateSellerAuctionPayload {
  starting_price: string;
  bid_increment: string;
  reserve_price?: string | null;
  start_at: string;
  end_at: string;
  status?: 'DRAFT' | 'SCHEDULED';
}

/**
 * Payload gửi lên khi hủy phiên đấu giá PUT /api/v1/auctions/:id/cancel
 */
export interface CancelSellerAuctionPayload {
  reason: string;
}

/**
 * Kết quả trả về sau khi hủy phiên đấu giá thành công
 */
export interface CancelSellerAuctionResponse {
  auction_id: string;
  auction_code: string;
  old_status: AuctionStatus;
  status: 'CANCELLED';
  cancellation_reason: string;
  cancelled_at: string;
}
