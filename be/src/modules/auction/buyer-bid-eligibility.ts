import { AppError } from '../../shared/errors.js';

export type BuyerBidEligibility = {
  account_active: boolean;
  owns_auction: boolean;
  score: string;
  minimum: string;
  meets_minimum: boolean;
};

const points = new Intl.NumberFormat('vi-VN', { maximumFractionDigits: 20 });

export function assertBuyerBidEligibility(row: BuyerBidEligibility | undefined): void {
  const reject = (message: string): never => {
    throw new AppError(403, 'BIDDER_NOT_ELIGIBLE', message);
  };

  if (!row?.account_active) return reject('Tài khoản của bạn hiện không hoạt động nên không thể đặt giá.');
  if (row.owns_auction) return reject('Bạn không thể đặt giá trong phiên đấu giá của chính mình.');
  if (!row.meets_minimum) {
    reject(`Bạn cần ít nhất ${points.format(Number(row.minimum))} điểm uy tín để đặt giá. Hiện bạn có ${points.format(Number(row.score))} điểm.`);
  }
}
