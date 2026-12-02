import type { RequestMeta } from '../user/types/auth.js';
import type { ProfileUpdateInput, SubmitRatingInput } from './profile-dto.js';
import type { RatingImage } from './profile-rating-images.js';

export interface Profile {
  userId: string; username: string; fullName: string; email: string; phone: string;
  identityNumber: string; gender: 'MALE' | 'FEMALE' | 'OTHER' | 'UNSPECIFIED'; dateOfBirth: string | null;
  address: { recipientName: string; phone: string; addressLine: string; ward: string; district: string; province: string } | null;
}
export interface ProfileActor { userId: string; sessionId: string }
export interface ProfileAccount { profile: Profile; passwordHash: string; permissions: string[]; roles: string[] }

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
  imageIds: string[];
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
  ratingImageIds: string[];
  ratedAt: string | null;
}

export interface UserReputationSummaryDto {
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

export interface ProfileTx {
  account(actor: ProfileActor): Promise<ProfileAccount | null>;
  standardPasswordPolicy(): Promise<boolean>;
  update(userId: string, input: ProfileUpdateInput): Promise<void>;
  changePassword(userId: string, hash: string): Promise<void>;
  record(userId: string, action: 'PROFILE.UPDATE' | 'PROFILE.CHANGE_PASSWORD', event: 'UserUpdated' | 'UserPasswordChanged', meta: RequestMeta): Promise<void>;
}
export interface ProfileStore {
  transaction<T>(work: (tx: ProfileTx) => Promise<T>): Promise<T>;
  getReputation?(userId: string, roleHint?: 'BUYER' | 'SELLER'): Promise<UserReputationSummaryDto>;
  submitRating?(userId: string, input: SubmitRatingInput, meta: RequestMeta, images?: RatingImage[]): Promise<UserEligibleRatingTransaction>;
  getRatingImage?(userId: string, imageId: string): Promise<RatingImage | undefined>;
}
