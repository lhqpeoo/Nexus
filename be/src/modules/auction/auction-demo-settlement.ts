import type { PoolClient } from 'pg';
import { AppError } from '../../shared/errors.js';
import type { EarlyAuctionEnd } from './buyer-auction-types.js';

export const demoEndReason = 'Admin ended auction early for demo';

export async function markAuctionDueForDemo(db: PoolClient, auctionId: string): Promise<void> {
  const { rows } = await db.query<{ is_dev: boolean }>(
    `SELECT EXISTS(SELECT 1 FROM public.system_configs
       WHERE config_key = 'SYSTEM_ENV' AND is_secret = false
         AND trim(both '"' from config_value) = 'DEV') AS is_dev`,
  );
  if (!rows[0]?.is_dev) {
    throw new AppError(403, 'AUCTION_DEMO_DISABLED', 'Chỉ có thể kết thúc phiên sớm trên cơ sở dữ liệu DEV.');
  }
  const result = await db.query(
    `UPDATE public.auctions a
     SET end_at = LEAST(a.end_at, clock_timestamp() AT TIME ZONE 'UTC')
     WHERE a.uuid = $1::uuid AND a.status = 'ACTIVE'
       AND a.start_at < (clock_timestamp() AT TIME ZONE 'UTC')
       AND NOT EXISTS (SELECT 1 FROM public.auction_settlements s WHERE s.auction_id = a.auction_id)`,
    [auctionId],
  );
  if (!result.rowCount) throw new AppError(409, 'AUCTION_NOT_RUNNING', 'Chỉ có thể kết thúc sớm phiên đang diễn ra.');
}

export async function auditDemoAuctionEnd(db: PoolClient, action: EarlyAuctionEnd, status: 'SETTLED' | 'ENDED'): Promise<void> {
  await db.query(
    `INSERT INTO public.audit_logs (actor_user_id, action, entity_type, entity_id, old_values, new_values, ip_address, user_agent)
     VALUES ($1::bigint, 'AUCTION.END_EARLY', 'AUCTION', $2, $3, $4, $5, $6)`,
    [action.actorId, action.auctionId, JSON.stringify({ status: 'ACTIVE' }), JSON.stringify({ status }),
      action.meta.ip.slice(0, 50), action.meta.userAgent.slice(0, 500)],
  );
}
