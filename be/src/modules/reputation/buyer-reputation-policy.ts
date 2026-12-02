import type { PoolClient } from 'pg';
import { AppError } from '../../shared/errors.js';

export const MIN_REPUTATION_TO_BID = 50;
export const MIN_REPUTATION_TO_BUY = 40;

export const buyerBidMinimumSql = `GREATEST(${MIN_REPUTATION_TO_BID}, (
  SELECT CASE WHEN config_value ~ '^[0-9]+([.][0-9]+)?$' THEN config_value::numeric END
  FROM public.system_configs WHERE config_key = 'MIN_REPUTATION_TO_BID' AND is_secret = false
))`;

export async function requireBuyerPurchaseEligibility(client: PoolClient, userId: string): Promise<void> {
  const { rows: [buyer] } = await client.query<{ score: string }>(`
    SELECT COALESCE(rs.reputation_score, u.reputation_score, 0)::text AS score
    FROM public.users u
    LEFT JOIN public.reputation_summaries rs ON rs.user_id = u.user_id
    WHERE u.user_id = $1::bigint
    FOR SHARE OF u
  `, [userId]);
  const storedScore = Number(buyer?.score ?? 0);
  const score = Number.isFinite(storedScore) ? storedScore : 0;
  if (score < MIN_REPUTATION_TO_BUY) {
    const current = score.toLocaleString('vi-VN');
    throw new AppError(403, 'BUYER_REPUTATION_TOO_LOW',
      `Bạn cần ít nhất ${MIN_REPUTATION_TO_BUY} điểm uy tín để mua hàng. Hiện bạn có ${current} điểm.`);
  }
}
