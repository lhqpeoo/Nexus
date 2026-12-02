import { AuctionPaymentRepository } from './auction-payment-repository.js';
export class AuctionPaymentService {
  constructor(private repo: Pick<AuctionPaymentRepository, keyof AuctionPaymentRepository>) {}
  lockOrder(orderId: string) { return this.repo.lockOrderSettlement(orderId); }
  paid(orderId: string) { return this.repo.paid(orderId); }
  linkOrder(auctionId: string, orderId: string) { return this.repo.linkOrder(auctionId, orderId); }
}
