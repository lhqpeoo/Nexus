import { request } from '../../../api/client';

export interface UserReputationHistoryItem {
  eventId: string;
  title: string;
  pointsDelta: number;
  oldScore: number;
  newScore: number;
  reason: string;
  occurredAt: string;
}

export interface UserReceivedRatingItem {
  ratingId: string;
  transactionCode: string;
  transactionType: 'ORDER' | 'AUCTION';
  reviewerName: string;
  score: number;
  comment: string | null;
  submittedAt: string;
}

export interface UserEligibleRatingTransaction {
  orderId: string;
  orderCode: string;
  transactionType: 'ORDER' | 'AUCTION';
  counterpartyId: string;
  counterpartyName: string;
  counterpartyRole: 'BUYER' | 'SELLER';
  itemsSummary: string;
  totalAmount: number;
  orderStatus: string;
  completedAt: string;
  reviewed: boolean;
  ratingScore: number | null;
  ratingComment: string | null;
  ratedAt: string | null;
}

export interface UserReputationSummary {
  reputationScore: number;
  trustLevel: 'HIGH' | 'NORMAL' | 'LOW' | 'RESTRICTED';
  canSell: boolean;
  canBid: boolean;
  canBuy: boolean;
  minReputationToBid: number;
  minReputationToBuy: number;
  updatedAt: string;
  stats: {
    totalTransactions: number;
    completedTransactions: number;
    cancelledTransactions: number;
    wonAuctions: number;
    completionRate: number;
    violationsCount: number;
    averageRating: number;
    receivedRatingsCount: number;
  };
  history: UserReputationHistoryItem[];
  receivedRatings: UserReceivedRatingItem[];
  eligibleTransactions: UserEligibleRatingTransaction[];
}

interface Envelope<T> {
  statusCode: number;
  message: string;
  data: T;
}

export const reputationService = {
  async getMyReputation(role?: 'BUYER' | 'SELLER', signal?: AbortSignal): Promise<UserReputationSummary> {
    const qs = role ? `?role=${role}` : '';
    const res = await request<Envelope<UserReputationSummary>>(
      `/profile/reputation${qs}`,
      { method: 'GET', signal },
      true,
    );
    return res.data;
  },

  async submitRating(payload: {
    orderId: string;
    score: number;
    comment?: string;
  }): Promise<UserEligibleRatingTransaction> {
    const res = await request<Envelope<UserEligibleRatingTransaction>>(
      '/profile/ratings',
      {
        method: 'POST',
        body: JSON.stringify(payload),
      },
      true,
    );
    return res.data;
  },
};
