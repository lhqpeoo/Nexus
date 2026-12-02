import type { Pool, PoolClient } from 'pg';
import { AppError } from '../../shared/errors.js';

export const MIN_REPUTATION_FOR_DIRECT_SALES = 40;

export async function requireDirectSaleEligibility(
  db: Pool | PoolClient,
  sellerIds: readonly string[],
  operation: 'publish' | 'checkout',
  lock = false,
) {
  const ids = [...new Set(sellerIds)];
  if (ids.length === 0) return;

  // Hold seller locks through checkout and publication to serialize with reputation penalties.
  const { rows } = await db.query<{ score: string }>(`
    SELECT COALESCE(u.reputation_score, rs.reputation_score, 85)::text AS score
    FROM public.users u
    LEFT JOIN public.reputation_summaries rs ON rs.user_id = u.user_id
    WHERE u.user_id = ANY($1::bigint[])
    ORDER BY u.user_id
    ${lock ? 'FOR SHARE OF u' : ''}
  `, [ids]);
  if (rows.length === ids.length && rows.every(row => Number(row.score) >= MIN_REPUTATION_FOR_DIRECT_SALES)) return;

  if (operation === 'publish') {
    throw new AppError(403, 'SELLER_DIRECT_SALE_RESTRICTED',
      `Bạn cần ít nhất ${MIN_REPUTATION_FOR_DIRECT_SALES} điểm uy tín để mở bán sản phẩm.`);
  }
  throw new AppError(409, 'SELLER_DIRECT_SALE_RESTRICTED',
    'Người bán của một hoặc nhiều sản phẩm đang bị hạn chế bán hàng. Vui lòng bỏ các sản phẩm đó khỏi đơn.');
}
