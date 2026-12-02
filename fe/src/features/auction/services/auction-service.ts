import { apiClient, getAccessToken } from '../../../api/api-client';
import type {
  ApiEnvelope,
  CancelSellerAuctionPayload,
  CancelSellerAuctionResponse,
  CreateSellerAuctionPayload,
  PaginatedResponse,
  SellerAuctionDetail,
  SellerAuctionItem,
  SellerAuctionQueryParams,
  UpdateSellerAuctionPayload,
  SellerAuctionCreateOptions,
} from '../types/seller-auction-types';

export async function getSellerAuctionCreateOptions(page: number, q: string, signal?: AbortSignal): Promise<SellerAuctionCreateOptions> {
  return (await apiClient.get<ApiEnvelope<SellerAuctionCreateOptions>>('/seller/auctions/create-options', {
    params: { page, pageSize: 20, q }, signal,
  })).data.data;
}

export interface AuctionRequestOptions {
  signal?: AbortSignal;
  token?: string;
}

function buildAuthHeaders(token?: string): Record<string, string> {
  const jwt = token ?? getAccessToken();
  return jwt ? { Authorization: `Bearer ${jwt}` } : {};
}

/**
 * 1. GET /api/v1/seller/auctions
 * Lấy danh sách phiên đấu giá của Seller đang đăng nhập (payload tối ưu 8 trường F12 + phân trang).
 */
export async function getSellerAuctions(
  params: SellerAuctionQueryParams = {},
  options: AuctionRequestOptions = {},
): Promise<PaginatedResponse<SellerAuctionItem>> {
  const cleanParams: Record<string, string | number> = {};
  if (typeof params.page === 'number') cleanParams.page = params.page;
  if (typeof params.pageSize === 'number') cleanParams.pageSize = params.pageSize;
  if (typeof params.limit === 'number' && typeof params.pageSize !== 'number') {
    cleanParams.limit = params.limit;
  }
  if (params.status && params.status !== 'ALL') {
    cleanParams.status = params.status;
  }
  if (params.q && params.q.trim().length > 0) {
    cleanParams.q = params.q.trim();
  }

  const response = await apiClient.get<ApiEnvelope<PaginatedResponse<SellerAuctionItem>>>(
    '/seller/auctions',
    {
      params: cleanParams,
      signal: options.signal,
      headers: buildAuthHeaders(options.token),
    },
  );

  return response.data.data;
}

/**
 * 2. GET /api/v1/auctions/:id
 * Lấy chi tiết 1 phiên đấu giá thuộc quyền quản lý của Seller đang đăng nhập.
 */
export async function getSellerAuctionById(
  auctionId: string,
  options: AuctionRequestOptions = {},
): Promise<SellerAuctionDetail> {
  const encodedId = encodeURIComponent(auctionId.trim());
  const response = await apiClient.get<ApiEnvelope<SellerAuctionDetail>>(
    `/auctions/${encodedId}`,
    {
      signal: options.signal,
      headers: buildAuthHeaders(options.token),
    },
  );

  return response.data.data;
}

/**
 * 3. POST /api/v1/seller/auctions
 * Tạo phiên đấu giá mới từ sản phẩm thật của Seller trong PostgreSQL.
 */
export async function createSellerAuction(
  payload: CreateSellerAuctionPayload,
  options: AuctionRequestOptions = {},
): Promise<SellerAuctionItem> {
  const response = await apiClient.post<ApiEnvelope<SellerAuctionItem>>(
    '/seller/auctions',
    payload,
    {
      signal: options.signal,
      headers: buildAuthHeaders(options.token),
    },
  );

  return response.data.data;
}

/**
 * 4. PUT /api/v1/auctions/:id
 * Cập nhật cấu hình phiên đấu giá đang ở trạng thái DRAFT.
 */
export async function updateSellerAuction(
  auctionId: string,
  payload: UpdateSellerAuctionPayload,
  options: AuctionRequestOptions = {},
): Promise<SellerAuctionItem> {
  const encodedId = encodeURIComponent(auctionId.trim());
  const response = await apiClient.put<ApiEnvelope<SellerAuctionItem>>(
    `/auctions/${encodedId}`,
    payload,
    {
      signal: options.signal,
      headers: buildAuthHeaders(options.token),
    },
  );

  return response.data.data;
}

/**
 * 5. PUT /api/v1/auctions/:id/cancel
 * Hủy phiên đấu giá của Seller đang đăng nhập và ghi lịch sử trạng thái.
 */
export async function cancelSellerAuction(
  auctionId: string,
  payload: CancelSellerAuctionPayload,
  options: AuctionRequestOptions = {},
): Promise<CancelSellerAuctionResponse> {
  const encodedId = encodeURIComponent(auctionId.trim());
  const response = await apiClient.put<ApiEnvelope<CancelSellerAuctionResponse>>(
    `/auctions/${encodedId}/cancel`,
    { reason: payload.reason.trim() },
    {
      signal: options.signal,
      headers: buildAuthHeaders(options.token),
    },
  );

  return response.data.data;
}

export const auctionService = {
  getSellerAuctions,
  getSellerAuctionById,
  createSellerAuction,
  updateSellerAuction,
  cancelSellerAuction,
};
