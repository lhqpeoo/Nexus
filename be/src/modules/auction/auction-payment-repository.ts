import type { PoolClient } from 'pg';
export class AuctionPaymentRepository {
  constructor(private db: PoolClient) {}
  async lockOrderSettlement(orderId: string) { await this.db.query('SELECT settlement_id FROM auction_settlements WHERE order_id=$1::bigint FOR UPDATE', [orderId]); }
  async paid(orderId: string) { await this.db.query(`UPDATE auction_settlements SET status='PAID' WHERE order_id=$1::bigint AND status='PENDING'`, [orderId]); }
  async linkOrder(auctionId: string, orderId: string) { await this.db.query('UPDATE auction_settlements SET order_id=$2::bigint WHERE auction_id=$1::bigint', [auctionId, orderId]); }
}
