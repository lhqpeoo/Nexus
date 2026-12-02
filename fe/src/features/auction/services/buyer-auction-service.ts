import { ApiError, apiClient, getAccessToken, refreshSession } from '../../../api/api-client';
import type {
  ApiEnvelope,
  BuyerAuctionDetail,
  BuyerAuctionItem,
  BuyerAuctionPage,
  BuyerAuctionQuery,
  BuyerAuctionResult,
  BuyerBidHistoryItem,
  BuyerBidResult,
  BuyerMyAuctionItem,
} from '../types/buyer-auction-types';

export async function getBuyerAuctions(query: BuyerAuctionQuery = {}, signal?: AbortSignal) {
  const response = await apiClient.get<ApiEnvelope<BuyerAuctionPage<BuyerAuctionItem>>>(
    '/buyer/auctions',
    { params: query, signal },
  );
  return response.data.data;
}

export async function getBuyerAuction(auctionId: string, signal?: AbortSignal) {
  const response = await apiClient.get<ApiEnvelope<BuyerAuctionDetail>>(
    `/buyer/auctions/${encodeURIComponent(auctionId)}`,
    { signal },
  );
  return response.data.data;
}

export async function getBuyerBidHistory(
  auctionId: string,
  page = 1,
  pageSize = 20,
  signal?: AbortSignal,
) {
  const response = await apiClient.get<ApiEnvelope<BuyerAuctionPage<BuyerBidHistoryItem>>>(
    `/buyer/auctions/${encodeURIComponent(auctionId)}/bids`,
    { params: { page, pageSize }, signal },
  );
  return response.data.data;
}

export async function getMyAuctions(query: BuyerAuctionQuery & { result?: BuyerAuctionResult } = {}, signal?: AbortSignal) {
  const response = await apiClient.get<ApiEnvelope<BuyerAuctionPage<BuyerMyAuctionItem>>>(
    '/buyer/my-auctions',
    { params: query, signal },
  );
  return response.data.data;
}

export async function placeBuyerBid(auctionId: string, amount: string) {
  const response = await apiClient.post<ApiEnvelope<BuyerBidResult>>(
    `/buyer/auctions/${encodeURIComponent(auctionId)}/bids`,
    { amount },
    { headers: { 'Idempotency-Key': crypto.randomUUID() } },
  );
  return response.data.data;
}

export async function subscribeBuyerAuction(
  auctionId: string,
  signal: AbortSignal,
  onUpdate: (detail: BuyerAuctionDetail) => void,
): Promise<void> {
  let retryDelay = 1000;
  while (!signal.aborted) {
    try {
      if (!getAccessToken()) await refreshSession();
      await connectBuyerAuction(auctionId, signal, onUpdate);
    } catch (cause) {
      if (signal.aborted) return;
      if (cause instanceof ApiError && cause.status === 401) {
        await refreshSession();
        continue;
      }
      if (cause instanceof ApiError && cause.status >= 400 && cause.status < 500) throw cause;
    }
    await delay(retryDelay, signal);
    retryDelay = Math.min(retryDelay * 2, 10_000);
  }
}

function connectBuyerAuction(
  auctionId: string,
  signal: AbortSignal,
  onUpdate: (detail: BuyerAuctionDetail) => void,
): Promise<void> {
  const token = getAccessToken();
  if (!token) return Promise.reject(new ApiError(401, 'AUTH_REQUIRED', 'Vui lòng đăng nhập lại.'));
  const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
  const socket = new WebSocket(`${protocol}//${window.location.host}/api/v1/buyer/auctions/stream`);

  return new Promise((resolve, reject) => {
    let completed = false;
    const cleanup = () => {
      signal.removeEventListener('abort', abort);
      socket.removeEventListener('open', open);
      socket.removeEventListener('message', message);
      socket.removeEventListener('close', close);
      socket.removeEventListener('error', error);
    };
    const finish = (cause?: unknown) => {
      if (completed) return;
      completed = true;
      cleanup();
      socket.close();
      if (cause) reject(cause);
      else resolve();
    };
    const abort = () => finish();
    const open = () => {
      socket.send(JSON.stringify({ type: 'subscribe', auctionId, accessToken: token }));
    };
    const message = (event: MessageEvent<string>) => {
      let payload: unknown;
      try {
        payload = JSON.parse(event.data);
      } catch {
        finish(new ApiError(502, 'INVALID_AUCTION_UPDATE', 'Dữ liệu cập nhật phiên đấu giá không hợp lệ.'));
        return;
      }
      if (!payload || typeof payload !== 'object') return;
      const data = payload as {
        type?: unknown;
        auction?: unknown;
        statusCode?: unknown;
        code?: unknown;
        message?: unknown;
      };
      if (data.type === 'error') {
        finish(new ApiError(
          typeof data.statusCode === 'number' ? data.statusCode : 503,
          typeof data.code === 'string' ? data.code : 'AUCTION_STREAM_FAILED',
          typeof data.message === 'string' ? data.message : 'Luồng cập nhật phiên đấu giá không khả dụng.',
        ));
        return;
      }
      if (data.type !== 'auction:update' || !data.auction || typeof data.auction !== 'object') return;
      const auction = data.auction as BuyerAuctionDetail;
      if (auction.auction_id === auctionId) onUpdate(auction);
    };
    const close = () => finish();
    const error = () => finish();

    signal.addEventListener('abort', abort, { once: true });
    socket.addEventListener('open', open);
    socket.addEventListener('message', message);
    socket.addEventListener('close', close);
    socket.addEventListener('error', error);
    if (signal.aborted) abort();
  });
}

function delay(milliseconds: number, signal: AbortSignal): Promise<void> {
  return new Promise(resolve => {
    const finish = () => {
      window.clearTimeout(timeout);
      signal.removeEventListener('abort', finish);
      resolve();
    };
    const timeout = window.setTimeout(finish, milliseconds);
    signal.addEventListener('abort', finish, { once: true });
    if (signal.aborted) finish();
  });
}
