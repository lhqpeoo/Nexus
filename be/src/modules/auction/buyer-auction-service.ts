import { AppError } from '../../shared/errors.js';
import type { RequestMeta } from '../user/types/auth.js';
import type {
  BuyerAuctionDetail,
  BuyerAuctionPage,
  BuyerAuctionQuery,
  BuyerMyAuctionQuery,
  BuyerAuctionRepository,
  BuyerAuctionItem,
  BuyerBidHistoryItem,
  BuyerBidOutcome,
  BuyerMyAuctionItem,
  PlaceBuyerBidInput,
} from './buyer-auction-types.js';

export class BuyerAuctionService {
  private notificationPublisher: ((userId: string) => void) | undefined;

  constructor(private readonly repository: BuyerAuctionRepository, readonly demoSettlementEnabled = false) {}

  setNotificationPublisher(publisher: (userId: string) => void): void {
    this.notificationPublisher = publisher;
  }

  list(userId: string, query: BuyerAuctionQuery): Promise<BuyerAuctionPage<BuyerAuctionItem>> {
    return this.repository.list(userId, query);
  }

  async detail(userId: string, auctionId: string): Promise<BuyerAuctionDetail> {
    const result = await this.repository.detail(userId, auctionId);
    if (!result) throw new AppError(404, 'AUCTION_NOT_FOUND', 'Không tìm thấy phiên đấu giá hoặc bạn không có quyền xem.');
    return result;
  }

  async bidHistory(
    userId: string,
    auctionId: string,
    page: number,
    pageSize: number,
  ): Promise<BuyerAuctionPage<BuyerBidHistoryItem>> {
    const result = await this.repository.bidHistory(userId, auctionId, page, pageSize);
    if (!result) throw new AppError(404, 'AUCTION_NOT_FOUND', 'Không tìm thấy phiên đấu giá hoặc bạn không có quyền xem.');
    return result;
  }

  myAuctions(userId: string, query: BuyerMyAuctionQuery): Promise<BuyerAuctionPage<BuyerMyAuctionItem>> {
    return this.repository.myAuctions(userId, query);
  }

  placeBid(
    userId: string,
    auctionId: string,
    input: PlaceBuyerBidInput,
    meta: RequestMeta,
  ): Promise<BuyerBidOutcome> {
    return this.repository.placeBid(userId, auctionId, input, meta);
  }

  settleExpired(limit = 50): Promise<number> {
    return this.repository.settleExpired(limit, userId => this.notificationPublisher?.(userId));
  }

  async endEarly(auctionId: string, actorId: string, meta: RequestMeta): Promise<void> {
    if (!this.demoSettlementEnabled) {
      throw new AppError(403, 'AUCTION_DEMO_DISABLED', 'Chỉ có thể kết thúc phiên sớm trong môi trường DEV.');
    }
    const count = await this.repository.settleExpired(1, userId => this.notificationPublisher?.(userId), { auctionId, actorId, meta });
    if (!count) throw new AppError(409, 'AUCTION_NOT_RUNNING', 'Chỉ có thể kết thúc sớm phiên đang diễn ra.');
  }
}
