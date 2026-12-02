import { createHash } from 'node:crypto';
import { AuctionPaymentService } from '../auction/auction-payment-service.js';
import { AuctionPaymentRepository } from '../auction/auction-payment-repository.js';
import { AppError } from '../../shared/errors.js';
import { StockReservationService } from '../fulfillment/stock-reservation-service.js';
import { StockReservationRepository } from '../fulfillment/stock-reservation-repository.js';
import type { AuctionCheckoutContext, AuctionCheckoutInput } from './auction-checkout-types.js';
import { AuctionCheckoutRepository } from './auction-checkout-repository.js';
import { CheckoutService } from './checkout-service.js';
import type { CheckoutRepository, PricedCheckoutItem } from './checkout-types.js';
export class AuctionCheckoutService {
  constructor(
    private repo: Pick<AuctionCheckoutRepository, keyof AuctionCheckoutRepository>,
    private checkout: CheckoutRepository,
    private shipping: Pick<CheckoutService, 'quoteShippingFee'> = new CheckoutService(checkout),
  ) {}
  private eligible(ctx: AuctionCheckoutContext | null) {
    if (!ctx) throw new AppError(404, 'AUCTION_NOT_FOUND', 'Không tìm thấy kết quả đấu giá thuộc về bạn.');
    if (ctx.existingOrderId) return ctx;
    if (ctx.auctionStatus !== 'SETTLED' || ctx.settlementStatus !== 'PENDING' || ctx.deadline <= ctx.now)
      throw new AppError(409, 'AUCTION_PAYMENT_CLOSED', 'Phiên đấu giá chưa đủ điều kiện hoặc đã hết hạn thanh toán.');
    return ctx;
  }
  private shippingItem(ctx: AuctionCheckoutContext): PricedCheckoutItem {
    return { skuId: ctx.internalSkuId, productId: ctx.internalProductId, sellerId: ctx.sellerId, productName: ctx.productName,
      skuCode: ctx.skuCode, quantity: 1, unitPrice: Number(ctx.finalPrice), availableQuantity: 1, weightGrams: ctx.weightGrams, attributes: null };
  }
  async options(userId: string, id: string, addressId?: string) {
    const ctx = this.eligible(await this.repo.context(userId, id));
    const line = [this.shippingItem(ctx)];
    const address = addressId && !ctx.existingOrderId ? await this.checkout.getAddress(userId, addressId) : null;
    if (addressId && !ctx.existingOrderId && !address) throw new AppError(404, 'ADDRESS_NOT_FOUND', 'Không tìm thấy địa chỉ giao hàng của bạn.');
    const ghn = address
      ? await this.shipping.quoteShippingFee(line, address, 'GHN')
      : { fee: this.checkout.calculateShippingFee(line, 'GHN'), estimated: true };
    return { auctionId: ctx.auctionId, auctionCode: ctx.auctionCode, productName: ctx.productName, finalPrice: ctx.finalPrice,
      deadline: ctx.deadline.toISOString(), existingOrderId: ctx.existingOrderId,
      shippingFees: { GHN: ghn.fee, GHTK: this.checkout.calculateShippingFee(line, 'GHTK') },
      ghnFeeEstimated: ghn.estimated };
  }
  async create(userId: string, id: string, input: AuctionCheckoutInput, key: string) {
    const address = input.addressId ? await this.checkout.getAddress(userId, input.addressId) : null;
    if (input.addressId && !address) throw new AppError(404, 'ADDRESS_NOT_FOUND', 'Không tìm thấy địa chỉ giao hàng của bạn.');
    const hash = createHash('sha256').update(JSON.stringify({ id, ...input })).digest('hex');
    const preview = address ? await this.repo.context(userId, id) : null;
    const quote = address && preview && !preview.existingOrderId && preview.auctionStatus === 'SETTLED' &&
      preview.settlementStatus === 'PENDING' && preview.deadline > preview.now
      ? await this.shipping.quoteShippingFee([this.shippingItem(preview)], address, input.shippingMethod)
      : null;
    const orderId = await this.repo.transaction(async db => {
      const prior = await this.repo.prior(db, userId, key);
      if (prior) { if (prior.hash !== hash) throw new AppError(409, 'IDEMPOTENCY_CONFLICT', 'Mã yêu cầu đã dùng cho nội dung khác.'); return prior.id; }
      const ctx = this.eligible(await this.repo.context(userId, id, db, true));
      if (ctx.existingOrderId) {
        await this.repo.ensurePayment(db, userId, ctx, input.paymentMethod);
        await this.repo.save(db, userId, key, hash, ctx.existingOrderId);
        return ctx.existingOrderId;
      }
      if (!address) throw new AppError(404, 'ADDRESS_NOT_FOUND', 'Không tìm thấy địa chỉ giao hàng của bạn.');
      if (!quote || preview?.weightGrams !== ctx.weightGrams ||
        (input.expectedShippingFee !== undefined && input.expectedShippingFee !== quote.fee)) {
        throw new AppError(409, 'SHIPPING_FEE_CHANGED', 'Phí vận chuyển đã thay đổi. Vui lòng kiểm tra lại trước khi thanh toán.');
      }
      const created = await this.repo.insert(db, userId, ctx, input, address, quote.fee);
      await new StockReservationService(new StockReservationRepository(db)).transferAuction(ctx.internalAuctionId, created.orderId, created.orderItemId, ctx.deadline);
      await new AuctionPaymentService(new AuctionPaymentRepository(db)).linkOrder(ctx.internalAuctionId, created.orderId);
      await this.repo.save(db, userId, key, hash, created.orderId);
      return created.orderId;
    });
    const order = await this.checkout.getOrder(userId, orderId);
    if (!order) throw new AppError(503, 'ORDER_UNAVAILABLE', 'Đơn hàng đã được ghi nhận. Vui lòng tải lại danh sách đơn.');
    return { orders: [order], status: 'PENDING_PAYMENT' as const };
  }
}
