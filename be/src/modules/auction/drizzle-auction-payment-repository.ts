import { and, eq } from 'drizzle-orm';
import type { PoolClient } from 'pg';
import { createOrm, type OrmDatabase } from '../../db/orm.js';
import { auctionSettlements } from '../../db/schema.js';

export class DrizzleAuctionPaymentRepository {
  private readonly orm: OrmDatabase;

  constructor(private readonly db: PoolClient) {
    this.orm = createOrm(db);
  }

  async lockOrderSettlement(orderId: string) {
    await this.orm
      .select({ settlementId: auctionSettlements.settlementId })
      .from(auctionSettlements)
      .where(eq(auctionSettlements.orderId, orderId))
      .for('update');
  }

  async paid(orderId: string) {
    await this.orm
      .update(auctionSettlements)
      .set({ status: 'PAID' })
      .where(and(eq(auctionSettlements.orderId, orderId), eq(auctionSettlements.status, 'PENDING')));
  }

  async linkOrder(auctionId: string, orderId: string) {
    await this.orm
      .update(auctionSettlements)
      .set({ orderId })
      .where(eq(auctionSettlements.auctionId, auctionId));
  }
}
