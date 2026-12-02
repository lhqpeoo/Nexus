import type { RequestMeta } from '../user/types/auth.js';
import type { SellerAuctionDetail } from '../auction/seller-auction-types.js';

export type AdminUserRoleCode = 'BUYER' | 'SELLER' | 'SUPPORT' | 'ADMIN';
export type AdminUserStatus = 'ACTIVE' | 'LOCKED' | 'PENDING' | 'DELETED';
export type AdminTrustLevel = 'HIGH' | 'NORMAL' | 'LOW' | 'RESTRICTED';

export interface AdminUserAddressDto {
  recipientName: string;
  phone: string;
  addressLine: string;
  ward: string;
  district: string;
  province: string;
}

export interface AdminUserItemDto {
  userId: string;
  username: string;
  fullName: string;
  email: string;
  phone: string;
  identityNumber: string;
  gender: string;
  dateOfBirth: string;
  roles: string[];
  primaryRole: AdminUserRoleCode;
  status: AdminUserStatus;
  reputationScore: number;
  trustLevel: AdminTrustLevel;
  canSell: boolean;
  canBid: boolean;
  addressSummary: string;
  defaultAddress: AdminUserAddressDto | null;
  emailVerified: boolean;
  lastLoginAt: string | null;
  createdAt: string;
}

export interface AdminUserReputationHistoryItem {
  eventId: string;
  action: string;
  eventType: string;
  pointsDelta: number;
  oldScore: number;
  newScore: number;
  reason: string;
  penaltyCode: string | null;
  actorName: string;
  occurredAt: string;
}

export interface AdminUserOrderSummaryItem {
  orderId: string;
  orderCode: string;
  roleInOrder: 'BUYER' | 'SELLER';
  counterpartyName: string;
  itemsSummary: string;
  itemCount: number;
  totalAmount: number;
  status: string;
  paymentStatus: string;
  createdAt: string;
}

export interface AdminUserAuctionSummaryItem {
  auctionId: string;
  auctionCode: string;
  productName: string;
  roleInAuction: 'SELLER' | 'WINNER' | 'BIDDER';
  currentPrice: number;
  startingPrice: number;
  status: string;
  endAt: string;
  createdAt: string;
}

export interface AdminUserActivityDto {
  userId: string;
  summary: {
    totalOrders: number;
    completedOrders: number;
    cancelledOrders: number;
    completionRate: number;
    totalAuctions: number;
    wonAuctions: number;
    bidsCount: number;
    violationsCount: number;
    disputesCount: number;
  };
  orders: AdminUserOrderSummaryItem[];
  auctions: AdminUserAuctionSummaryItem[];
}

export interface AdminReputationHistoryEntryDto {
  eventId: string;
  userId: string;
  userFullName: string;
  username: string;
  userRole: AdminUserRoleCode;
  action: string;
  mode: 'PENALTY' | 'ADJUST' | 'INIT';
  eventType: string;
  pointsDelta: number;
  oldScore: number;
  newScore: number;
  reason: string;
  penaltyCode: string | null;
  actorName: string;
  occurredAt: string;
}

export interface AdminReputationHistoryListResponseDto {
  items: AdminReputationHistoryEntryDto[];
  totalItems: number;
  page: number;
  pageSize: number;
  totalPages: number;
  summary: {
    totalEvents: number;
    penaltyEvents: number;
    adjustEvents: number;
  };
}

export interface AdminUserDetailDto extends AdminUserItemDto {
  activeSessionCount: number;
  failedLoginAttempts: number;
  reputationThresholds: {
    initialDefaultScore: number;
    minReputationToSell: number;
    minReputationToBid: number;
    paymentTimeoutPenaltyScore: number;
  };
  reputationHistory: AdminUserReputationHistoryItem[];
}

export interface AdminUserListSummaryDto {
  totalUsers: number;
  buyerCount: number;
  sellerCount: number;
  supportCount: number;
  adminCount: number;
  restrictedCount: number;
}

export interface AdminUserListQuery {
  search?: string;
  role?: string;
  status?: string;
  page: number;
  pageSize: number;
}

export interface AdminUserListResponseDto {
  summary: AdminUserListSummaryDto;
  items: AdminUserItemDto[];
  totalItems: number;
  page: number;
  pageSize: number;
  totalPages: number;
}

export interface CreateAdminUserInput {
  username: string;
  fullName: string;
  email: string;
  phone: string;
  identityNumber: string;
  gender: 'MALE' | 'FEMALE' | 'OTHER';
  dateOfBirth: string;
  password: string;
  roleCode: AdminUserRoleCode;
  address: {
    addressLine: string;
    ward?: string;
    district?: string;
    province?: string;
  };
}

export interface UpdateAdminUserInput {
  fullName: string;
  email: string;
  phone: string;
  identityNumber: string;
  gender: 'MALE' | 'FEMALE' | 'OTHER';
  dateOfBirth: string;
  status: 'ACTIVE' | 'LOCKED' | 'PENDING';
  address: {
    addressLine: string;
    ward?: string;
    district?: string;
    province?: string;
  };
}

export interface ChangeAdminUserPasswordInput {
  newPassword: string;
}

export interface AdjustAdminUserReputationInput {
  mode: 'PENALTY' | 'ADJUST';
  penaltyCode?: 'PAYMENT_TIMEOUT' | 'CANCEL_ORDER' | 'COUNTERFEIT_ITEM' | 'SHILL_BIDDING' | 'OTHER_VIOLATION';
  pointsDelta: number;
  reason: string;
}

export interface AdminRoleSummaryDto {
  roleCode: string;
  roleName: string;
  description: string;
  userCount: number;
  permissions: {
    permissionCode: string;
    permissionName: string;
    moduleName: string;
    description: string;
  }[];
}

export interface AdminPermissionDto {
  permissionCode: string;
  permissionName: string;
  moduleName: string;
  description: string;
}

export interface CreateAdminRoleInput {
  roleCode: string;
  roleName: string;
  description: string;
  permissionCodes: string[];
}

export interface UpdateAdminRoleInput {
  roleName: string;
  description: string;
  permissionCodes: string[];
}

export interface AdminOrderOverviewItemDto {
  displayStatus?: string;
  shipmentStatus?: string | null;
  orderId: string;
  orderCode: string;
  buyerName: string;
  buyerEmail: string;
  sellerName: string;
  sourceType: string;
  totalAmount: string;
  shippingFee: string;
  status: string;
  paymentMethod: string;
  paymentStatus: string;
  createdAt: string;
}

export interface AdminOrderListResponseDto {
  summary: {
    totalOrders: number;
    pendingCount: number;
    shippingCount: number;
    completedCount: number;
    cancelledCount: number;
    gmvTotal: string;
  };
  items: AdminOrderOverviewItemDto[];
  totalItems: number;
  page: number;
  pageSize: number;
}

export interface AdminAuctionOverviewItemDto {
  auctionId: string;
  auctionCode: string;
  productName: string;
  sellerName: string;
  startingPrice: string;
  currentPrice: string;
  bidIncrement: string;
  bidCount: number;
  status: string;
  startAt: string;
  endAt: string;
}

export interface AdminAuctionListResponseDto {
  summary: {
    totalAuctions: number;
    activeCount: number;
    scheduledCount: number;
    settledCount: number;
    cancelledCount: number;
    totalBids: number;
  };
  items: AdminAuctionOverviewItemDto[];
  totalItems: number;
  page: number;
  pageSize: number;
}

export type AdminAuctionDetailDto = Omit<SellerAuctionDetail, 'recent_bids'> & {
  recent_bids: (SellerAuctionDetail['recent_bids'][number] & { bidder_name: string })[];
  seller_name: string;
  winner_name: string | null;
  settlement: {
    status: string;
    final_price: string | null;
    payment_deadline_at: string | null;
    order_id: string | null;
    order_code: string | null;
    order_status: string | null;
    payment_status: string | null;
  } | null;
};

export interface AdminAuctionBidHistoryItemDto {
  bid_id: string;
  bidder_name: string;
  bid_amount: string;
  status: string;
  placed_at: string;
}

export interface AdminAuctionBidHistoryResponseDto {
  items: AdminAuctionBidHistoryItemDto[];
  totalItems: number;
  page: number;
  pageSize: number;
  totalPages: number;
};

export interface AdminAuditLogItemDto {
  id: string;
  timestamp: string;
  actorName: string;
  actorRole: string;
  actorUsername: string;
  action: string;
  actionLabel: string;
  module: 'IAM' | 'Catalog' | 'Order' | 'Auction' | 'System';
  entityType: string;
  entityId: string;
  entityLabel: string;
  sensitivity: 'NORMAL' | 'SENSITIVE' | 'CRITICAL';
  outcome: 'SUCCESS' | 'DENIED' | 'WARNING';
  ipAddress: string;
  userAgent: string;
  traceId: string;
  summary: string;
  oldValues: Record<string, unknown> | null;
  newValues: Record<string, unknown> | null;
}

export interface AdminAuditLogListResponseDto {
  summary: {
    totalRecords: number;
    sensitiveCount: number;
    criticalAlertsCount: number;
    lastSyncedAgo: string;
  };
  items: AdminAuditLogItemDto[];
  totalFiltered: number;
  page: number;
  pageSize: number;
}

export interface AdminEventLogItemDto {
  id: string;
  time: string;
  timestampIso?: string;
  action: string;
  severity: 'INFO' | 'WARNING' | 'CRITICAL';
  operator: string;
  operatorRole: string;
  message: string;
  detailMessage: string;
  type: 'Auction' | 'User' | 'Order' | 'Product' | 'System' | 'Shipping' | 'Notification' | 'Cart' | string;
  aggregateType: string;
  aggregateId: string;
  targetCode?: string | null;
  targetName?: string | null;
  source: string;
  service: string;
  correlationId: string;
  checksumSha256: string;
  payload: Record<string, unknown>;
}

export interface AdminEventLogListResponseDto {
  totalRecords: number;
  brokerStatus: {
    healthy: boolean;
    cluster: string;
    throughput: string;
    consumerLag: string;
  };
  items: AdminEventLogItemDto[];
  totalFiltered: number;
  page: number;
  pageSize: number;
}

export interface AdminDashboardResponseDto {
  generatedAt: string;
  range: { key: 'today' | '7days' | '30days'; from: string; to: string; previousFrom: string; timezone: 'UTC' };
  metrics: {
    gmv: { value: string; previous: string; change: number | null };
    orders: { value: number; previous: number; change: number | null };
    users: { value: number; previous: number; change: number | null };
    activeAuctions: number;
  };
  chartSeries: { date: string; gmv: string; orders: number; bids: number }[];
  orderStatuses: { status: string; count: number }[];
  topAuctions: { auctionId: string; code: string; productName: string; startingPrice: string; currentPrice: string; bidCount: number; endAt: string }[];
  recentEvents: { eventId: string; type: string; title: string; module: string; actor: string; occurredAt: string | null }[];
  database: { latencyMs: number; checkedAt: string };
  systemHealth: { component: string; status: string; latencyMs: number | null; checkedAt: string | null }[];
  outbox: { pending: number; failed: number; oldestPendingAt: string | null };
}

export type AdminRealtimeTopic =
  | 'users'
  | 'reputation'
  | 'roles'
  | 'orders'
  | 'auctions'
  | 'shipping'
  | 'audit_logs'
  | 'event_logs'
  | 'dashboard';

export interface AdminRealtimePublisher {
  publishUpdate(topics: AdminRealtimeTopic[], summary?: string): void;
}

export interface AdminRepository {
  listUsers(query: AdminUserListQuery): Promise<AdminUserListResponseDto>;
  getUserDetail(userId: string): Promise<AdminUserDetailDto>;
  createUser(
    actorUserId: string,
    input: CreateAdminUserInput,
    passwordHash: string,
    meta: RequestMeta,
  ): Promise<AdminUserDetailDto>;
  updateUser(
    actorUserId: string,
    targetUserId: string,
    input: UpdateAdminUserInput,
    meta: RequestMeta,
  ): Promise<AdminUserDetailDto>;
  deleteUser(actorUserId: string, targetUserId: string, meta: RequestMeta): Promise<void>;
  changeUserPassword(
    actorUserId: string,
    targetUserId: string,
    newPasswordHash: string,
    newPlainPassword: string,
    meta: RequestMeta,
  ): Promise<void>;
  adjustUserReputation(
    actorUserId: string,
    targetUserId: string,
    input: AdjustAdminUserReputationInput,
    meta: RequestMeta,
  ): Promise<AdminUserDetailDto>;
  listRoles(): Promise<AdminRoleSummaryDto[]>;
  listPermissions(): Promise<AdminPermissionDto[]>;
  createRole(actorUserId: string, input: CreateAdminRoleInput, meta: RequestMeta): Promise<void>;
  updateRole(
    actorUserId: string,
    roleCode: string,
    input: UpdateAdminRoleInput,
    meta: RequestMeta,
  ): Promise<void>;
  deleteRole(actorUserId: string, roleCode: string, meta: RequestMeta): Promise<void>;
  assignUserRoles(
    actorUserId: string,
    targetUserId: string,
    roleCodes: string[],
    meta: RequestMeta,
  ): Promise<AdminUserDetailDto>;
  listOrders(query: { search?: string; status?: string; page: number; pageSize: number }): Promise<AdminOrderListResponseDto>;
  listAuctions(query: { search?: string; status?: string; page: number; pageSize: number }): Promise<AdminAuctionListResponseDto>;
  getAuctionDetail(auctionId: string): Promise<AdminAuctionDetailDto>;
  listAuctionBidHistory(auctionId: string, page: number, pageSize: number): Promise<AdminAuctionBidHistoryResponseDto>;
  cancelAuction(actorUserId: string, auctionId: string, meta: RequestMeta): Promise<void>;
  listAuditLogs(query: {
    search?: string;
    module?: string;
    sensitivity?: string;
    outcome?: string;
    timeRange?: string;
    page: number;
    pageSize: number;
  }): Promise<AdminAuditLogListResponseDto>;
  listEventLogs(query: {
    search?: string;
    type?: string;
    severity?: string;
    service?: string;
    correlationId?: string;
    sortBy?: 'time' | 'action' | 'operator' | 'id';
    sortOrder?: 'asc' | 'desc';
    page: number;
    pageSize: number;
  }): Promise<AdminEventLogListResponseDto>;
  getEventLogDetail(eventLogId: string): Promise<AdminEventLogItemDto | null>;
  getDashboard(timeRange: string): Promise<AdminDashboardResponseDto>;
  getShippingStats(): Promise<AdminShippingStatsDto>;
  listShipments(query: AdminShipmentListQuery): Promise<AdminShipmentListResponseDto>;
  getShipmentDetail(shipmentUuid: string): Promise<AdminShipmentItemDto | null>;
  listEligibleOrders(): Promise<AdminEligibleOrderDto[]>;
  getShippingQuoteContext(orderId: string): Promise<AdminShippingQuoteContext | null>;
  createShipment(
    actorUserId: string,
    input: CreateAdminShipmentInput,
    meta: RequestMeta,
    carrierOrder?: {
      trackingNumber: string;
      serviceType: string;
      estimatedDeliveryAt?: string | null;
    },
  ): Promise<AdminShipmentItemDto>;
  updateShipmentStatus(
    actorUserId: string,
    shipmentUuid: string,
    status: string,
    note: string | undefined,
    meta: RequestMeta,
  ): Promise<AdminShipmentItemDto>;
  manualOverrideShipment(
    actorUserId: string,
    shipmentUuid: string,
    input: ManualOverrideShipmentInput,
    meta: RequestMeta,
  ): Promise<AdminShipmentItemDto>;
  getUserActivity(userId: string): Promise<AdminUserActivityDto>;
  listReputationHistory(query: {
    search?: string;
    mode?: string;
    page: number;
    pageSize: number;
  }): Promise<AdminReputationHistoryListResponseDto>;
}

export interface AdminShippingStatsDto {
  activeShipments: number;
  readyForPickupCount: number;
  inTransitCount: number;
  activeChange: string;
  deliveredCount: number;
  deliveredToday: number;
  issuesCount: number;
  issuesAttention: number;
  successRate: number;
  successRateChange: string;
  totalShipments: number;
  carrierMetrics: Array<{
    carrierCode: string;
    carrierName: string;
    totalShipments: number;
    deliveredShipments: number;
    successRate: number;
    avgDeliveryDays: number;
  }>;
}

export interface AdminShipmentHistoryDto {
  id: string; // UUID
  historyId: string; // UUID
  time: string;
  event: string;
  location: string;
  status: string;
  eventKey: string;
  occurredAt: string;
}

export interface AdminShipmentItemDto {
  id: string; // UUID
  shipmentId: string; // UUID
  shipmentCode: string;
  trackingCode: string;
  trackingNumber: string;
  orderId: string; // UUID
  orderCode: string;
  orderPrice: string;
  carrier: string;
  carrierCode: string;
  serviceType: string;
  senderName: string;
  senderLocation: string;
  senderUserId?: string; // UUID
  recipientName: string;
  recipientAddress: string;
  recipientPhone: string;
  weight: string;
  status: 'DELIVERING' | 'TRANSIT' | 'FAILED' | 'RETURNED' | 'DONE' | 'READY_FOR_PICKUP' | 'PICKED_UP' | 'IN_TRANSIT' | 'DELIVERED' | 'CANCELLED';
  rawStatus: string;
  shippingFee: number;
  productName: string;
  productImage?: string | null;
  skuCode: string;
  failureReason: string | null;
  createdAt: string;
  updatedAt: string;
  history?: AdminShipmentHistoryDto[];
  currentLocation?: string;
  hasManualOverride?: boolean;
  overrideReason?: string | null;
}

export interface AdminShipmentListQuery {
  search?: string;
  carrier?: string;
  status?: string;
  page: number;
  pageSize: number;
}

export interface AdminShipmentListResponseDto {
  items: AdminShipmentItemDto[];
  totalItems: number;
  page: number;
  pageSize: number;
  summary: {
    activeCount: number;
    deliveredCount: number;
    issuesCount: number;
    successRate: number;
  };
}

export interface AdminEligibleOrderDto {
  id: string; // UUID
  orderId: string; // UUID
  orderCode: string;
  buyerName: string;
  buyerPhone: string;
  sellerName: string;
  totalAmount: number;
  shippingFee: number;
  shippingMethod: string;
  recipientName: string;
  recipientPhone: string;
  recipientAddress: string;
  itemsCount: number;
  productName: string;
  productImage?: string | null;
  skuCode: string;
}

export interface AdminShippingQuoteContext {
  orderId: string;
  orderCode: string;
  shippingFee: number;
  subtotal: number;
  totalAmount: number;
  paymentMethod: string | null;
  recipientName: string;
  recipientPhone: string;
  addressLine: string;
  toDistrictId: number | null;
  toWardCode: string | null;
  weightGrams: number;
  items: Array<{ name: string; code: string; quantity: number; price: number; weightGrams: number }>;
}

export interface CreateAdminShipmentInput {
  orderId: string; // UUID
  carrierCode: string;
  serviceType?: string;
  customTrackingNumber?: string;
  note?: string;
}

export interface ManualOverrideShipmentInput {
  status: string;
  reason: string;
  location?: string;
  note?: string;
}
