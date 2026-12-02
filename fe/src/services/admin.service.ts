import { getAccessToken, invalidateRequestCache, request, refreshSession } from '../api/client';

import { adminDashboardService } from '../features/commerce/services/admin-dashboard-service';
import type { AdminDashboardData, DashboardRange } from '../features/commerce/types/admin-dashboard-types';
export type { AdminDashboardData } from '../features/commerce/types/admin-dashboard-types';
export const isMockApiEnabled = (): boolean => false;

export type AuditModule = 'IAM' | 'COMMERCE' | 'AUCTION' | 'REPUTATION' | 'SYSTEM';
export type AuditSensitivity = 'NORMAL' | 'SENSITIVE' | 'CRITICAL';
export type AuditOutcome = 'SUCCESS' | 'DENIED' | 'FLAGGED';

export interface AuditLogItem {
  id: string;
  timestamp: string;
  timestampUtc: string;
  timeAgo: string;
  actorUserId: string | null;
  actorName: string;
  actorUsername: string;
  actorRole: 'ADMIN' | 'SELLER' | 'BUYER' | 'SUPPORT' | 'SYSTEM';
  action: string;
  actionLabel: string;
  module: AuditModule;
  entityType: string;
  entityId: string;
  entityLabel: string;
  sensitivity: AuditSensitivity;
  outcome: AuditOutcome;
  ipAddress: string;
  userAgent: string;
  traceId: string;
  checksumSha256: string;
  summary: string;
  oldValues?: Record<string, unknown> | null;
  newValues?: Record<string, unknown> | null;
}

export interface AuditLogSummary {
  totalRecords: number;
  sensitiveCount: number;
  criticalAlertsCount: number;
  lastSyncedAgo: string;
}

export interface AuditLogFilterParams {
  search?: string;
  module?: string;
  sensitivity?: string;
  outcome?: string;
  timeRange?: string;
  page?: number;
  pageSize?: number;
}

export interface AuditLogListResponse {
  summary: AuditLogSummary;
  items: AuditLogItem[];
  totalFiltered: number;
  page: number;
  pageSize: number;
}

const mockAuditLogs: AuditLogItem[] = [
  {
    id: '#AUD-90421',
    timestamp: '17/10/2026 22:41:08',
    timestampUtc: '2026-10-17T15:41:08Z',
    timeAgo: '2 phút trước',
    actorUserId: '1001',
    actorName: 'Hoàng Long',
    actorUsername: 'nexus_admin_dev',
    actorRole: 'ADMIN',
    action: 'AUCTION.ADMIN_CANCEL',
    actionLabel: 'Cưỡng chế hủy phiên đấu giá',
    module: 'AUCTION',
    entityType: 'AUCTION',
    entityId: '#AUC-9821',
    entityLabel: 'Đồng hồ Rolex Submariner 2023',
    sensitivity: 'CRITICAL',
    outcome: 'SUCCESS',
    ipAddress: '113.161.72.18',
    userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/131.0.0.0',
    traceId: 'trc-8f42d2a1-9821-4c11',
    checksumSha256: 'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855',
    summary: 'Admin hủy khẩn cấp phiên #AUC-9821 do phát hiện 2 tài khoản trùng dải IP nâng giá ảo (Shill Bidding).',
    oldValues: {
      status: 'ACTIVE',
      current_price: '285500000',
      bidding_locked: false,
      cancel_reason: null,
    },
    newValues: {
      status: 'CANCELLED',
      current_price: '285500000',
      bidding_locked: true,
      cancelled_by_role: 'ADMIN',
      cancel_reason: 'SHILL_BIDDING_DETECTED_IP_OVERLAP',
    },
  },
  {
    id: '#AUD-90420',
    timestamp: '17/10/2026 22:34:19',
    timestampUtc: '2026-10-17T15:34:19Z',
    timeAgo: '9 phút trước',
    actorUserId: '1001',
    actorName: 'Hoàng Long',
    actorUsername: 'nexus_admin_dev',
    actorRole: 'ADMIN',
    action: 'SYSTEM.CONFIG.UPDATE',
    actionLabel: 'Cập nhật cấu hình hệ thống',
    module: 'SYSTEM',
    entityType: 'SYSTEM_CONFIG',
    entityId: 'ANTI_SNIPING_EXTENSION_MINUTES',
    entityLabel: 'Tham số chống bắn tỉa đấu giá',
    sensitivity: 'SENSITIVE',
    outcome: 'SUCCESS',
    ipAddress: '113.161.72.18',
    userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/131.0.0.0',
    traceId: 'trc-7c91e0b4-3310-4a89',
    checksumSha256: '9f86d081884c7d659a2feaa0c55ad015a3bf4f1b2b0b822cd15d6c15b0f00a08',
    summary: 'Cập nhật cấu hình hệ thống ANTI_SNIPING_EXTENSION_MINUTES và giữ nguyên khóa bí mật đã che (masked).',
    oldValues: {
      config_key: 'ANTI_SNIPING_EXTENSION_MINUTES',
      config_value: '3',
      payment_webhook_secret: '********MASKED********',
    },
    newValues: {
      config_key: 'ANTI_SNIPING_EXTENSION_MINUTES',
      config_value: '5',
      payment_webhook_secret: '********MASKED********',
    },
  },
  {
    id: '#AUD-90419',
    timestamp: '17/10/2026 22:18:52',
    timestampUtc: '2026-10-17T15:18:52Z',
    timeAgo: '24 phút trước',
    actorUserId: '2048',
    actorName: 'Bế Long Giang',
    actorUsername: 'giang.belong',
    actorRole: 'BUYER',
    action: 'AUTH.REFRESH_REUSE',
    actionLabel: 'Phát hiện tái sử dụng Refresh Token',
    module: 'IAM',
    entityType: 'USER_SESSION',
    entityId: 'SES-77812',
    entityLabel: 'Phiên đăng nhập #SES-77812',
    sensitivity: 'CRITICAL',
    outcome: 'FLAGGED',
    ipAddress: '185.220.101.44',
    userAgent: 'python-requests/2.32.3',
    traceId: 'trc-4a11b8f0-7781-49d2',
    checksumSha256: '4b227777d4dd1fc61c6f884f48641d02b4d121d3fd328cb08b5531fcacdabf8a',
    summary: 'Phát hiện Refresh Token đã thu hồi bị gửi lại từ IP lạ. Hệ thống tự động thu hồi toàn bộ phiên SES-77812.',
    oldValues: {
      session_id: '77812',
      revoked_at: null,
      token_hash: 'sha256:7d865e959b2466918c9863afca942d0fb89d7c9ac0c99bafc3749504ded97730',
    },
    newValues: {
      session_id: '77812',
      revoked_at: '2026-10-17T15:18:52Z',
      security_action: 'SESSION_FAMILY_REVOKED',
    },
  },
  {
    id: '#AUD-90418',
    timestamp: '17/10/2026 21:55:04',
    timestampUtc: '2026-10-17T14:55:04Z',
    timeAgo: '48 phút trước',
    actorUserId: '1004',
    actorName: 'Trần Minh Quân',
    actorUsername: 'nexus_support_dev',
    actorRole: 'SUPPORT',
    action: 'ORDER.REFUND',
    actionLabel: 'Phê duyệt hoàn tiền đơn hàng',
    module: 'COMMERCE',
    entityType: 'ORDER',
    entityId: '#ORD-4487',
    entityLabel: 'Đơn hàng #ORD-4487 (Trần Thanh Nam)',
    sensitivity: 'SENSITIVE',
    outcome: 'SUCCESS',
    ipAddress: '14.241.120.85',
    userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 14_5) AppleWebKit/605.1.15',
    traceId: 'trc-2d90c312-4487-4e01',
    checksumSha256: 'ef2d127de37b942baad06145e54b0c619a1f22327b2ebbcfbec78f5564afe39d',
    summary: 'Support Staff phê duyệt hoàn tiền 3,290,000 đ cho đơn #ORD-4487 sau khi đối soát khiếu nại trả hàng.',
    oldValues: {
      order_id: '#ORD-4487',
      order_status: 'CANCEL_REQUESTED',
      payment_status: 'PAID_ESCROW',
      refund_amount: '0',
    },
    newValues: {
      order_id: '#ORD-4487',
      order_status: 'CANCELLED',
      payment_status: 'REFUNDED',
      refund_amount: '3290000',
      payment_reference: 'STRP_REF_****8821',
    },
  },
  {
    id: '#AUD-90417',
    timestamp: '17/10/2026 21:30:11',
    timestampUtc: '2026-10-17T14:30:11Z',
    timeAgo: '1 giờ trước',
    actorUserId: '1001',
    actorName: 'Hoàng Long',
    actorUsername: 'nexus_admin_dev',
    actorRole: 'ADMIN',
    action: 'ROLE.UPDATE',
    actionLabel: 'Cập nhật ma trận quyền của Vai trò',
    module: 'IAM',
    entityType: 'ROLE',
    entityId: 'ROLE-SUPPORT',
    entityLabel: 'Vai trò Support Staff (SUPPORT)',
    sensitivity: 'SENSITIVE',
    outcome: 'SUCCESS',
    ipAddress: '113.161.72.18',
    userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/131.0.0.0',
    traceId: 'trc-9b14e772-1092-4b55',
    checksumSha256: 'e7f6c011776e8db7cd330b54174fd76f7d0216b612387a5ffcfb81e6f0919683',
    summary: 'Cập nhật danh sách quyền cho vai trò SUPPORT theo đúng ma trận phân quyền SRS §2.7.',
    oldValues: {
      role_code: 'SUPPORT',
      permissions: ['ORDER.VIEW', 'ORDER.LIST', 'EVENT_LOG.VIEW'],
    },
    newValues: {
      role_code: 'SUPPORT',
      permissions: ['ORDER.VIEW', 'ORDER.LIST', 'ORDER.CANCEL', 'ORDER.REFUND', 'EVENT_LOG.VIEW', 'EVENT_LOG.VIEW_DETAIL', 'SHIPPING.MANUAL_OVERRIDE'],
    },
  },
  {
    id: '#AUD-90416',
    timestamp: '17/10/2026 20:45:39',
    timestampUtc: '2026-10-17T13:45:39Z',
    timeAgo: '2 giờ trước',
    actorUserId: '1001',
    actorName: 'Hoàng Long',
    actorUsername: 'nexus_admin_dev',
    actorRole: 'ADMIN',
    action: 'REPUTATION.PENALTY.APPLY',
    actionLabel: 'Áp dụng chế tài trừ điểm uy tín',
    module: 'REPUTATION',
    entityType: 'USER_REPUTATION',
    entityId: 'USR-0336',
    entityLabel: 'Bế Long Giang (Buyer)',
    sensitivity: 'SENSITIVE',
    outcome: 'SUCCESS',
    ipAddress: '113.161.72.18',
    userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/131.0.0.0',
    traceId: 'trc-5c88a109-0336-4f12',
    checksumSha256: '7902699be42c8a8e46fbbb4501726517e86b22c56a189f7625a6da49081b2451',
    summary: 'Trừ 10 điểm uy tín do quá hạn thanh toán phiên đấu giá thắng (PAYMENT_TIMEOUT_PENALTY_SCORE = 10).',
    oldValues: {
      user_id: 'USR-0336',
      reputation_score: 38,
      trust_level: 'LIMITED',
      can_bid: false,
    },
    newValues: {
      user_id: 'USR-0336',
      reputation_score: 28,
      trust_level: 'RESTRICTED',
      penalty_code: 'AUCTION_PAYMENT_TIMEOUT',
      penalty_points: -10,
      can_bid: false,
    },
  },
  {
    id: '#AUD-90415',
    timestamp: '17/10/2026 19:12:05',
    timestampUtc: '2026-10-17T12:12:05Z',
    timeAgo: '3 giờ trước',
    actorUserId: '3019',
    actorName: 'Nguyễn Minh Anh',
    actorUsername: 'minhanh.nguyen',
    actorRole: 'BUYER',
    action: 'PROFILE.RESET_PASSWORD',
    actionLabel: 'Đặt lại mật khẩu qua OTP Email',
    module: 'IAM',
    entityType: 'USER',
    entityId: 'USR-3019',
    entityLabel: 'Tài khoản minhanh.nguyen',
    sensitivity: 'NORMAL',
    outcome: 'SUCCESS',
    ipAddress: '27.72.98.14',
    userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) Mobile/15E148',
    traceId: 'trc-1e55d903-3019-4a77',
    checksumSha256: '2c624232cdd221771294dfbb310aca000a0df6ac8b66b696d90ef06fdefb64a3',
    summary: 'Người dùng hoàn tất đặt lại mật khẩu bằng OTP hợp lệ; toàn bộ phiên và refresh token cũ đã được thu hồi.',
    oldValues: {
      password_hash: '$2b$12$********MASKED_OLD_HASH********',
      active_sessions: 2,
    },
    newValues: {
      password_hash: '$2b$12$********MASKED_NEW_HASH********',
      active_sessions: 0,
      reset_otp_consumed: true,
    },
  },
  {
    id: '#AUD-90414',
    timestamp: '17/10/2026 18:05:30',
    timestampUtc: '2026-10-17T11:05:30Z',
    timeAgo: '4 giờ trước',
    actorUserId: '1004',
    actorName: 'Trần Minh Quân',
    actorUsername: 'nexus_support_dev',
    actorRole: 'SUPPORT',
    action: 'SHIPPING.MANUAL_OVERRIDE',
    actionLabel: 'Ghi đè trạng thái vận đơn thủ công',
    module: 'COMMERCE',
    entityType: 'SHIPMENT',
    entityId: '#SHP-88210',
    entityLabel: 'Vận đơn GHN · Đơn #ORD-4491',
    sensitivity: 'SENSITIVE',
    outcome: 'SUCCESS',
    ipAddress: '14.241.120.85',
    userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 14_5) AppleWebKit/605.1.15',
    traceId: 'trc-6a03f118-8821-4d90',
    checksumSha256: '19581e27de7ced00ff1ce50b2047e7a567c76b1cbaebabe5ef03f7c3017bb5b7',
    summary: 'Ghi đè trạng thái vận đơn #SHP-88210 sang DELIVERED sau khi xác nhận biên bản bàn giao có chữ ký từ GHN.',
    oldValues: {
      shipment_id: '#SHP-88210',
      carrier: 'GHN',
      internal_status: 'IN_TRANSIT',
    },
    newValues: {
      shipment_id: '#SHP-88210',
      carrier: 'GHN',
      internal_status: 'DELIVERED',
      override_reason: 'CARRIER_WEBHOOK_DELAY_VERIFIED_POD',
    },
  },
  {
    id: '#AUD-90413',
    timestamp: '17/10/2026 16:40:22',
    timestampUtc: '2026-10-17T09:40:22Z',
    timeAgo: '6 giờ trước',
    actorUserId: '1001',
    actorName: 'Hoàng Long',
    actorUsername: 'nexus_admin_dev',
    actorRole: 'ADMIN',
    action: 'AUTH.LOGIN',
    actionLabel: 'Đăng nhập hệ thống quản trị',
    module: 'IAM',
    entityType: 'USER_SESSION',
    entityId: 'SES-77901',
    entityLabel: 'Phiên quản trị #SES-77901',
    sensitivity: 'NORMAL',
    outcome: 'SUCCESS',
    ipAddress: '113.161.72.18',
    userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/131.0.0.0',
    traceId: 'trc-3f77c812-7790-4c02',
    checksumSha256: '4a44dc15364204a80fe80e9039455cc1608281820fe2b24f1e5233ade6af1dd5',
    summary: 'Quản trị viên đăng nhập thành công và khởi tạo phiên làm việc mới cùng sự kiện UserLoggedIn trong Outbox.',
    oldValues: null,
    newValues: {
      session_id: '77901',
      actor_role: 'ADMIN',
      mfa_verified: true,
      outbox_event: 'UserLoggedIn',
    },
  },
];

export type EventLogSeverity = 'INFO' | 'WARNING' | 'ERROR' | 'CRITICAL';
export type EventLogCategory = 'User' | 'Product' | 'Order' | 'Auction' | 'System' | 'Shipping' | 'Notification' | 'Cart';

export interface EventLogItem {
  id: string;
  time: string;
  timestampIso: string;
  action: string;
  severity: EventLogSeverity;
  operator: string;
  operatorRole?: string;
  message: string;
  detailMessage: string;
  type: EventLogCategory;
  aggregateType?: string;
  aggregateId?: string;
  targetCode?: string | null;
  targetName?: string | null;
  source: string;
  service: string;
  correlationId: string;
  checksumSha256: string;
  payload: Record<string, unknown>;
}

export interface EventLogFilterParams {
  search?: string;
  type?: string;
  severity?: string;
  service?: string;
  correlationId?: string;
  onlyWithPayload?: boolean;
  sortBy?: 'time' | 'action' | 'operator' | 'id';
  sortOrder?: 'asc' | 'desc';
  page?: number;
  pageSize?: number;
}

export interface EventLogListResponse {
  totalRecords: number;
  brokerStatus: {
    healthy: boolean;
    cluster: string;
    throughput: string;
    consumerLag: string;
  };
  items: EventLogItem[];
  totalFiltered: number;
  page: number;
  pageSize: number;
}

export const mockEventLogs: EventLogItem[] = [
  {
    id: '#EVT-1025',
    time: '13/10/2026 13:45:12',
    timestampIso: '2026-10-13T13:45:12Z',
    action: 'BidPlaced',
    severity: 'INFO',
    operator: 'user123@gmail.com',
    message: 'Người dùng đặt giá 1,500,000 đ cho phiên đấu giá #AUC-889.',
    detailMessage: 'Bid accepted atomically under row lock FOR UPDATE. Anti-sniping extension not triggered (remaining time > 300s).',
    type: 'Auction',
    source: 'Auction Service / Bid Engine',
    service: 'auction-service',
    correlationId: 'trace-a889-1025',
    checksumSha256: '8f434346648f6b96df89dda901c5176b10a6d83961dd3c1ac88b59b2dc327aa4',
    payload: {
      eventId: 'EVT-1025',
      timestamp: '2026-10-13T13:45:12Z',
      service: 'auction-service',
      event_type: 'BidPlaced',
      severity: 'INFO',
      details: {
        auction_id: 'AUC-889',
        bidder_email: 'user123@gmail.com',
        bid_amount_vnd: 1500000,
        previous_high_bid_vnd: 1400000,
        anti_sniping_extended: false,
      },
    },
  },
  {
    id: '#EVT-1024',
    time: '13/10/2026 13:40:05',
    timestampIso: '2026-10-13T13:40:05Z',
    action: 'SystemHealthCheckFailed',
    severity: 'ERROR',
    operator: 'System',
    message: 'Không thể kết nối đến Message Broker (Timeout 3000ms).',
    detailMessage: 'Connection to Message Broker failed after 3 retries. Timeout exceeded 3000ms.',
    type: 'System',
    source: 'Notification Service / Health Monitor',
    service: 'notification-service',
    correlationId: 'trace-b47f-1024',
    checksumSha256: '2c26b46b68ffc68ff99b453c1d30413413422d706483bfa0f98a5e886266e7ae',
    payload: {
      eventId: 'EVT-1024',
      timestamp: '2026-10-13T13:40:05Z',
      service: 'notification-service',
      event_type: 'SystemHealthCheckFailed',
      severity: 'ERROR',
      details: {
        target: 'message-broker-cluster-1',
        error_code: 'TIMEOUT_504',
        retry_count: 3,
      },
    },
  },
  {
    id: '#EVT-1023',
    time: '13/10/2026 13:15:22',
    timestampIso: '2026-10-13T13:15:22Z',
    action: 'UserRegistered',
    severity: 'INFO',
    operator: 'System',
    message: 'Tài khoản mới được tạo thành công: dangdinhdanh0309@gmail.com.',
    detailMessage: 'New Buyer account registered with default role BUYER and verification OTP dispatched via SMTP.',
    type: 'User',
    source: 'Identity Service / Registration',
    service: 'user-service',
    correlationId: 'trace-u309-1023',
    checksumSha256: '4e07408562bedb8b60ce05c1decfe3ad16b72230967de01f640b7e4729b49fce',
    payload: {
      eventId: 'EVT-1023',
      timestamp: '2026-10-13T13:15:22Z',
      service: 'user-service',
      event_type: 'UserRegistered',
      severity: 'INFO',
      details: {
        email: 'dangdinhdanh0309@gmail.com',
        assigned_role: 'BUYER',
        email_verification_required: true,
      },
    },
  },
  {
    id: '#EVT-1022',
    time: '13/10/2026 12:50:00',
    timestampIso: '2026-10-13T12:50:00Z',
    action: 'AuctionCancelled',
    severity: 'WARNING',
    operator: 'Super Admin',
    message: 'Quản trị viên đã cưỡng chế hủy phiên đấu giá #AUC-552.',
    detailMessage: 'Auction #AUC-552 force-cancelled by Administrator under privilege AUCTION.ADMIN_CANCEL. Bidding and settlement locked.',
    type: 'Auction',
    source: 'Auction Service / Admin Override',
    service: 'auction-service',
    correlationId: 'trace-a552-1022',
    checksumSha256: 'd4735e3a265e16eee03f59718b9b5d03019c07d8b6c51f90da3a666eec13ab35',
    payload: {
      eventId: 'EVT-1022',
      timestamp: '2026-10-13T12:50:00Z',
      service: 'auction-service',
      event_type: 'AuctionCancelled',
      severity: 'WARNING',
      details: {
        auction_id: 'AUC-552',
        initiated_by: 'Super Admin',
        privilege_used: 'AUCTION.ADMIN_CANCEL',
        reserved_inventory_released: true,
      },
    },
  },
  {
    id: '#EVT-1021',
    time: '13/10/2026 12:30:10',
    timestampIso: '2026-10-13T12:30:10Z',
    action: 'InventoryReserved',
    severity: 'INFO',
    operator: 'System (Commerce)',
    message: 'Đã tạm giữ tồn kho cho SKU #PROD-998 (Số lượng: 2).',
    detailMessage: 'SKU #PROD-998 reserved at warehouse WH_001 with 30-minute expiration window per INVENTORY_RESERVATION_TIMEOUT_MINUTES.',
    type: 'Product',
    source: 'Commerce Service / Inventory',
    service: 'fulfillment-service',
    correlationId: 'trace-p998-1021',
    checksumSha256: '4b227777d4dd1fc61c6f884f48641d02b4d121d3fd328cb08b5531fcacdabf8a',
    payload: {
      eventId: 'EVT-1021',
      timestamp: '2026-10-13T12:30:10Z',
      service: 'fulfillment-service',
      event_type: 'InventoryReserved',
      severity: 'INFO',
      details: {
        sku_code: 'PROD-998',
        warehouse_id: 'WH_001',
        reserved_qty: 2,
        timeout_minutes: 30,
      },
    },
  },
  {
    id: '#EVT-1020',
    time: '13/10/2026 12:05:44',
    timestampIso: '2026-10-13T12:05:44Z',
    action: 'PaymentCallbackRejected',
    severity: 'CRITICAL',
    operator: 'System (Payment)',
    message: 'Chữ ký callback không hợp lệ cho đơn hàng #ORD-4491.',
    detailMessage: 'Webhook HMAC-SHA256 signature verification failed for order #ORD-4491. Order status kept unpaid per SRS consistency rules.',
    type: 'Order',
    source: 'Payment Gateway / Fraud Guard',
    service: 'commerce-service',
    correlationId: 'trace-o4491-1020',
    checksumSha256: 'ef2d127de37b942baad06145e54b0c619a1f22327b2ebbcfbec78f5564afe39d',
    payload: {
      eventId: 'EVT-1020',
      timestamp: '2026-10-13T12:05:44Z',
      service: 'commerce-service',
      event_type: 'PaymentCallbackRejected',
      severity: 'CRITICAL',
      details: {
        order_id: 'ORD-4491',
        provider: 'STRIPE',
        error_code: 'INVALID_WEBHOOK_SIGNATURE',
        idempotency_window_minutes: 60,
      },
    },
  },
  {
    id: '#EVT-1019',
    time: '13/10/2026 11:58:02',
    timestampIso: '2026-10-13T11:58:02Z',
    action: 'ProductPublished',
    severity: 'INFO',
    operator: 'seller@luxurysaigon.vn',
    message: 'Sản phẩm #PROD-1004 đã được công bố trên Marketplace.',
    detailMessage: 'Product #PROD-1004 transitioned from DRAFT to ACTIVE after passing image count and category hierarchy validation.',
    type: 'Product',
    source: 'Catalog Service / Publishing',
    service: 'catalog-service',
    correlationId: 'trace-c1004-1019',
    checksumSha256: 'e7f6c011776e8db7cd330b54174fd76f7d0216b612387a5ffcfb81e6f0919683',
    payload: {
      eventId: 'EVT-1019',
      timestamp: '2026-10-13T11:58:02Z',
      service: 'catalog-service',
      event_type: 'ProductPublished',
      severity: 'INFO',
      details: {
        product_id: 'PROD-1004',
        seller: 'seller@luxurysaigon.vn',
        previous_status: 'DRAFT',
        new_status: 'ACTIVE',
      },
    },
  },
];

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

export interface AdminUserListResponseDto {
  summary: {
    totalUsers: number;
    buyerCount: number;
    sellerCount: number;
    supportCount: number;
    adminCount: number;
    restrictedCount: number;
  };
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

export interface AdjustAdminUserReputationInput {
  mode: 'PENALTY' | 'ADJUST';
  penaltyCode?:
    | 'PAYMENT_TIMEOUT'
    | 'CANCEL_ORDER'
    | 'COUNTERFEIT_ITEM'
    | 'SHILL_BIDDING'
    | 'OTHER_VIOLATION';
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

export interface AdminAuctionDetailDto {
  can_end_early?: boolean;
  auction_id: string;
  auction_code: string;
  product_id: string;
  product_name: string;
  sku_id: string;
  sku_code: string;
  image_url: string | null;
  starting_price: string;
  current_price: string;
  bid_increment: string;
  reserve_price: string | null;
  final_price: string | null;
  start_at: string;
  end_at: string;
  original_end_at: string;
  visibility: string;
  status: string;
  cancellation_reason: string | null;
  settled_at: string | null;
  extension_count: number;
  max_extension_count: number;
  bid_count: number;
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
  created_at: string;
  updated_at: string;
  recent_bids: { bid_id: string; bidder_name: string; bid_amount: string; status: string; placed_at: string }[];
  status_history: {
    old_status: string | null;
    new_status: string;
    reason: string | null;
    created_at: string;
  }[];
}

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
}

export type AdminRealtimeTopic =
  | 'users'
  | 'reputation'
  | 'roles'
  | 'orders'
  | 'auctions'
  | 'audit_logs'
  | 'event_logs'
  | 'dashboard';

export type AdminWsStatus = 'CONNECTING' | 'CONNECTED' | 'DISCONNECTED';

interface RealtimeListener {
  topics: Set<AdminRealtimeTopic>;
  onUpdate: (summary: string) => void;
  onStatusChange?: (status: AdminWsStatus) => void;
}

let sharedSocket: WebSocket | null = null;
let sharedStatus: AdminWsStatus = 'DISCONNECTED';
let reconnectTimer: number | null = null;
let reconnectAttempts = 0;
const realtimeListeners = new Set<RealtimeListener>();

function notifyStatus(status: AdminWsStatus): void {
  sharedStatus = status;
  for (const listener of realtimeListeners) {
    listener.onStatusChange?.(status);
  }
}

function scheduleAdminReconnect(): void {
  if(!realtimeListeners.size||reconnectTimer!==null||!getAccessToken())return;
  const delay=Math.min(30000,1000*2**Math.min(reconnectAttempts++,5));
  reconnectTimer=window.setTimeout(()=>{reconnectTimer=null;ensureAdminSocket();},delay);
}
function stopAdminSocket(): void {
  if(reconnectTimer!==null){window.clearTimeout(reconnectTimer);reconnectTimer=null;}
  const socket=sharedSocket;sharedSocket=null;socket?.close();notifyStatus('DISCONNECTED');
}
function resumeAdminSocket(): void {
  if(!getAccessToken())return;
  if(sharedSocket?.readyState===WebSocket.OPEN) {
    sharedSocket.send(JSON.stringify({type:'subscribe',accessToken:getAccessToken(),topics:['users','reputation','roles','orders','auctions','audit_logs','event_logs','dashboard']}));
  } else ensureAdminSocket();
}

function ensureAdminSocket(): void {
  if (typeof window === 'undefined' || realtimeListeners.size === 0) return;
  if (
    sharedSocket &&
    (sharedSocket.readyState === WebSocket.OPEN || sharedSocket.readyState === WebSocket.CONNECTING)
  ) {
    return;
  }

  const token = getAccessToken();
  if (!token) {
    notifyStatus('DISCONNECTED');
    return;
  }

  notifyStatus('CONNECTING');
  const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
  const wsUrl = `${protocol}//${window.location.host}/api/v1/admin/stream`;
  const ws = new WebSocket(wsUrl);
  sharedSocket = ws;
  let forbidden=false;
  const authTimer=window.setTimeout(()=>{if(sharedSocket===ws&&sharedStatus!=='CONNECTED')ws.close();},10000);

  ws.onopen = () => {
    const currentToken = getAccessToken();
    if (!currentToken) {
      ws.close();
      return;
    }
    ws.send(
      JSON.stringify({
        type: 'subscribe',
        accessToken: currentToken,
        topics: [
          'users',
          'reputation',
          'roles',
          'orders',
          'auctions',
          'audit_logs',
          'event_logs',
          'dashboard',
        ],
      }),
    );
  };

  ws.onmessage = (event) => {
    if(sharedSocket!==ws)return;
    try {
      const msg = JSON.parse(String(event.data)) as {
        type?: string;
        topics?: AdminRealtimeTopic[];
        summary?: string;
        code?: string;
      };
      if (msg.type === 'admin_stream_connected') {
        window.clearTimeout(authTimer);
        reconnectAttempts = 0;
        notifyStatus('CONNECTED');
        return;
      }
      if(msg.type==='error'){forbidden=msg.code==='FORBIDDEN';ws.close(1008);return;}
      if (msg.type === 'admin_data_updated') {
        invalidateRequestCache();
        const updatedTopics = msg.topics ?? [];
        for (const listener of realtimeListeners) {
          const match = updatedTopics.some((t) => listener.topics.has(t));
          if (match) {
            listener.onUpdate(msg.summary ?? 'Dữ liệu vừa được cập nhật theo thời gian thực.');
          }
        }
      }
    } catch {
      // ignore malformed frame
    }
  };

  ws.onclose = (event) => {
    window.clearTimeout(authTimer);
    if(sharedSocket!==ws)return;
    sharedSocket = null;
    notifyStatus('DISCONNECTED');
    if(forbidden||!realtimeListeners.size)return;
    if(event.code===1008)void refreshSession().then(scheduleAdminReconnect).catch(()=>{notifyStatus('DISCONNECTED');scheduleAdminReconnect();});
    else scheduleAdminReconnect();
  };

  ws.onerror = () => {
    ws.close();
  };
}

export function subscribeAdminRealtime(
  topics: AdminRealtimeTopic[],
  onUpdate: (summary: string) => void,
  onStatusChange?: (status: AdminWsStatus) => void,
): () => void {
  let debounceTimer: number | null = null;
  const listener: RealtimeListener = {
    topics: new Set(topics),
    onUpdate: (summary: string) => {
      if (debounceTimer !== null) {
        window.clearTimeout(debounceTimer);
      }
      debounceTimer = window.setTimeout(() => {
        debounceTimer = null;
        onUpdate(summary);
      }, 220);
    },
    onStatusChange,
  };

  if(realtimeListeners.size===0){window.addEventListener('online',resumeAdminSocket);window.addEventListener('nexus:session',resumeAdminSocket);window.addEventListener('nexus:expired',stopAdminSocket);}
  realtimeListeners.add(listener);
  onStatusChange?.(sharedStatus);
  ensureAdminSocket();

  return () => {
    if (debounceTimer !== null) {
      window.clearTimeout(debounceTimer);
    }
    realtimeListeners.delete(listener);
    if (realtimeListeners.size === 0) {
      window.removeEventListener('online',resumeAdminSocket);window.removeEventListener('nexus:session',resumeAdminSocket);window.removeEventListener('nexus:expired',stopAdminSocket);
      if (reconnectTimer !== null) {
        window.clearTimeout(reconnectTimer);
        reconnectTimer = null;
      }
      if (sharedSocket) {
        sharedSocket.close();
        sharedSocket = null;
      }
      sharedStatus = 'DISCONNECTED';
    }
  };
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

export const adminService = {
  async getUsers(params: {
    search?: string;
    role?: string;
    status?: string;
    page?: number;
    pageSize?: number;
  } = {}, signal?: AbortSignal): Promise<AdminUserListResponseDto> {
    const query = new URLSearchParams();
    if (params.search?.trim()) query.set('search', params.search.trim());
    if (params.role && params.role !== 'ALL') query.set('role', params.role);
    if (params.status && params.status !== 'ALL') query.set('status', params.status);
    if (params.page) query.set('page', String(params.page));
    if (params.pageSize) query.set('pageSize', String(params.pageSize));
    const qs = query.toString();
    return request<AdminUserListResponseDto>(`/admin/users${qs ? `?${qs}` : ''}`, { signal }, true);
  },

  async getUserDetail(userId: string, signal?: AbortSignal): Promise<AdminUserDetailDto> {
    return request<AdminUserDetailDto>(`/admin/users/${encodeURIComponent(userId)}`, { signal }, true);
  },

  async getUserActivity(userId: string): Promise<AdminUserActivityDto> {
    return request<AdminUserActivityDto>(
      `/admin/users/${encodeURIComponent(userId)}/activity`,
      {},
      true,
    );
  },

  async getReputationHistory(params: {
    search?: string;
    mode?: string;
    page?: number;
    pageSize?: number;
  } = {}): Promise<AdminReputationHistoryListResponseDto> {
    const query = new URLSearchParams();
    if (params.search?.trim()) query.set('search', params.search.trim());
    if (params.mode && params.mode !== 'ALL') query.set('mode', params.mode);
    if (params.page) query.set('page', String(params.page));
    if (params.pageSize) query.set('pageSize', String(params.pageSize));
    const qs = query.toString();
    return request<AdminReputationHistoryListResponseDto>(
      `/admin/reputation/history${qs ? `?${qs}` : ''}`,
      {},
      true,
    );
  },

  async createUser(input: CreateAdminUserInput): Promise<AdminUserDetailDto> {
    return request<AdminUserDetailDto>(
      '/admin/users',
      { method: 'POST', body: JSON.stringify(input) },
      true,
    );
  },

  async updateUser(userId: string, input: UpdateAdminUserInput): Promise<AdminUserDetailDto> {
    return request<AdminUserDetailDto>(
      `/admin/users/${encodeURIComponent(userId)}`,
      { method: 'PUT', body: JSON.stringify(input) },
      true,
    );
  },

  async updateUserRoles(userId: string, roleCodes: string[]): Promise<AdminUserDetailDto> {
    return request<AdminUserDetailDto>(
      `/admin/users/${encodeURIComponent(userId)}/roles`,
      { method: 'PUT', body: JSON.stringify({ roleCodes }) },
      true,
    );
  },

  async deleteUser(userId: string): Promise<{ message: string }> {
    return request<{ message: string }>(
      `/admin/users/${encodeURIComponent(userId)}`,
      { method: 'DELETE', body: '{}' },
      true,
    );
  },

  async changeUserPassword(userId: string, newPassword: string): Promise<{ message: string }> {
    return request<{ message: string }>(
      `/admin/users/${encodeURIComponent(userId)}/password`,
      { method: 'POST', body: JSON.stringify({ newPassword }) },
      true,
    );
  },

  async adjustUserReputation(
    userId: string,
    input: AdjustAdminUserReputationInput,
  ): Promise<AdminUserDetailDto> {
    return request<AdminUserDetailDto>(
      `/admin/users/${encodeURIComponent(userId)}/reputation`,
      { method: 'POST', body: JSON.stringify(input) },
      true,
    );
  },

  async getRoles(): Promise<{ items: AdminRoleSummaryDto[] }> {
    return request<{ items: AdminRoleSummaryDto[] }>('/admin/roles', {}, true);
  },

  async getPermissions(): Promise<{ items: AdminPermissionDto[] }> {
    return request<{ items: AdminPermissionDto[] }>('/admin/permissions', {}, true);
  },

  async createRole(input: CreateAdminRoleInput): Promise<{ message: string }> {
    return request<{ message: string }>(
      '/admin/roles',
      { method: 'POST', body: JSON.stringify(input) },
      true,
    );
  },

  async updateRole(roleCode: string, input: UpdateAdminRoleInput): Promise<{ message: string }> {
    return request<{ message: string }>(
      `/admin/roles/${encodeURIComponent(roleCode)}`,
      { method: 'PUT', body: JSON.stringify(input) },
      true,
    );
  },

  async deleteRole(roleCode: string): Promise<{ message: string }> {
    return request<{ message: string }>(
      `/admin/roles/${encodeURIComponent(roleCode)}`,
      { method: 'DELETE', body: '{}' },
      true,
    );
  },

  async getOrders(params: {
    search?: string;
    status?: string;
    page?: number;
    pageSize?: number;
  } = {}): Promise<AdminOrderListResponseDto> {
    const query = new URLSearchParams();
    if (params.search?.trim()) query.set('search', params.search.trim());
    if (params.status && params.status !== 'ALL') query.set('status', params.status);
    if (params.page) query.set('page', String(params.page));
    if (params.pageSize) query.set('pageSize', String(params.pageSize));
    const qs = query.toString();
    return request<AdminOrderListResponseDto>(`/admin/orders${qs ? `?${qs}` : ''}`, {}, true);
  },

  async getAuctions(params: {
    search?: string;
    status?: string;
    page?: number;
    pageSize?: number;
  } = {}): Promise<AdminAuctionListResponseDto> {
    const query = new URLSearchParams();
    if (params.search?.trim()) query.set('search', params.search.trim());
    if (params.status && params.status !== 'ALL') query.set('status', params.status);
    if (params.page) query.set('page', String(params.page));
    if (params.pageSize) query.set('pageSize', String(params.pageSize));
    const qs = query.toString();
    return request<AdminAuctionListResponseDto>(`/admin/auctions${qs ? `?${qs}` : ''}`, {}, true);
  },

  async getAuctionDetail(auctionId: string): Promise<AdminAuctionDetailDto> {
    return request<AdminAuctionDetailDto>(
      `/admin/auctions/${encodeURIComponent(auctionId)}`,
      {},
      true,
    );
  },

  async getAuctionBidHistory(
    auctionId: string,
    params: { page?: number; pageSize?: number } = {},
  ): Promise<AdminAuctionBidHistoryResponseDto> {
    const query = new URLSearchParams();
    if (params.page) query.set('page', String(params.page));
    if (params.pageSize) query.set('pageSize', String(params.pageSize));
    const qs = query.toString();
    return request<AdminAuctionBidHistoryResponseDto>(
      `/admin/auctions/${encodeURIComponent(auctionId)}/bids${qs ? `?${qs}` : ''}`,
      {},
      true,
    );
  },

  async cancelAuction(auctionId: string): Promise<{ message: string }> {
    return request<{ message: string }>(
      `/admin/auctions/${encodeURIComponent(auctionId)}/cancel`,
      { method: 'POST', body: '{}' },
      true,
    );
  },

  async endAuctionEarly(auctionId: string): Promise<AdminAuctionDetailDto> {
    return request<AdminAuctionDetailDto>(
      `/admin/auctions/${encodeURIComponent(auctionId)}/end-early`,
      { method: 'POST', body: '{}' },
      true,
    );
  },

  async getDashboardData(timeRange: DashboardRange = '30days'): Promise<AdminDashboardData> {
    return adminDashboardService.get(timeRange);
  },

  async getAuditLogs(params: AuditLogFilterParams = {}, signal?: AbortSignal): Promise<AuditLogListResponse> {
    const query = new URLSearchParams();
    if (params.search) query.set('search', params.search);
    if (params.module && params.module !== 'ALL') query.set('module', params.module);
    if (params.sensitivity && params.sensitivity !== 'ALL') query.set('sensitivity', params.sensitivity);
    if (params.outcome && params.outcome !== 'ALL') query.set('outcome', params.outcome);
    if (params.timeRange) query.set('timeRange', params.timeRange);
    if (params.page) query.set('page', String(params.page));
    if (params.pageSize) query.set('pageSize', String(params.pageSize));
    const qs = query.toString();

    return request<AuditLogListResponse>(`/admin/audit-logs${qs ? `?${qs}` : ''}`, { signal }, true);
  },

  async getEventLogs(params: EventLogFilterParams = {}): Promise<EventLogListResponse> {
    const query = new URLSearchParams();
    if (params.search) query.set('search', params.search);
    if (params.type && params.type !== 'All') query.set('type', params.type);
    if (params.severity && params.severity !== 'All') query.set('severity', params.severity);
    if (params.service && params.service !== 'ALL') query.set('service', params.service);
    if (params.correlationId) query.set('correlationId', params.correlationId);
    if (params.sortBy) query.set('sortBy', params.sortBy);
    if (params.sortOrder) query.set('sortOrder', params.sortOrder);
    if (params.page) query.set('page', String(params.page));
    if (params.pageSize) query.set('pageSize', String(params.pageSize));
    const qs = query.toString();

    return request<EventLogListResponse>(`/admin/event-logs${qs ? `?${qs}` : ''}`, {}, true);
  },

  async getEventLogDetail(eventLogId: string, signal?: AbortSignal): Promise<EventLogItem> {
    return request<EventLogItem>(`/admin/event-logs/${encodeURIComponent(eventLogId)}`, signal ? { signal, cache: 'no-store' } : {}, true);
  },

  // =========================================================================
  // SHIPPING & LOGISTICS (ROLE ADMIN - SRS 3.6.2 & RBAC)
  // =========================================================================

  async getShippingStats(): Promise<AdminShippingStats> {
    return request<AdminShippingStats>('/admin/shipping/stats', {}, true);
  },

  async listShipments(params: { search?: string; carrier?: string; status?: string; page?: number; pageSize?: number } = {}): Promise<AdminShipmentListResponse> {
    const q = new URLSearchParams();
    if (params.search) q.set('search', params.search);
    if (params.carrier && params.carrier !== 'Tất cả') q.set('carrier', params.carrier);
    if (params.status && params.status !== 'Tất cả') q.set('status', params.status);
    if (params.page) q.set('page', String(params.page));
    if (params.pageSize) q.set('pageSize', String(params.pageSize));
    const qs = q.toString();
    return request<AdminShipmentListResponse>(`/admin/shipping/shipments${qs ? `?${qs}` : ''}`, {}, true);
  },

  async getShipmentDetail(shipmentUuid: string): Promise<AdminShipmentItem> {
    return request<AdminShipmentItem>(`/admin/shipping/shipments/${encodeURIComponent(shipmentUuid)}`, {}, true);
  },

  async listEligibleOrders(signal?: AbortSignal): Promise<AdminEligibleOrder[]> {
    return request<AdminEligibleOrder[]>('/admin/shipping/eligible-orders', { signal, cache: 'no-store' }, true);
  },

  async quoteShipping(data: AdminShippingQuoteRequest): Promise<AdminShippingQuote> {
    return request<AdminShippingQuote>('/admin/shipping/quote', {
      method: 'POST',
      body: JSON.stringify(data),
    }, true);
  },

  async createShipment(data: { orderId: string; carrierCode: string; serviceType?: string; customTrackingNumber?: string; note?: string }): Promise<AdminShipmentItem> {
    return request<AdminShipmentItem>('/admin/shipping/shipments', {
      method: 'POST',
      body: JSON.stringify(data),
    }, true);
  },

  async updateShipmentStatus(shipmentUuid: string, data: { status: string; note?: string }): Promise<AdminShipmentItem> {
    return request<AdminShipmentItem>(`/admin/shipping/shipments/${encodeURIComponent(shipmentUuid)}/status`, {
      method: 'PATCH',
      body: JSON.stringify(data),
    }, true);
  },

  async manualOverrideShipment(shipmentUuid: string, data: { status: string; reason: string; location?: string; note?: string }): Promise<AdminShipmentItem> {
    return request<AdminShipmentItem>(`/admin/shipping/shipments/${encodeURIComponent(shipmentUuid)}/manual-override`, {
      method: 'POST',
      body: JSON.stringify(data),
    }, true);
  },
};

export interface AdminShippingStats {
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

export type AdminShippingQuoteRequest =
  | { orderId: string; toDistrictId?: number; toWardCode?: string; weightGrams?: number; declaredValue?: number }
  | { toDistrictId: number; toWardCode: string; weightGrams: number; declaredValue?: number };

export interface AdminShippingQuote {
  carrierCode: 'GHN';
  serviceType: string;
  shippingFee: number | null;
  estimatedDaysMin: number;
  estimatedDaysMax: number;
  estimatedDeliveryAt: string | null;
  feeSource: 'GHN' | 'ORDER_CHECKOUT' | 'UNAVAILABLE';
}

export interface AdminShipmentHistory {
  id: string; // UUID
  historyId: string; // UUID
  time: string;
  event: string;
  location: string;
  status: string;
  eventKey: string;
  occurredAt: string;
}

export interface AdminShipmentItem {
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
  status: 'DELIVERING' | 'TRANSIT' | 'FAILED' | 'RETURNED' | 'DONE';
  rawStatus: string;
  shippingFee: number;
  productName: string;
  productImage?: string | null;
  skuCode: string;
  failureReason: string | null;
  createdAt: string;
  updatedAt: string;
  history?: AdminShipmentHistory[];
  currentLocation?: string;
  hasManualOverride?: boolean;
  overrideReason?: string | null;
}

export interface AdminShipmentListResponse {
  items: AdminShipmentItem[];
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

export interface AdminEligibleOrder {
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
