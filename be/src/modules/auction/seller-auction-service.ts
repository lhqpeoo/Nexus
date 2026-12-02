import { AppError } from '../../shared/errors.js';
import type { RequestMeta } from '../user/types/auth.js';
import type {
  CancelSellerAuctionResult,
  CreateSellerAuctionInput,
  SellerAuctionCardItem,
  SellerAuctionDetail,
  SellerAuctionListResult,
  SellerAuctionQuery,
  SellerAuctionRepository,
  UpdateSellerAuctionInput,
  AuctionCreateContext,
} from './seller-auction-types.js';

export class SellerAuctionService {
  constructor(private readonly repository: SellerAuctionRepository) {}

  private policy(context: AuctionCreateContext) {
    const read = (key: string): unknown => {
      try { return JSON.parse(context.config[key] ?? 'null'); }
      catch { throw new AppError(503, 'AUCTION_POLICY_UNAVAILABLE', 'Cấu hình đấu giá chưa khả dụng.'); }
    };
    const number = (key: string) => {
      const value = read(key);
      if (typeof value !== 'number' || !Number.isSafeInteger(value) || value <= 0)
        throw new AppError(503, 'AUCTION_POLICY_UNAVAILABLE', 'Cấu hình đấu giá chưa hợp lệ.');
      return value;
    };
    const enabled = (key: string) => {
      const value = read(key);
      if (typeof value !== 'boolean') throw new AppError(503, 'AUCTION_POLICY_UNAVAILABLE', 'Cấu hình đấu giá chưa hợp lệ.');
      return value;
    };
    return { enabled: enabled('FEATURE_AUCTION_ENABLED') && enabled('PRODUCT_AUCTION_ENABLED'),
      enforceReputation: enabled('FEATURE_REPUTATION_ENFORCEMENT'), minReputation: number('MIN_REPUTATION_TO_SELL'),
      maxAuctions: number('MAX_ACTIVE_AUCTIONS_PER_SELLER'), minMinutes: number('AUCTION_MIN_DURATION_MINUTES'),
      maxHours: number('AUCTION_MAX_DURATION_HOURS'), minIncrement: number('DEFAULT_BID_INCREMENT') };
  }
  private eligibility(context: AuctionCreateContext) {
    const policy = this.policy(context);
    if (!context.active) throw new AppError(403, 'SELLER_UNAVAILABLE', 'Tài khoản Seller không còn khả dụng.');
    if (!policy.enabled) throw new AppError(403, 'AUCTION_DISABLED', 'Chức năng tạo đấu giá đang tạm tắt.');
    if (policy.enforceReputation && (!Number.isFinite(Number(context.reputation)) || Number(context.reputation) < policy.minReputation))
      throw new AppError(403, 'SELLER_REPUTATION_LOW', `Uy tín Seller cần đạt ít nhất ${policy.minReputation} điểm để tạo đấu giá.`);
    if (context.activeCount >= policy.maxAuctions)
      throw new AppError(409, 'SELLER_AUCTION_LIMIT', `Seller chỉ được có tối đa ${policy.maxAuctions} phiên đang hoạt động hoặc lên lịch.`);
    return policy;
  }
  async createOptions(sellerId: string, query: SellerAuctionQuery) {
    const result = await this.repository.createOptions(sellerId, query);
    const policy = this.eligibility(result.context);
    return { items: result.items, page: result.page, totalPages: result.totalPages,
      serverTime: result.context.now, policy };
  }

  async list(
    sellerId: string,
    query: SellerAuctionQuery
  ): Promise<SellerAuctionListResult> {
    return this.repository.listBySeller(sellerId, query);
  }

  async getDetail(
    sellerId: string,
    auctionId: string
  ): Promise<SellerAuctionDetail> {
    const detail = await this.repository.findDetailBySeller(sellerId, auctionId);
    if (!detail) {
      throw new AppError(
        404,
        'AUCTION_NOT_FOUND',
        'Không tìm thấy phiên đấu giá thuộc quyền quản lý của Seller.'
      );
    }
    return detail;
  }

  async create(
    sellerId: string,
    input: CreateSellerAuctionInput,
    meta: RequestMeta
  ): Promise<SellerAuctionCardItem> {
    return this.repository.createBySeller(sellerId, input, meta, context => {
      const policy = this.eligibility(context);
      if (!['DRAFT','SCHEDULED'].includes(input.status)) throw new AppError(400, 'AUCTION_STATUS_INVALID', 'Chỉ tạo bản nháp hoặc phiên lên lịch.');
      const start = Date.parse(input.start_at), end = Date.parse(input.end_at);
      if (!Number.isFinite(start) || !Number.isFinite(end) || start <= Date.parse(context.now))
        throw new AppError(400, 'AUCTION_START_INVALID', 'Thời gian bắt đầu phải ở tương lai.');
      if (end - start < policy.minMinutes * 60000 || end - start > policy.maxHours * 3600000)
        throw new AppError(400, 'AUCTION_DURATION_INVALID', `Thời lượng phiên phải từ ${policy.minMinutes} phút đến ${policy.maxHours} giờ.`);
      if (!/^[1-9]\d{0,11}$/.test(input.starting_price) || !/^[1-9]\d{0,11}$/.test(input.bid_increment))
        throw new AppError(400, 'AUCTION_PRICE_INVALID', 'Giá phải là số nguyên dương VNĐ.');
      if (BigInt(input.bid_increment) < BigInt(policy.minIncrement))
        throw new AppError(400, 'AUCTION_INCREMENT_INVALID', `Bước giá tối thiểu là ${policy.minIncrement} VNĐ.`);
      if (input.reserve_price && (!/^[1-9]\d{0,11}$/.test(input.reserve_price) || BigInt(input.reserve_price) < BigInt(input.starting_price)))
        throw new AppError(400, 'AUCTION_RESERVE_INVALID', 'Giá bảo lưu phải lớn hơn hoặc bằng giá khởi điểm.');
    });
  }

  async update(
    sellerId: string,
    auctionId: string,
    input: UpdateSellerAuctionInput,
    meta: RequestMeta
  ): Promise<SellerAuctionCardItem> {
    return this.repository.updateBySeller(sellerId, auctionId, input, meta);
  }

  async cancel(
    sellerId: string,
    auctionId: string,
    reason: string,
    meta: RequestMeta
  ): Promise<CancelSellerAuctionResult> {
    return this.repository.cancelBySeller(sellerId, auctionId, reason, meta);
  }
}
