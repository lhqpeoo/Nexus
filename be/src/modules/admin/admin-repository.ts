import { AdminDashboardRepository } from './admin-dashboard-repository.js';
import { createHash, randomUUID } from 'node:crypto';
import { compare } from 'bcryptjs';
import type pg from 'pg';
import { AppError } from '../../shared/errors.js';
import { MIN_REPUTATION_FOR_DIRECT_SALES } from '../reputation/seller-selling-policy.js';
import { MIN_REPUTATION_TO_BID } from '../reputation/buyer-reputation-policy.js';
import { utcTimestamp } from '../../shared/utc-timestamp.js';
import { wholeVnd } from '../../shared/utils/numeric-parser.js';
import type { RequestMeta } from '../user/types/auth.js';
import type {
  AdjustAdminUserReputationInput,
  AdminAuctionDetailDto,
  AdminAuctionBidHistoryResponseDto,
  AdminAuctionListResponseDto,
  AdminAuditLogItemDto,
  AdminAuditLogListResponseDto,
  AdminDashboardResponseDto,
  AdminEventLogItemDto,
  AdminEventLogListResponseDto,
  AdminOrderListResponseDto,
  AdminPermissionDto,
  AdminRepository,
  AdminRoleSummaryDto,
  AdminShippingStatsDto,
  AdminShipmentListQuery,
  AdminShipmentListResponseDto,
  AdminShipmentItemDto,
  AdminShipmentHistoryDto,
  AdminEligibleOrderDto,
  AdminShippingQuoteContext,
  CreateAdminShipmentInput,
  CreateAdminRoleInput,
  ManualOverrideShipmentInput,
  AdminTrustLevel,
  AdminUserActivityDto,
  AdminUserAddressDto,
  AdminUserAuctionSummaryItem,
  AdminUserDetailDto,
  AdminUserItemDto,
  AdminUserListQuery,
  AdminUserListResponseDto,
  AdminUserOrderSummaryItem,
  AdminUserReputationHistoryItem,
  AdminReputationHistoryEntryDto,
  AdminReputationHistoryListResponseDto,
  AdminUserRoleCode,
  AdminUserStatus,
  CreateAdminUserInput,
  UpdateAdminUserInput,
  UpdateAdminRoleInput,
} from './admin-types.js';

function sanitizeIpForDb(ip: string | undefined | null): string | null {
  if (!ip) return null;
  const trimmed = ip.trim();
  if (!trimmed || trimmed === 'unknown') return null;
  if (trimmed === '::1') return '127.0.0.1';
  if (trimmed.startsWith('::ffff:')) return trimmed.slice(7);
  if (!trimmed.includes('.') && !trimmed.includes(':')) return null;
  return trimmed;
}

async function resolveActorBigIntId(client: pg.PoolClient | pg.Pool, actorId: string | undefined | null): Promise<string | null> {
  if (!actorId) return null;
  const res = await client.query<{ user_id: string }>(
    `SELECT user_id::text FROM public.users WHERE uuid::text = $1 OR user_id::text = $1 LIMIT 1`,
    [actorId],
  );
  return res.rows[0]?.user_id ?? null;
}

async function recordAdminMutation(
  client: pg.PoolClient,
  input: {
    actorId: string | null;
    action: string;
    eventType: string;
    entityType: string;
    entityId: string;
    oldValues: string | null;
    newValues: string;
    message: string;
    meta: RequestMeta;
  },
): Promise<void> {
  const eventId = randomUUID();
  await client.query(
    `
    INSERT INTO public.audit_logs (
      actor_user_id, action, entity_type, entity_id, old_values, new_values, ip_address, user_agent
    )
    VALUES ($1::bigint, $2, $3, $4, $5, $6, NULLIF($7, ''), $8)
    `,
    [
      input.actorId,
      input.action,
      input.entityType,
      input.entityId,
      input.oldValues,
      input.newValues,
      sanitizeIpForDb(input.meta.ip),
      input.meta.userAgent,
    ],
  );
  await client.query(
    `
    INSERT INTO public.event_logs (
      event_id, event_type, aggregate_type, aggregate_id, operator_user_id, message, payload, trace_id, occurred_at
    )
    VALUES ($1, $2, $3, $4, $5::bigint, $6, $7, $8, CURRENT_TIMESTAMP)
    `,
    [
      eventId,
      input.eventType,
      input.entityType,
      input.entityId,
      input.actorId,
      input.message,
      input.newValues,
      input.meta.traceId,
    ],
  );
  await client.query(
    `
    INSERT INTO public.integration_outbox (event_id, event_type, aggregate_type, aggregate_id, payload, correlation_id)
    VALUES ($1::uuid, $2, $3, $4, $5, $6)
    `,
    [eventId, input.eventType, input.entityType, input.entityId, input.newValues, input.meta.traceId],
  );
}

export const INITIAL_DEFAULT_REPUTATION = 85;
export const MIN_REPUTATION_TO_SELL = 50;
export { MIN_REPUTATION_TO_BID } from '../reputation/buyer-reputation-policy.js';
export const PAYMENT_TIMEOUT_PENALTY_SCORE = 10;

export function computeTrustLevel(score: number): AdminTrustLevel {
  if (score >= 70) return 'HIGH';
  if (score >= MIN_REPUTATION_TO_SELL) return 'NORMAL';
  if (score >= MIN_REPUTATION_FOR_DIRECT_SALES) return 'LOW';
  return 'RESTRICTED';
}

export function normalizePrimaryRole(roles: string[]): AdminUserRoleCode {
  if (roles.includes('ADMIN')) return 'ADMIN';
  if (roles.includes('SUPPORT')) return 'SUPPORT';
  if (roles.includes('SELLER')) return 'SELLER';
  return 'BUYER';
}

export function formatAddressSummary(addr: AdminUserAddressDto | null): string {
  if (!addr) return 'Chưa cập nhật địa chỉ';
  return [addr.addressLine, addr.ward, addr.district, addr.province]
    .map((p) => (p ?? '').trim())
    .filter(Boolean)
    .join(', ');
}

interface RawUserListRow {
  internal_id: string;
  user_id: string;
  username: string;
  full_name: string;
  email: string;
  phone: string | null;
  identity_number: string | null;
  gender: string | null;
  date_of_birth: string | null;
  status: string;
  reputation_score: string | null;
  trust_level: string | null;
  email_verification_required: boolean;
  email_verified_at: Date | string | null;
  last_login_at: Date | string | null;
  created_at: Date | string;
  failed_login_attempts: number;
  roles: string[] | null;
  recipient_name: string | null;
  addr_phone: string | null;
  address_line: string | null;
  ward: string | null;
  district: string | null;
  province: string | null;
}

export function mapUserRowToItemDto(row: RawUserListRow): AdminUserItemDto {
  const scoreRaw = Number(row.reputation_score ?? INITIAL_DEFAULT_REPUTATION);
  const reputationScore = Number.isFinite(scoreRaw)
    ? Math.round(Math.min(100, Math.max(0, scoreRaw)) * 100) / 100
    : INITIAL_DEFAULT_REPUTATION;
  const trustLevel = computeTrustLevel(reputationScore);
  const roles = Array.isArray(row.roles) && row.roles.length > 0 ? row.roles : ['BUYER'];
  const primaryRole = normalizePrimaryRole(roles);

  const defaultAddress: AdminUserAddressDto | null = row.address_line
    ? {
        recipientName: row.recipient_name ?? row.full_name,
        phone: row.addr_phone ?? row.phone ?? '',
        addressLine: row.address_line,
        ward: row.ward ?? '',
        district: row.district ?? '',
        province: row.province ?? '',
      }
    : null;

  let status: AdminUserStatus = 'ACTIVE';
  const upperStatus = (row.status || 'ACTIVE').toUpperCase();
  if (upperStatus === 'LOCKED' || upperStatus === 'SUSPENDED') status = 'LOCKED';
  else if (upperStatus === 'DELETED') status = 'DELETED';
  else if (row.email_verification_required && !row.email_verified_at) status = 'PENDING';
  else if (upperStatus === 'PENDING') status = 'PENDING';

  return {
    userId: row.user_id,
    username: row.username,
    fullName: row.full_name,
    email: row.email,
    phone: row.phone ?? '',
    identityNumber: row.identity_number ?? '',
    gender: row.gender ?? 'OTHER',
    dateOfBirth: row.date_of_birth ?? '',
    roles,
    primaryRole,
    status,
    reputationScore,
    trustLevel,
    canSell: reputationScore >= MIN_REPUTATION_FOR_DIRECT_SALES,
    canBid: reputationScore >= MIN_REPUTATION_TO_BID,
    addressSummary: formatAddressSummary(defaultAddress),
    defaultAddress,
    emailVerified: !row.email_verification_required || Boolean(row.email_verified_at),
    lastLoginAt: row.last_login_at ? utcTimestamp(row.last_login_at) : null,
    createdAt: utcTimestamp(row.created_at),
  };
}

export class PgAdminRepository implements AdminRepository {
  constructor(private readonly pool: pg.Pool) {}

  async listUsers(query: AdminUserListQuery): Promise<AdminUserListResponseDto> {
    const summaryRes = await this.pool.query<{
      total_users: number;
      buyer_count: number;
      seller_count: number;
      support_count: number;
      admin_count: number;
      restricted_count: number;
    }>(`
      SELECT
        COUNT(*)::int AS total_users,
        COUNT(*) FILTER (WHERE NOT EXISTS (
          SELECT 1 FROM public.user_roles ur
          JOIN public.roles r ON r.role_id = ur.role_id AND r.deleted_at IS NULL
          WHERE ur.user_id = u.user_id AND UPPER(r.role_code) IN ('ADMIN', 'SUPPORT', 'SELLER')
        ))::int AS buyer_count,
        COUNT(*) FILTER (WHERE EXISTS (
          SELECT 1 FROM public.user_roles ur
          JOIN public.roles r ON r.role_id = ur.role_id AND r.deleted_at IS NULL
          WHERE ur.user_id = u.user_id AND UPPER(r.role_code) = 'SELLER'
        ) AND NOT EXISTS (
          SELECT 1 FROM public.user_roles ur
          JOIN public.roles r ON r.role_id = ur.role_id AND r.deleted_at IS NULL
          WHERE ur.user_id = u.user_id AND UPPER(r.role_code) IN ('ADMIN', 'SUPPORT')
        ))::int AS seller_count,
        COUNT(*) FILTER (WHERE EXISTS (
          SELECT 1 FROM public.user_roles ur
          JOIN public.roles r ON r.role_id = ur.role_id AND r.deleted_at IS NULL
          WHERE ur.user_id = u.user_id AND UPPER(r.role_code) = 'SUPPORT'
        ) AND NOT EXISTS (
          SELECT 1 FROM public.user_roles ur
          JOIN public.roles r ON r.role_id = ur.role_id AND r.deleted_at IS NULL
          WHERE ur.user_id = u.user_id AND UPPER(r.role_code) = 'ADMIN'
        ))::int AS support_count,
        COUNT(*) FILTER (WHERE EXISTS (
          SELECT 1 FROM public.user_roles ur
          JOIN public.roles r ON r.role_id = ur.role_id AND r.deleted_at IS NULL
          WHERE ur.user_id = u.user_id AND UPPER(r.role_code) = 'ADMIN'
        ))::int AS admin_count,
        COUNT(*) FILTER (
          WHERE NOT EXISTS (
            SELECT 1 FROM public.user_roles ur
            JOIN public.roles r ON r.role_id = ur.role_id AND r.deleted_at IS NULL
            WHERE ur.user_id = u.user_id AND UPPER(r.role_code) = 'ADMIN'
          )
          AND (
            u.status IN ('LOCKED', 'SUSPENDED')
            OR COALESCE(u.reputation_score, rs.reputation_score, 85) < ${MIN_REPUTATION_TO_SELL}
          )
        )::int AS restricted_count
      FROM public.users u
      LEFT JOIN public.reputation_summaries rs ON rs.user_id = u.user_id
      WHERE u.deleted_at IS NULL
    `);

    const s = summaryRes.rows[0] ?? {
      total_users: 0,
      buyer_count: 0,
      seller_count: 0,
      support_count: 0,
      admin_count: 0,
      restricted_count: 0,
    };

    const conditions: string[] = ['u.deleted_at IS NULL'];
    const params: unknown[] = [];

    if (query.search && query.search.trim()) {
      params.push(`%${query.search.trim().replace(/[\\%_]/g, '\\$&')}%`);
      const idx = params.length;
      conditions.push(`(
        u.full_name ILIKE $${idx} ESCAPE '\\'
        OR u.email ILIKE $${idx} ESCAPE '\\'
        OR u.username ILIKE $${idx} ESCAPE '\\'
        OR COALESCE(u.phone, '') ILIKE $${idx} ESCAPE '\\'
        OR COALESCE(u.identity_number, '') ILIKE $${idx} ESCAPE '\\'
        OR u.uuid::text ILIKE $${idx} ESCAPE '\\'
      )`);
    }

    if (query.role && query.role !== 'ALL') {
      const upperRole = query.role.toUpperCase();
      if (upperRole === 'BUYER') {
        conditions.push(`NOT EXISTS (
          SELECT 1 FROM public.user_roles ur
          JOIN public.roles r ON r.role_id = ur.role_id AND r.deleted_at IS NULL
          WHERE ur.user_id = u.user_id AND UPPER(r.role_code) IN ('ADMIN', 'SUPPORT', 'SELLER')
        )`);
      } else {
        params.push(upperRole);
        const idx = params.length;
        conditions.push(`EXISTS (
          SELECT 1 FROM public.user_roles ur
          JOIN public.roles r ON r.role_id = ur.role_id AND r.deleted_at IS NULL
          WHERE ur.user_id = u.user_id AND UPPER(r.role_code) = $${idx}
        )`);
      }
    }

    if (query.status && query.status !== 'ALL') {
      const st = query.status.toUpperCase();
      if (st === 'PENDING') {
        conditions.push(
          `(u.status = 'PENDING' OR (u.email_verification_required = true AND u.email_verified_at IS NULL))`,
        );
      } else if (st === 'LOCKED') {
        conditions.push(`u.status IN ('LOCKED', 'SUSPENDED')`);
      } else if (st === 'RESTRICTED') {
        conditions.push(`(
          NOT EXISTS (
            SELECT 1 FROM public.user_roles ur
            JOIN public.roles r ON r.role_id = ur.role_id AND r.deleted_at IS NULL
            WHERE ur.user_id = u.user_id AND UPPER(r.role_code) = 'ADMIN'
          )
          AND (
            COALESCE(
              u.reputation_score,
              (SELECT rs2.reputation_score FROM public.reputation_summaries rs2 WHERE rs2.user_id = u.user_id LIMIT 1),
              85
            ) < ${MIN_REPUTATION_TO_SELL}
          )
        )`);
      } else {
        params.push(st);
        conditions.push(`u.status = $${params.length}`);
      }
    }

    const whereClause = conditions.join(' AND ');
    const countRes = await this.pool.query<{ total: number }>(
      `SELECT COUNT(*)::int AS total FROM public.users u WHERE ${whereClause}`,
      params,
    );
    const totalItems = countRes.rows[0]?.total ?? 0;
    const offset = (query.page - 1) * query.pageSize;

    const listParams = [...params, query.pageSize, offset];
    const rowsRes = await this.pool.query<RawUserListRow>(
      `
      SELECT
        u.user_id::text AS internal_id,
        u.uuid::text AS user_id,
        u.username,
        u.full_name,
        u.email,
        u.phone,
        u.identity_number,
        u.gender,
        u.date_of_birth::text AS date_of_birth,
        u.status,
        COALESCE(u.reputation_score, rs.reputation_score, 85.00)::text AS reputation_score,
        COALESCE(u.trust_level, rs.trust_level, 'HIGH') AS trust_level,
        u.email_verification_required,
        u.email_verified_at,
        u.last_login_at,
        u.created_at,
        u.failed_login_attempts,
        COALESCE((
          SELECT array_agg(r.role_code ORDER BY r.role_id)
          FROM public.user_roles ur
          JOIN public.roles r ON r.role_id = ur.role_id AND r.deleted_at IS NULL
          WHERE ur.user_id = u.user_id
        ), ARRAY['BUYER']::varchar[]) AS roles,
        addr.recipient_name,
        addr.phone AS addr_phone,
        addr.address_line,
        addr.ward,
        addr.district,
        addr.province
      FROM public.users u
      LEFT JOIN public.reputation_summaries rs ON rs.user_id = u.user_id
      LEFT JOIN LATERAL (
        SELECT ua.recipient_name, ua.phone, ua.address_line, ua.ward, ua.district, ua.province
        FROM public.user_addresses ua
        WHERE ua.user_id = u.user_id
        ORDER BY ua.is_default DESC, ua.address_id ASC
        LIMIT 1
      ) addr ON true
      WHERE ${whereClause}
      ORDER BY u.full_name ASC, u.user_id ASC
      LIMIT $${listParams.length - 1}::int OFFSET $${listParams.length}::int
      `,
      listParams,
    );

    return {
      summary: {
        totalUsers: s.total_users,
        buyerCount: s.buyer_count,
        sellerCount: s.seller_count,
        supportCount: s.support_count,
        adminCount: s.admin_count,
        restrictedCount: s.restricted_count,
      },
      items: rowsRes.rows.map(mapUserRowToItemDto),
      totalItems,
      page: query.page,
      pageSize: query.pageSize,
      totalPages: totalItems > 0 ? Math.ceil(totalItems / query.pageSize) : 1,
    };
  }

  async getUserDetail(userId: string): Promise<AdminUserDetailDto> {
    const res = await this.pool.query<RawUserListRow & { active_sessions: number }>(
      `
      SELECT
        u.user_id::text AS internal_id,
        u.uuid::text AS user_id,
        u.username,
        u.full_name,
        u.email,
        u.phone,
        u.identity_number,
        u.gender,
        u.date_of_birth::text AS date_of_birth,
        u.status,
        COALESCE(u.reputation_score, rs.reputation_score, 85.00)::text AS reputation_score,
        COALESCE(u.trust_level, rs.trust_level, 'HIGH') AS trust_level,
        u.email_verification_required,
        u.email_verified_at,
        u.last_login_at,
        u.created_at,
        u.failed_login_attempts,
        COALESCE((
          SELECT array_agg(r.role_code ORDER BY r.role_id)
          FROM public.user_roles ur
          JOIN public.roles r ON r.role_id = ur.role_id AND r.deleted_at IS NULL
          WHERE ur.user_id = u.user_id
        ), ARRAY['BUYER']::varchar[]) AS roles,
        addr.recipient_name,
        addr.phone AS addr_phone,
        addr.address_line,
        addr.ward,
        addr.district,
        addr.province,
        (
          SELECT COUNT(*)::int FROM public.user_sessions s
          WHERE s.user_id = u.user_id AND s.revoked_at IS NULL AND s.expires_at > clock_timestamp()
        ) AS active_sessions
      FROM public.users u
      LEFT JOIN public.reputation_summaries rs ON rs.user_id = u.user_id
      LEFT JOIN LATERAL (
        SELECT ua.recipient_name, ua.phone, ua.address_line, ua.ward, ua.district, ua.province
        FROM public.user_addresses ua
        WHERE ua.user_id = u.user_id
        ORDER BY ua.is_default DESC, ua.address_id ASC
        LIMIT 1
      ) addr ON true
      WHERE u.deleted_at IS NULL AND (u.uuid::text = $1 OR u.user_id::text = $1)
      LIMIT 1
      `,
      [userId],
    );

    const row = res.rows[0];
    if (!row) {
      throw new AppError(404, 'USER_NOT_FOUND', 'Không tìm thấy tài khoản người dùng.');
    }

    const base = mapUserRowToItemDto(row);
    const historyRes = await this.pool.query<{
      audit_log_id: string;
      action: string;
      old_values: string | null;
      new_values: string | null;
      created_at: Date | string;
      actor_name: string | null;
    }>(
      `
      SELECT
        al.audit_log_id::text,
        al.action,
        al.old_values,
        al.new_values,
        al.created_at,
        actor.full_name AS actor_name
      FROM public.audit_logs al
      LEFT JOIN public.users actor ON actor.user_id = al.actor_user_id
      WHERE al.entity_type = 'USER'
        AND (al.entity_id = $1 OR al.entity_id = $2)
        AND al.action IN ('REPUTATION.PENALTY.APPLY', 'USER.REPUTATION.ADJUST', 'USER.CREATE')
      ORDER BY al.created_at DESC, al.audit_log_id DESC
      LIMIT 20
      `,
      [row.internal_id, row.user_id],
    );

    const reputationHistory: AdminUserReputationHistoryItem[] = historyRes.rows.map((h) => {
      let oldObj: Record<string, unknown> = {};
      let newObj: Record<string, unknown> = {};
      try {
        if (h.old_values) oldObj = JSON.parse(h.old_values) as Record<string, unknown>;
      } catch {
        // ignore
      }
      try {
        if (h.new_values) newObj = JSON.parse(h.new_values) as Record<string, unknown>;
      } catch {
        // ignore
      }
      if (h.action === 'USER.CREATE') {
        return {
          eventId: `AUD-${h.audit_log_id}`,
          action: h.action,
          eventType: 'Khởi tạo tài khoản thành viên',
          pointsDelta: INITIAL_DEFAULT_REPUTATION,
          oldScore: 0,
          newScore: INITIAL_DEFAULT_REPUTATION,
          reason: 'Điểm uy tín mặc định khi đăng ký tài khoản mới.',
          penaltyCode: null,
          actorName: h.actor_name ?? 'Hệ thống',
          occurredAt: utcTimestamp(h.created_at),
        };
      }
      const oldScore = Number(oldObj.reputationScore ?? INITIAL_DEFAULT_REPUTATION);
      const newScore = Number(newObj.reputationScore ?? base.reputationScore);
      const delta = Number(newObj.pointsDelta ?? newScore - oldScore);
      const rawReason = String(newObj.reason ?? 'Cập nhật điểm uy tín thành viên.');
      const cleanedReason = rawReason
        .replace(/\s*\((?:SRS|USER\.|REPUTATION\.)[^)]*\)/gi, '')
        .trim();
      return {
        eventId: `AUD-${h.audit_log_id}`,
        action: h.action,
        eventType:
          h.action === 'REPUTATION.PENALTY.APPLY'
            ? 'Ghi nhận vi phạm quy định mua bán'
            : 'Cập nhật điểm uy tín thành viên',
        pointsDelta: delta,
        oldScore,
        newScore,
        reason: cleanedReason || 'Cập nhật điểm uy tín thành viên.',
        penaltyCode: newObj.penaltyCode ? String(newObj.penaltyCode) : null,
        actorName: h.actor_name ?? 'Quản trị viên',
        occurredAt: utcTimestamp(h.created_at),
      };
    });

    return {
      ...base,
      activeSessionCount: row.active_sessions,
      failedLoginAttempts: row.failed_login_attempts,
      reputationThresholds: {
        initialDefaultScore: INITIAL_DEFAULT_REPUTATION,
        minReputationToSell: MIN_REPUTATION_FOR_DIRECT_SALES,
        minReputationToBid: MIN_REPUTATION_TO_BID,
        paymentTimeoutPenaltyScore: PAYMENT_TIMEOUT_PENALTY_SCORE,
      },
      reputationHistory,
    };
  }

  async createUser(
    actorUserId: string,
    input: CreateAdminUserInput,
    passwordHash: string,
    meta: RequestMeta,
  ): Promise<AdminUserDetailDto> {
    const client = await this.pool.connect();
    let createdUuid = '';
    try {
      const actorId = await resolveActorBigIntId(client, actorUserId);
      await client.query('BEGIN');
      await client.query("SET LOCAL lock_timeout = '3s'");

      const nowRes = await client.query<{ today: string }>(
        `SELECT (clock_timestamp() AT TIME ZONE 'UTC')::date::text AS today`,
      );
      if (input.dateOfBirth > (nowRes.rows[0]?.today ?? '9999-12-31')) {
        throw new AppError(400, 'VALIDATION_ERROR', 'Ngày sinh không được ở tương lai.');
      }

      const dupCheck = await client.query<{ field: string }>(
        `
        SELECT
          CASE
            WHEN lower(btrim(username)) = lower(btrim($1)) THEN 'username'
            WHEN lower(btrim(email)) = lower(btrim($2)) THEN 'email'
            WHEN btrim(COALESCE(phone, '')) = btrim($3) THEN 'phone'
            WHEN btrim(COALESCE(identity_number, '')) = btrim($4) THEN 'identityNumber'
          END AS field
        FROM public.users
        WHERE deleted_at IS NULL
          AND (
            lower(btrim(username)) = lower(btrim($1))
            OR lower(btrim(email)) = lower(btrim($2))
            OR (NULLIF(btrim($3), '') IS NOT NULL AND btrim(COALESCE(phone, '')) = btrim($3))
            OR (NULLIF(btrim($4), '') IS NOT NULL AND btrim(COALESCE(identity_number, '')) = btrim($4))
          )
        LIMIT 1
        `,
        [input.username, input.email, input.phone, input.identityNumber],
      );
      if (dupCheck.rows[0]?.field) {
        const fieldLabels: Record<string, string> = {
          username: 'Tên đăng nhập',
          email: 'Địa chỉ Email',
          phone: 'Số điện thoại',
          identityNumber: 'Số CCCD/CMND',
        };
        throw new AppError(
          409,
          'ACCOUNT_EXISTS',
          `${fieldLabels[dupCheck.rows[0].field] ?? 'Thông tin định danh'} đã tồn tại trên hệ thống.`,
        );
      }

      const roleRes = await client.query<{ role_id: string }>(
        `SELECT role_id::text FROM public.roles WHERE UPPER(role_code) = UPPER($1) AND deleted_at IS NULL LIMIT 1`,
        [input.roleCode],
      );
      if (!roleRes.rows[0]) {
        throw new AppError(400, 'INVALID_ROLE', `Vai trò ${input.roleCode} không tồn tại.`);
      }

      const initialScore = INITIAL_DEFAULT_REPUTATION.toFixed(2);
      const initialTrust = computeTrustLevel(INITIAL_DEFAULT_REPUTATION);

      const inserted = await client.query<{ user_id: string; uuid: string }>(
        `
        INSERT INTO public.users (
          username, full_name, email, phone, identity_number, gender, date_of_birth,
          password_hash, status, reputation_score, trust_level,
          email_verification_required, email_verified_at
        )
        VALUES ($1, $2, $3, $4, $5, $6, NULLIF($7, '')::date, $8, 'ACTIVE', $9::numeric, $10, false, clock_timestamp())
        RETURNING user_id::text, uuid::text
        `,
        [
          input.username,
          input.fullName,
          input.email,
          input.phone,
          input.identityNumber,
          input.gender,
          input.dateOfBirth,
          passwordHash,
          initialScore,
          initialTrust,
        ],
      );

      const newUserId = inserted.rows[0]!.user_id;
      createdUuid = inserted.rows[0]!.uuid;

      await client.query(
        `INSERT INTO public.user_roles (user_id, role_id) VALUES ($1::bigint, $2::bigint)`,
        [newUserId, roleRes.rows[0].role_id],
      );

      await client.query(
        `
        INSERT INTO public.user_addresses (
          user_id, recipient_name, phone, address_line, ward, district, province, country, is_default
        )
        VALUES ($1::bigint, $2, $3, $4, $5, $6, $7, 'Việt Nam', true)
        `,
        [
          newUserId,
          input.fullName,
          input.phone,
          input.address.addressLine,
          input.address.ward ?? '',
          input.address.district ?? '',
          input.address.province ?? '',
        ],
      );

      await client.query(
        `
        INSERT INTO public.reputation_summaries (user_id, reputation_score, trust_level, updated_at)
        VALUES ($1::bigint, $2::numeric, $3, clock_timestamp())
        ON CONFLICT (user_id) DO UPDATE
        SET reputation_score = EXCLUDED.reputation_score,
            trust_level = EXCLUDED.trust_level,
            updated_at = clock_timestamp()
        `,
        [newUserId, initialScore, initialTrust],
      );

      const auditPayload = JSON.stringify({
        userId: createdUuid,
        username: input.username,
        fullName: input.fullName,
        email: input.email,
        roleCode: input.roleCode,
        reputationScore: INITIAL_DEFAULT_REPUTATION,
        trustLevel: initialTrust,
      });

      await client.query(
        `
        INSERT INTO public.audit_logs (actor_user_id, action, entity_type, entity_id, new_values, ip_address, user_agent)
        VALUES ($1::bigint, 'USER.CREATE', 'USER', $2, $3, NULLIF($4, ''), $5)
        `,
        [actorId, newUserId, auditPayload, sanitizeIpForDb(meta.ip), meta.userAgent],
      );

      const eventId = randomUUID();
      await client.query(
        `
        INSERT INTO public.event_logs (
          event_id, event_type, aggregate_type, aggregate_id, operator_user_id, message, payload, trace_id, occurred_at
        )
        VALUES ($1, 'UserRegistered', 'USER', $2, $3::bigint, $4, $5, $6, CURRENT_TIMESTAMP)
        `,
        [
          eventId,
          createdUuid,
          actorId,
          `Tạo tài khoản mới ${input.username} (${input.roleCode}) với điểm uy tín khởi tạo ${INITIAL_DEFAULT_REPUTATION}/100.`,
          auditPayload,
          meta.traceId,
        ],
      );

      await client.query(
        `
        INSERT INTO public.integration_outbox (event_id, event_type, aggregate_type, aggregate_id, payload, correlation_id)
        VALUES ($1::uuid, 'UserRegistered', 'USER', $2, $3, $4)
        `,
        [eventId, createdUuid, auditPayload, meta.traceId],
      );

      await client.query('COMMIT');
    } catch (error) {
      await client.query('ROLLBACK').catch(() => undefined);
      const code = (error as { code?: string }).code;
      if (code === '23505') {
        throw new AppError(
          409,
          'ACCOUNT_EXISTS',
          'Tên đăng nhập, email, số điện thoại hoặc số CCCD đã được sử dụng.',
        );
      }
      throw error;
    } finally {
      client.release();
    }

    return this.getUserDetail(createdUuid);
  }

  async updateUser(
    actorUserId: string,
    targetUserId: string,
    input: UpdateAdminUserInput,
    meta: RequestMeta,
  ): Promise<AdminUserDetailDto> {
    const client = await this.pool.connect();
    let resolvedUuid = targetUserId;
    try {
      const actorId = await resolveActorBigIntId(client, actorUserId);
      await client.query('BEGIN');
      await client.query("SET LOCAL lock_timeout = '3s'");

      const existingRes = await client.query<{
        user_id: string;
        uuid: string;
        full_name: string;
        email: string;
        phone: string | null;
        status: string;
        is_admin: boolean;
      }>(
        `
        SELECT
          u.user_id::text,
          u.uuid::text,
          u.full_name,
          u.email,
          u.phone,
          u.status,
          EXISTS (
            SELECT 1 FROM public.user_roles ur
            JOIN public.roles r ON r.role_id = ur.role_id AND r.deleted_at IS NULL
            WHERE ur.user_id = u.user_id AND UPPER(r.role_code) = 'ADMIN'
          ) AS is_admin
        FROM public.users u
        WHERE u.deleted_at IS NULL AND (u.uuid::text = $1 OR u.user_id::text = $1)
        FOR UPDATE OF u
        `,
        [targetUserId],
      );
      const existing = existingRes.rows[0];
      if (!existing) {
        throw new AppError(404, 'USER_NOT_FOUND', 'Không tìm thấy tài khoản người dùng.');
      }
      resolvedUuid = existing.uuid;

      if (existing.is_admin) {
        if (input.status !== 'ACTIVE') {
          throw new AppError(
            400,
            'ADMIN_LOCK_FORBIDDEN',
            'Tài khoản Quản trị viên luôn ở trạng thái Hoạt động, không thể tự khóa hoặc tạm ngưng.',
          );
        }
      }

      const isActive = input.status === 'ACTIVE';
      await client.query(
        `
        UPDATE public.users
        SET full_name = $2,
            email = $3,
            phone = $4,
            identity_number = $5,
            gender = $6,
            date_of_birth = NULLIF($7, '')::date,
            status = $8,
            email_verification_required = CASE WHEN $9::boolean THEN false ELSE email_verification_required END,
            email_verified_at = CASE WHEN $9::boolean AND email_verified_at IS NULL THEN clock_timestamp() ELSE email_verified_at END,
            updated_at = CURRENT_TIMESTAMP
        WHERE user_id = $1::bigint
        `,
        [
          existing.user_id,
          input.fullName,
          input.email,
          input.phone,
          input.identityNumber,
          input.gender,
          input.dateOfBirth,
          input.status,
          isActive,
        ],
      );

      const addrUpdate = await client.query(
        `
        UPDATE public.user_addresses
        SET recipient_name = $2, phone = $3, address_line = $4, ward = $5, district = $6, province = $7
        WHERE address_id = (
          SELECT address_id FROM public.user_addresses
          WHERE user_id = $1::bigint
          ORDER BY is_default DESC, address_id ASC
          LIMIT 1
        )
        `,
        [
          existing.user_id,
          input.fullName || 'Người nhận',
          input.phone || '0900000000',
          input.address?.addressLine || 'Chưa cập nhật',
          input.address?.ward ?? '',
          input.address?.district ?? '',
          input.address?.province ?? '',
        ],
      );
      if (!addrUpdate.rowCount) {
        await client.query(
          `
          INSERT INTO public.user_addresses (
            user_id, recipient_name, phone, address_line, ward, district, province, country, is_default
          )
          VALUES ($1::bigint, $2, $3, $4, $5, $6, $7, 'Việt Nam', true)
          `,
          [
            existing.user_id,
            input.fullName,
            input.phone,
            input.address.addressLine,
            input.address.ward ?? '',
            input.address.district ?? '',
            input.address.province ?? '',
          ],
        );
      }

      if (input.status === 'LOCKED') {
        await client.query(
          `UPDATE public.user_sessions SET revoked_at = clock_timestamp() WHERE user_id = $1::bigint AND revoked_at IS NULL`,
          [existing.user_id],
        );
        await client.query(
          `UPDATE public.refresh_tokens SET revoked_at = clock_timestamp() WHERE user_id = $1::bigint AND revoked_at IS NULL`,
          [existing.user_id],
        );
      }

      const oldValues = JSON.stringify({
        fullName: existing.full_name,
        email: existing.email,
        phone: existing.phone,
        status: existing.status,
      });
      const newValues = JSON.stringify({
        fullName: input.fullName,
        email: input.email,
        phone: input.phone,
        status: input.status,
      });

      await client.query(
        `
        INSERT INTO public.audit_logs (
          actor_user_id, action, entity_type, entity_id, old_values, new_values, ip_address, user_agent
        )
        VALUES ($1::bigint, 'USER.UPDATE', 'USER', $2, $3, $4, NULLIF($5, ''), $6)
        `,
        [actorId, existing.user_id, oldValues, newValues, sanitizeIpForDb(meta.ip), meta.userAgent],
      );

      const eventId = randomUUID();
      await client.query(
        `
        INSERT INTO public.event_logs (
          event_id, event_type, aggregate_type, aggregate_id, operator_user_id, message, payload, trace_id, occurred_at
        )
        VALUES ($1, 'UserUpdated', 'USER', $2, $3::bigint, $4, $5, $6, CURRENT_TIMESTAMP)
        `,
        [
          eventId,
          existing.uuid,
          actorId,
          `Cập nhật thông tin tài khoản ${input.fullName} (${input.status}).`,
          newValues,
          meta.traceId,
        ],
      );

      await client.query('COMMIT');
    } catch (error) {
      await client.query('ROLLBACK').catch(() => undefined);
      const code = (error as { code?: string }).code;
      if (code === '23505') {
        throw new AppError(409, 'ACCOUNT_EXISTS', 'Email, số điện thoại hoặc CCCD đã bị trùng.');
      }
      throw error;
    } finally {
      client.release();
    }

    return this.getUserDetail(resolvedUuid);
  }

  async deleteUser(actorUserId: string, targetUserId: string, meta: RequestMeta): Promise<void> {
    const client = await this.pool.connect();
    let hasReleased = false;
    try {
      const actorId = await resolveActorBigIntId(client, actorUserId);
      await client.query('BEGIN');
      await client.query("SET LOCAL lock_timeout = '3s'");

      const existingRes = await client.query<{
        user_id: string;
        uuid: string;
        username: string;
        full_name: string;
        is_admin: boolean;
      }>(
        `
        SELECT
          u.user_id::text,
          u.uuid::text,
          u.username,
          u.full_name,
          EXISTS (
            SELECT 1 FROM public.user_roles ur
            JOIN public.roles r ON r.role_id = ur.role_id AND r.deleted_at IS NULL
            WHERE ur.user_id = u.user_id AND UPPER(r.role_code) = 'ADMIN'
          ) AS is_admin
        FROM public.users u
        WHERE u.deleted_at IS NULL AND (u.uuid::text = $1 OR u.user_id::text = $1)
        FOR UPDATE OF u
        `,
        [targetUserId],
      );
      const existing = existingRes.rows[0];
      if (!existing) {
        throw new AppError(404, 'USER_NOT_FOUND', 'Không tìm thấy tài khoản người dùng.');
      }
      if (existing.user_id === actorId || existing.uuid === actorUserId) {
        throw new AppError(400, 'SELF_DELETE_FORBIDDEN', 'Bạn không thể tự xóa tài khoản Admin đang đăng nhập.');
      }
      if (existing.is_admin) {
        throw new AppError(400, 'ADMIN_DELETE_FORBIDDEN', 'Không thể xóa tài khoản Quản trị viên hệ thống.');
      }

      await client.query(
        `
        UPDATE public.users
        SET status = 'DELETED', deleted_at = CURRENT_TIMESTAMP, updated_at = CURRENT_TIMESTAMP
        WHERE user_id = $1::bigint
        `,
        [existing.user_id],
      );
      await client.query(
        `UPDATE public.user_sessions SET revoked_at = clock_timestamp() WHERE user_id = $1::bigint AND revoked_at IS NULL`,
        [existing.user_id],
      );
      await client.query(
        `UPDATE public.refresh_tokens SET revoked_at = clock_timestamp() WHERE user_id = $1::bigint AND revoked_at IS NULL`,
        [existing.user_id],
      );

      const payload = JSON.stringify({
        userId: existing.uuid,
        username: existing.username,
        fullName: existing.full_name,
        deletedStatus: 'DELETED',
      });

      await client.query(
        `
        INSERT INTO public.audit_logs (actor_user_id, action, entity_type, entity_id, old_values, new_values, ip_address, user_agent)
        VALUES ($1::bigint, 'USER.DELETE', 'USER', $2, $3, $4, NULLIF($5, ''), $6)
        `,
        [
          actorId,
          existing.user_id,
          JSON.stringify({ status: 'ACTIVE' }),
          payload,
          sanitizeIpForDb(meta.ip),
          meta.userAgent,
        ],
      );

      const eventId = randomUUID();
      await client.query(
        `
        INSERT INTO public.event_logs (
          event_id, event_type, aggregate_type, aggregate_id, operator_user_id, message, payload, trace_id, occurred_at
        )
        VALUES ($1, 'UserDeleted', 'USER', $2, $3::bigint, $4, $5, $6, CURRENT_TIMESTAMP)
        `,
        [
          eventId,
          existing.uuid,
          actorId,
          `Xóa mềm (Soft Delete) tài khoản ${existing.username} và thu hồi toàn bộ phiên đăng nhập.`,
          payload,
          meta.traceId,
        ],
      );

      await client.query('COMMIT');
    } catch (error) {
      await client.query('ROLLBACK').catch(() => undefined);
      throw error;
    } finally {
      client.release();
    }
  }

  async changeUserPassword(
    actorUserId: string,
    targetUserId: string,
    newPasswordHash: string,
    newPlainPassword: string,
    meta: RequestMeta,
  ): Promise<void> {
    const client = await this.pool.connect();
    let hasReleased = false;
    try {
      const actorId = await resolveActorBigIntId(client, actorUserId);
      await client.query('BEGIN');
      await client.query("SET LOCAL lock_timeout = '3s'");

      const existingRes = await client.query<{
        user_id: string;
        uuid: string;
        username: string;
        password_hash: string;
      }>(
        `
        SELECT user_id::text, uuid::text, username, password_hash
        FROM public.users
        WHERE deleted_at IS NULL AND (uuid::text = $1 OR user_id::text = $1)
        FOR UPDATE
        `,
        [targetUserId],
      );
      const existing = existingRes.rows[0];
      if (!existing) {
        throw new AppError(404, 'USER_NOT_FOUND', 'Không tìm thấy tài khoản người dùng.');
      }

      const sameAsOld = await compare(newPlainPassword, existing.password_hash);
      if (sameAsOld) {
        throw new AppError(
          400,
          'PASSWORD_UNCHANGED',
          'Mật khẩu mới phải khác với mật khẩu hiện tại của tài khoản (SRS 3.1.1).',
        );
      }

      await client.query(
        `UPDATE public.users SET password_hash = $2, updated_at = CURRENT_TIMESTAMP WHERE user_id = $1::bigint`,
        [existing.user_id, newPasswordHash],
      );
      await client.query(
        `UPDATE public.user_sessions SET revoked_at = clock_timestamp() WHERE user_id = $1::bigint AND revoked_at IS NULL`,
        [existing.user_id],
      );
      await client.query(
        `UPDATE public.refresh_tokens SET revoked_at = clock_timestamp() WHERE user_id = $1::bigint AND revoked_at IS NULL`,
        [existing.user_id],
      );

      const payload = JSON.stringify({
        userId: existing.uuid,
        username: existing.username,
        sessionsRevoked: true,
      });

      await client.query(
        `
        INSERT INTO public.audit_logs (actor_user_id, action, entity_type, entity_id, new_values, ip_address, user_agent)
        VALUES ($1::bigint, 'USER.CHANGE_PASSWORD', 'USER', $2, $3, NULLIF($4, ''), $5)
        `,
        [actorId, existing.user_id, payload, sanitizeIpForDb(meta.ip), meta.userAgent],
      );

      const eventId = randomUUID();
      await client.query(
        `
        INSERT INTO public.event_logs (
          event_id, event_type, aggregate_type, aggregate_id, operator_user_id, message, payload, trace_id, occurred_at
        )
        VALUES ($1, 'UserPasswordChanged', 'USER', $2, $3::bigint, $4, $5, $6, CURRENT_TIMESTAMP)
        `,
        [
          eventId,
          existing.uuid,
          actorId,
          `Đổi mật khẩu bảo mật cho tài khoản ${existing.username}.`,
          payload,
          meta.traceId,
        ],
      );

      await client.query('COMMIT');
    } catch (error) {
      await client.query('ROLLBACK').catch(() => undefined);
      throw error;
    } finally {
      client.release();
    }
  }

  async adjustUserReputation(
    actorUserId: string,
    targetUserId: string,
    input: AdjustAdminUserReputationInput,
    meta: RequestMeta,
  ): Promise<AdminUserDetailDto> {
    const client = await this.pool.connect();
    let resolvedUuid = targetUserId;
    try {
      const actorId = await resolveActorBigIntId(client, actorUserId);
      await client.query('BEGIN');
      await client.query("SET LOCAL lock_timeout = '3s'");

      const existingRes = await client.query<{
        user_id: string;
        uuid: string;
        username: string;
        full_name: string;
        reputation_score: string | null;
        trust_level: string | null;
        is_admin: boolean;
      }>(
        `
        SELECT
          u.user_id::text,
          u.uuid::text,
          u.username,
          u.full_name,
          COALESCE(u.reputation_score, rs.reputation_score, 85.00)::text AS reputation_score,
          COALESCE(u.trust_level, rs.trust_level, 'HIGH') AS trust_level,
          EXISTS (
            SELECT 1 FROM public.user_roles ur
            JOIN public.roles r ON r.role_id = ur.role_id AND r.deleted_at IS NULL
            WHERE ur.user_id = u.user_id AND UPPER(r.role_code) = 'ADMIN'
          ) AS is_admin
        FROM public.users u
        LEFT JOIN public.reputation_summaries rs ON rs.user_id = u.user_id
        WHERE u.deleted_at IS NULL AND (u.uuid::text = $1 OR u.user_id::text = $1)
        FOR UPDATE OF u
        `,
        [targetUserId],
      );

      const existing = existingRes.rows[0];
      if (!existing) {
        throw new AppError(404, 'USER_NOT_FOUND', 'Không tìm thấy tài khoản người dùng.');
      }
      if (existing.is_admin) {
        throw new AppError(
          400,
          'ADMIN_REPUTATION_FORBIDDEN',
          'Tài khoản Quản trị viên không áp dụng cơ chế cộng/trừ điểm uy tín mua bán.',
        );
      }
      resolvedUuid = existing.uuid;

      const oldScore = Number(existing.reputation_score ?? INITIAL_DEFAULT_REPUTATION);
      const signedDelta =
        input.mode === 'PENALTY' ? -Math.abs(input.pointsDelta) : input.pointsDelta;
      const newScore = Math.round(Math.min(100, Math.max(0, oldScore + signedDelta)) * 100) / 100;
      const newTrust = computeTrustLevel(newScore);

      await client.query(
        `
        UPDATE public.users
        SET reputation_score = $2::numeric,
            trust_level = $3,
            updated_at = CURRENT_TIMESTAMP
        WHERE user_id = $1::bigint
        `,
        [existing.user_id, newScore.toFixed(2), newTrust],
      );

      await client.query(
        `
        INSERT INTO public.reputation_summaries (user_id, reputation_score, trust_level, updated_at)
        VALUES ($1::bigint, $2::numeric, $3, CURRENT_TIMESTAMP)
        ON CONFLICT (user_id) DO UPDATE
        SET reputation_score = EXCLUDED.reputation_score,
            trust_level = EXCLUDED.trust_level,
            updated_at = CURRENT_TIMESTAMP
        `,
        [existing.user_id, newScore.toFixed(2), newTrust],
      );

      const actionCode =
        input.mode === 'PENALTY' ? 'REPUTATION.PENALTY.APPLY' : 'USER.REPUTATION.ADJUST';
      const eventType =
        input.mode === 'PENALTY' ? 'ReputationPenaltyApplied' : 'ReputationAdjusted';

      const oldValues = JSON.stringify({
        reputationScore: oldScore,
        trustLevel: existing.trust_level ?? computeTrustLevel(oldScore),
      });
      const newValues = JSON.stringify({
        reputationScore: newScore,
        trustLevel: newTrust,
        pointsDelta: signedDelta,
        penaltyCode: input.penaltyCode ?? null,
        reason: input.reason,
        canSell: newScore >= MIN_REPUTATION_FOR_DIRECT_SALES,
        canBid: newScore >= MIN_REPUTATION_TO_BID,
      });

      await client.query(
        `
        INSERT INTO public.audit_logs (
          actor_user_id, action, entity_type, entity_id, old_values, new_values, ip_address, user_agent
        )
        VALUES ($1::bigint, $2, 'USER', $3, $4, $5, NULLIF($6, ''), $7)
        `,
        [actorId, actionCode, existing.user_id, oldValues, newValues, sanitizeIpForDb(meta.ip), meta.userAgent],
      );

      const eventId = randomUUID();
      await client.query(
        `
        INSERT INTO public.event_logs (
          event_id, event_type, aggregate_type, aggregate_id, operator_user_id, message, payload, trace_id, occurred_at
        )
        VALUES ($1, $2, 'USER', $3, $4::bigint, $5, $6, $7, CURRENT_TIMESTAMP)
        `,
        [
          eventId,
          eventType,
          existing.uuid,
          actorId,
          `${input.mode === 'PENALTY' ? 'Trừ điểm uy tín' : 'Điều chỉnh điểm uy tín'} ${existing.full_name}: ${oldScore} -> ${newScore} (${signedDelta > 0 ? `+${signedDelta}` : signedDelta}). Lý do: ${input.reason}`,
          newValues,
          meta.traceId,
        ],
      );

      await client.query(
        `
        INSERT INTO public.integration_outbox (event_id, event_type, aggregate_type, aggregate_id, payload, correlation_id)
        VALUES ($1::uuid, $2, 'USER', $3, $4, $5)
        `,
        [eventId, eventType, existing.uuid, newValues, meta.traceId],
      );

      await client.query('COMMIT');
    } catch (error) {
      await client.query('ROLLBACK').catch(() => undefined);
      throw error;
    } finally {
      client.release();
    }

    return this.getUserDetail(resolvedUuid);
  }

  async listRoles(): Promise<AdminRoleSummaryDto[]> {
    const rolesRes = await this.pool.query<{
      role_id: string;
      role_code: string;
      role_name: string;
      description: string | null;
      user_count: number;
    }>(`
      SELECT
        r.role_id::text,
        r.role_code,
        r.role_name,
        r.description,
        (
          SELECT COUNT(*)::int
          FROM public.user_roles ur
          JOIN public.users u ON u.user_id = ur.user_id AND u.deleted_at IS NULL
          WHERE ur.role_id = r.role_id
        ) AS user_count
      FROM public.roles r
      WHERE r.deleted_at IS NULL
      ORDER BY lower(r.role_name) ASC, upper(r.role_code) ASC
    `);

    const permsRes = await this.pool.query<{
      role_id: string;
      permission_code: string;
      permission_name: string;
      module_name: string | null;
      description: string | null;
    }>(`
      SELECT
        rp.role_id::text,
        p.permission_code,
        p.permission_name,
        p.module_name,
        p.description
      FROM public.role_permissions rp
      JOIN public.permissions p ON p.permission_id = rp.permission_id
      ORDER BY p.permission_code ASC
    `);

    const permsByRole = new Map<string, AdminRoleSummaryDto['permissions']>();
    for (const p of permsRes.rows) {
      const list = permsByRole.get(p.role_id) ?? [];
      list.push({
        permissionCode: p.permission_code,
        permissionName: p.permission_name,
        moduleName: p.module_name ?? 'System',
        description: p.description ?? '',
      });
      permsByRole.set(p.role_id, list);
    }

    return rolesRes.rows.map((r) => ({
      roleCode: r.role_code,
      roleName: r.role_name,
      description: r.description ?? '',
      userCount: r.user_count,
      permissions: permsByRole.get(r.role_id) ?? [],
    }));
  }

  async listPermissions(): Promise<AdminPermissionDto[]> {
    const result = await this.pool.query<{
      permission_code: string;
      permission_name: string;
      module_name: string | null;
      description: string | null;
    }>(`
      SELECT permission_code, permission_name, module_name, description
      FROM public.permissions
      ORDER BY lower(COALESCE(module_name, 'System')), upper(permission_code)
    `);
    return result.rows.map((permission) => ({
      permissionCode: permission.permission_code,
      permissionName: permission.permission_name,
      moduleName: permission.module_name ?? 'System',
      description: permission.description ?? '',
    }));
  }

  async createRole(
    actorUserId: string,
    input: CreateAdminRoleInput,
    meta: RequestMeta,
  ): Promise<void> {
    const client = await this.pool.connect();
    try {
      await client.query('BEGIN');
      await client.query("SET LOCAL lock_timeout = '3s'");
      await client.query(
        `SELECT pg_advisory_xact_lock(hashtext('nexus-role-code:' || $1), 0)`,
        [input.roleCode],
      );
      const duplicate = await client.query(
        `SELECT 1 FROM public.roles WHERE upper(role_code) = upper($1) LIMIT 1`,
        [input.roleCode],
      );
      if (duplicate.rowCount) {
        throw new AppError(409, 'ROLE_CODE_EXISTS', 'Mã vai trò đã tồn tại.');
      }

      const permissionsResult = await client.query<{
        permission_id: string;
        permission_code: string;
      }>(
        `SELECT permission_id::text, permission_code
         FROM public.permissions
         WHERE upper(permission_code) = ANY($1::text[])`,
        [input.permissionCodes],
      );
      const foundCodes = new Set(
        permissionsResult.rows.map((permission) => permission.permission_code.toUpperCase()),
      );
      const missingCodes = input.permissionCodes.filter((code) => !foundCodes.has(code));
      if (missingCodes.length || permissionsResult.rowCount !== input.permissionCodes.length) {
        throw new AppError(
          400,
          'INVALID_PERMISSION',
          missingCodes.length
            ? `Permission không tồn tại: ${missingCodes.join(', ')}.`
            : 'Danh mục permission có mã trùng lặp; không thể gán an toàn.',
        );
      }

      const inserted = await client.query<{ role_id: string }>(
        `INSERT INTO public.roles (role_code, role_name, description)
         VALUES ($1, $2, $3)
         RETURNING role_id::text`,
        [input.roleCode, input.roleName, input.description],
      );
      const roleId = inserted.rows[0]!.role_id;
      if (permissionsResult.rows.length) {
        await client.query(
          `INSERT INTO public.role_permissions (role_id, permission_id)
           SELECT $1::bigint, unnest($2::bigint[])`,
          [roleId, permissionsResult.rows.map((permission) => permission.permission_id)],
        );
      }

      const newValues = JSON.stringify({
        roleCode: input.roleCode,
        roleName: input.roleName,
        description: input.description,
        permissionCodes: input.permissionCodes,
      });
      await recordAdminMutation(client, {
        actorId: await resolveActorBigIntId(client, actorUserId),
        action: 'ROLE.CREATE',
        eventType: 'RoleCreated',
        entityType: 'ROLE',
        entityId: roleId,
        oldValues: null,
        newValues,
        message: `Vai trò ${input.roleCode} đã được tạo.`,
        meta,
      });
      await client.query('COMMIT');
    } catch (error) {
      await client.query('ROLLBACK').catch(() => undefined);
      if ((error as { code?: string }).code === '23505') {
        throw new AppError(409, 'ROLE_CODE_EXISTS', 'Mã vai trò đã tồn tại.');
      }
      throw error;
    } finally {
      client.release();
    }
  }

  async updateRole(
    actorUserId: string,
    roleCode: string,
    input: UpdateAdminRoleInput,
    meta: RequestMeta,
  ): Promise<void> {
    const client = await this.pool.connect();
    try {
      await client.query('BEGIN');
      await client.query("SET LOCAL lock_timeout = '3s'");
      const roleResult = await client.query<{
        role_id: string;
        role_name: string;
        description: string | null;
      }>(
        `SELECT role_id::text, role_name, description
         FROM public.roles
         WHERE upper(role_code) = upper($1) AND deleted_at IS NULL
         FOR UPDATE`,
        [roleCode],
      );
      const role = roleResult.rows[0];
      if (!role) throw new AppError(404, 'ROLE_NOT_FOUND', 'Không tìm thấy vai trò.');

      const permissionsResult = await client.query<{
        permission_id: string;
        permission_code: string;
      }>(
        `SELECT permission_id::text, permission_code
         FROM public.permissions
         WHERE upper(permission_code) = ANY($1::text[])`,
        [input.permissionCodes],
      );
      const foundCodes = new Set(
        permissionsResult.rows.map((permission) => permission.permission_code.toUpperCase()),
      );
      const missingCodes = input.permissionCodes.filter((code) => !foundCodes.has(code));
      if (missingCodes.length || permissionsResult.rowCount !== input.permissionCodes.length) {
        throw new AppError(
          400,
          'INVALID_PERMISSION',
          missingCodes.length
            ? `Permission không tồn tại: ${missingCodes.join(', ')}.`
            : 'Danh mục permission có mã trùng lặp; không thể gán an toàn.',
        );
      }
      const oldPermissions = await client.query<{ permission_code: string }>(
        `SELECT p.permission_code
         FROM public.role_permissions rp
         JOIN public.permissions p ON p.permission_id = rp.permission_id
         WHERE rp.role_id = $1::bigint
         ORDER BY p.permission_code`,
        [role.role_id],
      );

      await client.query(
        `UPDATE public.roles
         SET role_name = $2, description = $3, updated_at = CURRENT_TIMESTAMP
         WHERE role_id = $1::bigint`,
        [role.role_id, input.roleName, input.description],
      );
      await client.query(`DELETE FROM public.role_permissions WHERE role_id = $1::bigint`, [
        role.role_id,
      ]);
      if (permissionsResult.rows.length) {
        await client.query(
          `INSERT INTO public.role_permissions (role_id, permission_id)
           SELECT $1::bigint, unnest($2::bigint[])`,
          [role.role_id, permissionsResult.rows.map((permission) => permission.permission_id)],
        );
      }

      const oldValues = JSON.stringify({
        roleName: role.role_name,
        description: role.description ?? '',
        permissionCodes: oldPermissions.rows.map((permission) => permission.permission_code),
      });
      const newValues = JSON.stringify({
        roleName: input.roleName,
        description: input.description,
        permissionCodes: input.permissionCodes,
      });
      await recordAdminMutation(client, {
        actorId: await resolveActorBigIntId(client, actorUserId),
        action: 'ROLE.UPDATE',
        eventType: 'RoleUpdated',
        entityType: 'ROLE',
        entityId: role.role_id,
        oldValues,
        newValues,
        message: `Vai trò ${roleCode} đã được cập nhật.`,
        meta,
      });
      await client.query('COMMIT');
    } catch (error) {
      await client.query('ROLLBACK').catch(() => undefined);
      throw error;
    } finally {
      client.release();
    }
  }

  async deleteRole(actorUserId: string, roleCode: string, meta: RequestMeta): Promise<void> {
    const client = await this.pool.connect();
    try {
      await client.query('BEGIN');
      await client.query("SET LOCAL lock_timeout = '3s'");
      const roleResult = await client.query<{
        role_id: string;
        role_code: string;
        role_name: string;
        description: string | null;
      }>(
        `SELECT role_id::text, role_code, role_name, description
         FROM public.roles
         WHERE upper(role_code) = upper($1) AND deleted_at IS NULL
         FOR UPDATE`,
        [roleCode],
      );
      const role = roleResult.rows[0];
      if (!role) throw new AppError(404, 'ROLE_NOT_FOUND', 'Không tìm thấy vai trò.');
      if (role.role_code.toUpperCase() === 'ADMIN') {
        throw new AppError(400, 'SYSTEM_ROLE_DELETE_FORBIDDEN', 'Không thể xóa vai trò ADMIN.');
      }

      const usersResult = await client.query<{ user_count: number }>(
        `SELECT COUNT(*)::int AS user_count
         FROM public.user_roles ur
         JOIN public.users u ON u.user_id = ur.user_id AND u.deleted_at IS NULL
         WHERE ur.role_id = $1::bigint`,
        [role.role_id],
      );
      if (usersResult.rows[0]?.user_count) {
        throw new AppError(
          409,
          'ROLE_IN_USE',
          'Không thể xóa vai trò đang được gán cho người dùng. Hãy gỡ vai trò trước.',
        );
      }

      await client.query(
        `UPDATE public.roles SET deleted_at = CURRENT_TIMESTAMP, updated_at = CURRENT_TIMESTAMP
         WHERE role_id = $1::bigint`,
        [role.role_id],
      );
      const oldValues = JSON.stringify({
        roleCode: role.role_code,
        roleName: role.role_name,
        description: role.description ?? '',
      });
      await recordAdminMutation(client, {
        actorId: await resolveActorBigIntId(client, actorUserId),
        action: 'ROLE.DELETE',
        eventType: 'RoleDeleted',
        entityType: 'ROLE',
        entityId: role.role_id,
        oldValues,
        newValues: JSON.stringify({ deleted: true }),
        message: `Vai trò ${role.role_code} đã được xóa.`,
        meta,
      });
      await client.query('COMMIT');
    } catch (error) {
      await client.query('ROLLBACK').catch(() => undefined);
      throw error;
    } finally {
      client.release();
    }
  }

  async assignUserRoles(
    actorUserId: string,
    targetUserId: string,
    roleCodes: string[],
    meta: RequestMeta,
  ): Promise<AdminUserDetailDto> {
    const client = await this.pool.connect();
    let resolvedUuid = targetUserId;
    try {
      const actorId = await resolveActorBigIntId(client, actorUserId);
      await client.query('BEGIN');
      await client.query("SET LOCAL lock_timeout = '3s'");
      const adminRole = await client.query<{ role_id: string }>(
        `SELECT role_id::text
         FROM public.roles
         WHERE upper(role_code) = 'ADMIN' AND deleted_at IS NULL
         FOR UPDATE`,
      );
      if (!adminRole.rows[0]) {
        throw new AppError(409, 'ADMIN_ROLE_MISSING', 'Vai trò ADMIN không tồn tại hoặc đã bị xóa.');
      }

      const userResult = await client.query<{ user_id: string; uuid: string }>(
        `SELECT user_id::text, uuid::text
         FROM public.users
         WHERE deleted_at IS NULL AND (uuid::text = $1 OR user_id::text = $1)
         FOR UPDATE`,
        [targetUserId],
      );
      const target = userResult.rows[0];
      if (!target) throw new AppError(404, 'USER_NOT_FOUND', 'Không tìm thấy tài khoản người dùng.');
      resolvedUuid = target.uuid;

      const currentRoles = await client.query<{ role_id: string; role_code: string }>(
        `SELECT r.role_id::text, r.role_code
         FROM public.user_roles ur
         JOIN public.roles r ON r.role_id = ur.role_id AND r.deleted_at IS NULL
         WHERE ur.user_id = $1::bigint
         ORDER BY upper(r.role_code)`,
        [target.user_id],
      );
      const nextRoles = await client.query<{ role_id: string; role_code: string }>(
        `SELECT role_id::text, role_code
         FROM public.roles
         WHERE upper(role_code) = ANY($1::text[]) AND deleted_at IS NULL
         ORDER BY upper(role_code)
         FOR UPDATE`,
        [roleCodes],
      );
      if (nextRoles.rowCount !== roleCodes.length) {
        const foundCodes = new Set(nextRoles.rows.map((role) => role.role_code.toUpperCase()));
        const missing = roleCodes.filter((code) => !foundCodes.has(code));
        throw new AppError(
          400,
          'INVALID_ROLE',
          missing.length
            ? `Vai trò không tồn tại: ${missing.join(', ')}.`
            : 'Danh mục vai trò có mã trùng lặp; không thể gán an toàn.',
        );
      }

      const currentCodes = currentRoles.rows.map((role) => role.role_code.toUpperCase());
      const nextCodes = nextRoles.rows.map((role) => role.role_code.toUpperCase());
      const hasCurrentAdmin = currentCodes.includes('ADMIN');
      const hasNextAdmin = nextCodes.includes('ADMIN');
      if (target.user_id === actorId && hasNextAdmin && !hasCurrentAdmin) {
        throw new AppError(400, 'SELF_ADMIN_ASSIGNMENT_FORBIDDEN', 'Không thể tự cấp vai trò ADMIN.');
      }
      if (hasCurrentAdmin && !hasNextAdmin) {
        const activeAdmins = await client.query<{ admin_count: number }>(
          `SELECT COUNT(DISTINCT u.user_id)::int AS admin_count
           FROM public.user_roles ur
           JOIN public.users u ON u.user_id = ur.user_id
           WHERE ur.role_id = $1::bigint AND u.deleted_at IS NULL AND u.status = 'ACTIVE'`,
          [adminRole.rows[0].role_id],
        );
        if ((activeAdmins.rows[0]?.admin_count ?? 0) <= 1) {
          throw new AppError(
            409,
            'LAST_ADMIN_REQUIRED',
            'Không thể gỡ vai trò ADMIN của quản trị viên cuối cùng.',
          );
        }
      }

      const changed =
        currentCodes.length !== nextCodes.length ||
        currentCodes.some((code) => !nextCodes.includes(code));
      if (changed) {
        await client.query(`DELETE FROM public.user_roles WHERE user_id = $1::bigint`, [
          target.user_id,
        ]);
        if (nextRoles.rows.length) {
          await client.query(
            `INSERT INTO public.user_roles (user_id, role_id)
             SELECT $1::bigint, unnest($2::bigint[])`,
            [target.user_id, nextRoles.rows.map((role) => role.role_id)],
          );
        }
        await client.query(
          `UPDATE public.users SET updated_at = CURRENT_TIMESTAMP WHERE user_id = $1::bigint`,
          [target.user_id],
        );

        const oldValues = JSON.stringify({ roleCodes: currentCodes });
        const newValues = JSON.stringify({ roleCodes: nextCodes });
        await recordAdminMutation(client, {
          actorId,
          action: 'USER.ROLES.UPDATE',
          eventType: 'UserRoleAssigned',
          entityType: 'USER',
          entityId: target.uuid,
          oldValues,
          newValues,
          message: `Vai trò của tài khoản ${target.uuid} đã được cập nhật.`,
          meta,
        });
      }

      await client.query('COMMIT');
    } catch (error) {
      await client.query('ROLLBACK').catch(() => undefined);
      throw error;
    } finally {
      client.release();
    }
    return this.getUserDetail(resolvedUuid);
  }

  async listOrders(query: {
    search?: string;
    status?: string;
    page: number;
    pageSize: number;
  }): Promise<AdminOrderListResponseDto> {
    const summaryRes = await this.pool.query<{
      total_orders: number;
      pending_count: number;
      shipping_count: number;
      completed_count: number;
      cancelled_count: number;
      gmv_total: string;
    }>(`
      SELECT
        COUNT(*)::int AS total_orders,
        COUNT(*) FILTER (WHERE status IN ('PENDING_PAYMENT', 'PAID', 'PROCESSING'))::int AS pending_count,
        COUNT(*) FILTER (WHERE status IN ('SHIPPING', 'DELIVERED'))::int AS shipping_count,
        COUNT(*) FILTER (WHERE status = 'COMPLETED')::int AS completed_count,
        COUNT(*) FILTER (WHERE status IN ('CANCELLED', 'REFUNDED'))::int AS cancelled_count,
        COALESCE(SUM(total_amount) FILTER (WHERE status NOT IN ('CANCELLED')), 0)::text AS gmv_total
      FROM public.orders
    `);
    const s = summaryRes.rows[0]!;

    const conditions: string[] = ['1=1'];
    const params: unknown[] = [];

    if (query.search && query.search.trim()) {
      params.push(`%${query.search.trim().replace(/[\\%_]/g, '\\$&')}%`);
      const idx = params.length;
      conditions.push(`(
        o.order_code ILIKE $${idx} ESCAPE '\\'
        OR buyer.full_name ILIKE $${idx} ESCAPE '\\'
        OR seller.full_name ILIKE $${idx} ESCAPE '\\'
      )`);
    }
    if (query.status && query.status !== 'ALL') {
      params.push(query.status.toUpperCase());
      conditions.push(`o.status = $${params.length}`);
    }

    const whereClause = conditions.join(' AND ');
    const countRes = await this.pool.query<{ total: number }>(
      `
      SELECT COUNT(*)::int AS total
      FROM public.orders o
      JOIN public.users buyer ON buyer.user_id = o.buyer_id
      JOIN public.users seller ON seller.user_id = o.seller_id
      WHERE ${whereClause}
      `,
      params,
    );
    const totalItems = countRes.rows[0]?.total ?? 0;
    const offset = (query.page - 1) * query.pageSize;

    const listParams = [...params, query.pageSize, offset];
    const rowsRes = await this.pool.query<{
      order_id: string;
      order_code: string;
      buyer_name: string;
      buyer_email: string;
      seller_name: string;
      source_type: string;
      total_amount: string;
      shipping_fee: string;
      status: string;
      payment_method: string | null;
      payment_status: string | null;
      created_at: Date | string;
    }>(
      `
      SELECT
        o.uuid::text AS order_id,
        o.order_code,
        buyer.full_name AS buyer_name,
        buyer.email AS buyer_email,
        seller.full_name AS seller_name,
        o.source_type,
        o.total_amount::text,
        o.shipping_fee::text,
        o.status,
        pay.payment_method,
        pay.status AS payment_status,
        o.created_at
      FROM public.orders o
      JOIN public.users buyer ON buyer.user_id = o.buyer_id
      JOIN public.users seller ON seller.user_id = o.seller_id
      LEFT JOIN LATERAL (
        SELECT p.payment_method, p.status
        FROM public.payments p
        WHERE p.order_id = o.order_id
        ORDER BY p.payment_id DESC
        LIMIT 1
      ) pay ON true
      WHERE ${whereClause}
      ORDER BY o.created_at DESC, o.order_id DESC
      LIMIT $${listParams.length - 1}::int OFFSET $${listParams.length}::int
      `,
      listParams,
    );

    return {
      summary: {
        totalOrders: s.total_orders,
        pendingCount: s.pending_count,
        shippingCount: s.shipping_count,
        completedCount: s.completed_count,
        cancelledCount: s.cancelled_count,
        gmvTotal: wholeVnd(s.gmv_total).toString(),
      },
      items: rowsRes.rows.map((r) => ({
        orderId: r.order_id,
        orderCode: r.order_code,
        buyerName: r.buyer_name,
        buyerEmail: r.buyer_email,
        sellerName: r.seller_name,
        sourceType: r.source_type,
        totalAmount: wholeVnd(r.total_amount).toString(),
        shippingFee: wholeVnd(r.shipping_fee).toString(),
        status: r.status,
        paymentMethod: r.payment_method ?? 'STRIPE',
        paymentStatus: r.payment_status ?? 'PENDING',
        createdAt: utcTimestamp(r.created_at),
      })),
      totalItems,
      page: query.page,
      pageSize: query.pageSize,
    };
  }

  async listAuctions(query: {
    search?: string;
    status?: string;
    page: number;
    pageSize: number;
  }): Promise<AdminAuctionListResponseDto> {
    const summaryRes = await this.pool.query<{
      total_auctions: number;
      active_count: number;
      scheduled_count: number;
      settled_count: number;
      cancelled_count: number;
      total_bids: number;
    }>(`
      SELECT
        COUNT(*)::int AS total_auctions,
        COUNT(*) FILTER (WHERE status = 'ACTIVE')::int AS active_count,
        COUNT(*) FILTER (WHERE status = 'SCHEDULED')::int AS scheduled_count,
        COUNT(*) FILTER (WHERE status IN ('SETTLED', 'ENDED'))::int AS settled_count,
        COUNT(*) FILTER (WHERE status = 'CANCELLED')::int AS cancelled_count,
        (SELECT COUNT(*)::int FROM public.auction_bids WHERE status = 'VALID') AS total_bids
      FROM public.auctions
    `);
    const s = summaryRes.rows[0]!;

    const conditions: string[] = ['1=1'];
    const params: unknown[] = [];

    if (query.search && query.search.trim()) {
      params.push(`%${query.search.trim().replace(/[\\%_]/g, '\\$&')}%`);
      const idx = params.length;
      conditions.push(`(
        a.auction_code ILIKE $${idx} ESCAPE '\\'
        OR p.product_name ILIKE $${idx} ESCAPE '\\'
        OR seller.full_name ILIKE $${idx} ESCAPE '\\'
      )`);
    }
    if (query.status && query.status !== 'ALL') {
      params.push(query.status.toUpperCase());
      conditions.push(`a.status = $${params.length}`);
    }

    const whereClause = conditions.join(' AND ');
    const countRes = await this.pool.query<{ total: number }>(
      `
      SELECT COUNT(*)::int AS total
      FROM public.auctions a
      JOIN public.products p ON p.product_id = a.product_id
      JOIN public.users seller ON seller.user_id = a.seller_id
      WHERE ${whereClause}
      `,
      params,
    );
    const totalItems = countRes.rows[0]?.total ?? 0;
    const offset = (query.page - 1) * query.pageSize;

    const listParams = [...params, query.pageSize, offset];
    const rowsRes = await this.pool.query<{
      auction_id: string;
      auction_code: string;
      product_name: string;
      seller_name: string;
      starting_price: string;
      current_price: string;
      bid_increment: string;
      bid_count: number;
      status: string;
      start_at: Date | string;
      end_at: Date | string;
    }>(
      `
      SELECT
        a.uuid::text AS auction_id,
        a.auction_code,
        p.product_name,
        seller.full_name AS seller_name,
        a.starting_price::text,
        a.current_price::text,
        a.bid_increment::text,
        (SELECT COUNT(*)::int FROM public.auction_bids b WHERE b.auction_id = a.auction_id AND b.status = 'VALID') AS bid_count,
        a.status,
        a.start_at AT TIME ZONE 'UTC' AS start_at,
        a.end_at AT TIME ZONE 'UTC' AS end_at
      FROM public.auctions a
      JOIN public.products p ON p.product_id = a.product_id
      JOIN public.users seller ON seller.user_id = a.seller_id
      WHERE ${whereClause}
      ORDER BY a.created_at DESC, a.auction_id DESC
      LIMIT $${listParams.length - 1}::int OFFSET $${listParams.length}::int
      `,
      listParams,
    );

    return {
      summary: {
        totalAuctions: s.total_auctions,
        activeCount: s.active_count,
        scheduledCount: s.scheduled_count,
        settledCount: s.settled_count,
        cancelledCount: s.cancelled_count,
        totalBids: s.total_bids,
      },
      items: rowsRes.rows.map((r) => ({
        auctionId: r.auction_id,
        auctionCode: r.auction_code,
        productName: r.product_name,
        sellerName: r.seller_name,
        startingPrice: wholeVnd(r.starting_price).toString(),
        currentPrice: wholeVnd(r.current_price).toString(),
        bidIncrement: wholeVnd(r.bid_increment).toString(),
        bidCount: r.bid_count,
        status: r.status,
        startAt: utcTimestamp(r.start_at),
        endAt: utcTimestamp(r.end_at),
      })),
      totalItems,
      page: query.page,
      pageSize: query.pageSize,
    };
  }

  async getAuctionDetail(auctionId: string): Promise<AdminAuctionDetailDto> {
    const detailResult = await this.pool.query<{
      internal_auction_id: string;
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
      start_at: Date | string;
      end_at: Date | string;
      original_end_at: Date | string;
      visibility: string;
      status: string;
      cancellation_reason: string | null;
      settled_at: Date | string | null;
      extension_count: number;
      max_extension_count: number;
      bid_count: number;
      seller_name: string;
      winner_name: string | null;
      settlement_status: string | null;
      settlement_final_price: string | null;
      settlement_payment_deadline_at: Date | string | null;
      settlement_order_id: string | null;
      settlement_order_code: string | null;
      settlement_order_status: string | null;
      settlement_payment_status: string | null;
      created_at: Date | string;
      updated_at: Date | string;
    }>(
      `SELECT a.auction_id::text AS internal_auction_id, a.uuid::text AS auction_id,
         a.auction_code, p.uuid::text AS product_id, p.product_name,
         ps.uuid::text AS sku_id, ps.sku_code,
         (SELECT pi.image_url FROM public.product_images pi
          WHERE pi.product_id = p.product_id
          ORDER BY pi.is_primary DESC, pi.sort_order, pi.image_id LIMIT 1) AS image_url,
         a.starting_price::text, a.current_price::text, a.bid_increment::text,
         a.reserve_price::text, a.final_price::text, a.start_at, a.end_at,
         a.original_end_at, a.visibility, a.status, a.cancellation_reason,
         a.settled_at, a.extension_count, a.max_extension_count,
         (SELECT COUNT(*)::int FROM public.auction_bids b
          WHERE b.auction_id = a.auction_id AND b.status = 'VALID') AS bid_count,
         seller.full_name AS seller_name,
         winner.full_name AS winner_name,
         settlement.status AS settlement_status,
         settlement.final_price::text AS settlement_final_price,
         settlement.payment_deadline_at AS settlement_payment_deadline_at,
         settlement.order_id::text AS settlement_order_id,
         settlement.order_code AS settlement_order_code,
         settlement.order_status AS settlement_order_status,
         settlement.payment_status AS settlement_payment_status,
         a.created_at, a.updated_at
       FROM public.auctions a
       JOIN public.products p ON p.product_id = a.product_id
       JOIN public.product_skus ps ON ps.sku_id = a.sku_id
       JOIN public.users seller ON seller.user_id = a.seller_id
       LEFT JOIN public.users winner ON winner.user_id = a.winner_user_id
       LEFT JOIN LATERAL (
         SELECT s.status, s.final_price, s.payment_deadline_at, s.order_id,
                o.order_code, o.status AS order_status, payment.status AS payment_status
         FROM public.auction_settlements s
         LEFT JOIN public.orders o ON o.order_id = s.order_id
         LEFT JOIN LATERAL (
           SELECT p.status
           FROM public.payments p
           WHERE p.order_id = s.order_id
           ORDER BY p.payment_id DESC
           LIMIT 1
         ) payment ON true
         WHERE s.auction_id = a.auction_id
         ORDER BY s.settlement_id DESC
         LIMIT 1
       ) settlement ON true
       WHERE a.uuid::text = $1 OR a.auction_id::text = $1
       LIMIT 1`,
      [auctionId],
    );
    const row = detailResult.rows[0];
    if (!row) {
      throw new AppError(404, 'AUCTION_NOT_FOUND', 'Không tìm thấy phiên đấu giá.');
    }

    const [bids, history] = await Promise.all([
      this.pool.query<{
        bid_id: string;
        bid_amount: string;
        status: string;
        placed_at: Date | string;
        bidder_name: string;
      }>(
        `SELECT b.uuid::text AS bid_id, b.bid_amount::text, b.status, b.placed_at,
                COALESCE(NULLIF(BTRIM(u.full_name), ''), u.username) AS bidder_name
         FROM public.auction_bids b
         JOIN public.users u ON u.user_id = b.bidder_id
         WHERE b.auction_id = $1::bigint
         ORDER BY b.placed_at DESC, b.bid_id DESC LIMIT 20`,
        [row.internal_auction_id],
      ),
      this.pool.query<{
        old_status: string | null;
        new_status: string;
        reason: string | null;
        created_at: Date | string;
      }>(
        `SELECT old_status, new_status, reason, created_at
         FROM public.auction_status_history
         WHERE auction_id = $1::bigint
         ORDER BY created_at ASC, auction_status_history_id ASC`,
        [row.internal_auction_id],
      ),
    ]);

    const iso = (value: Date | string) => utcTimestamp(value);
    const nullableMoney = (value: string | null) => value === null ? null : wholeVnd(value).toString();
    return {
      auction_id: row.auction_id,
      auction_code: row.auction_code,
      product_id: row.product_id,
      product_name: row.product_name,
      sku_id: row.sku_id,
      sku_code: row.sku_code,
      image_url: row.image_url,
      starting_price: wholeVnd(row.starting_price).toString(),
      current_price: wholeVnd(row.current_price).toString(),
      bid_increment: wholeVnd(row.bid_increment).toString(),
      reserve_price: nullableMoney(row.reserve_price),
      final_price: nullableMoney(row.final_price),
      start_at: iso(row.start_at),
      end_at: iso(row.end_at),
      original_end_at: iso(row.original_end_at),
      visibility: row.visibility,
      status: row.status,
      cancellation_reason: row.cancellation_reason,
      settled_at: row.settled_at ? iso(row.settled_at) : null,
      extension_count: row.extension_count,
      max_extension_count: row.max_extension_count,
      bid_count: row.bid_count,
      seller_name: row.seller_name,
      winner_name: row.winner_name,
      settlement: row.settlement_status === null ? null : {
        status: row.settlement_status,
        final_price: nullableMoney(row.settlement_final_price),
        payment_deadline_at: row.settlement_payment_deadline_at
          ? iso(row.settlement_payment_deadline_at)
          : null,
        order_id: row.settlement_order_id,
        order_code: row.settlement_order_code,
        order_status: row.settlement_order_status,
        payment_status: row.settlement_payment_status,
      },
      created_at: iso(row.created_at),
      updated_at: iso(row.updated_at),
      recent_bids: bids.rows.map(bid => ({
        bid_id: bid.bid_id,
        bid_amount: wholeVnd(bid.bid_amount).toString(),
        status: bid.status,
        placed_at: iso(bid.placed_at),
        bidder_name: bid.bidder_name,
      })),
      status_history: history.rows.map(item => ({
        old_status: item.old_status,
        new_status: item.new_status,
        reason: item.reason,
        created_at: iso(item.created_at),
      })),
    };
  }

  async listAuctionBidHistory(
    auctionId: string,
    page: number,
    pageSize: number,
  ): Promise<AdminAuctionBidHistoryResponseDto> {
    const auctionResult = await this.pool.query<{ auction_id: string }>(
      `SELECT auction_id::text
       FROM public.auctions
       WHERE uuid::text = $1 OR auction_id::text = $1
       LIMIT 1`,
      [auctionId],
    );
    const internalAuctionId = auctionResult.rows[0]?.auction_id;
    if (!internalAuctionId) {
      throw new AppError(404, 'AUCTION_NOT_FOUND', 'Không tìm thấy phiên đấu giá.');
    }

    const [countResult, bidsResult] = await Promise.all([
      this.pool.query<{ total: number }>(
        `SELECT COUNT(*)::int AS total
         FROM public.auction_bids
         WHERE auction_id = $1::bigint`,
        [internalAuctionId],
      ),
      this.pool.query<{
        bid_id: string;
        bidder_name: string;
        bid_amount: string;
        status: string;
        placed_at: Date | string;
      }>(
        `SELECT b.uuid::text AS bid_id,
                COALESCE(NULLIF(BTRIM(u.full_name), ''), u.username) AS bidder_name,
                b.bid_amount::text,
                b.status,
                b.placed_at
         FROM public.auction_bids b
         JOIN public.users u ON u.user_id = b.bidder_id
         WHERE b.auction_id = $1::bigint
         ORDER BY b.placed_at DESC, b.bid_id DESC
         LIMIT $2::int OFFSET $3::int`,
        [internalAuctionId, pageSize, (page - 1) * pageSize],
      ),
    ]);
    const totalItems = countResult.rows[0]?.total ?? 0;
    return {
      items: bidsResult.rows.map(bid => ({
        bid_id: bid.bid_id,
        bidder_name: bid.bidder_name,
        bid_amount: wholeVnd(bid.bid_amount).toString(),
        status: bid.status,
        placed_at: utcTimestamp(bid.placed_at),
      })),
      totalItems,
      page,
      pageSize,
      totalPages: totalItems ? Math.ceil(totalItems / pageSize) : 0,
    };
  }

  async cancelAuction(
    actorUserId: string,
    auctionId: string,
    meta: RequestMeta,
  ): Promise<void> {
    const client = await this.pool.connect();
    let hasReleased = false;
    try {
      await client.query('BEGIN');
      await client.query("SET LOCAL lock_timeout = '3s'");

      const existingRes = await client.query<{
        auction_id: string;
        uuid: string;
        auction_code: string;
        status: string;
      }>(
        `
        SELECT auction_id::text, uuid::text, auction_code, status
        FROM public.auctions
        WHERE uuid::text = $1 OR auction_id::text = $1
        FOR UPDATE
        `,
        [auctionId],
      );
      const auction = existingRes.rows[0];
      if (!auction) {
        throw new AppError(404, 'AUCTION_NOT_FOUND', 'Không tìm thấy phiên đấu giá.');
      }

      await client.query(
        `
        UPDATE public.auctions
        SET status = 'CANCELLED',
            cancelled_by = $2::bigint,
            updated_at = CURRENT_TIMESTAMP,
            row_version = row_version + 1
        WHERE auction_id = $1::bigint
        `,
        [auction.auction_id, actorUserId],
      );

      await client.query(
        `
        INSERT INTO public.auction_status_history (auction_id, old_status, new_status, changed_by, reason)
        VALUES ($1::bigint, $2, 'CANCELLED', $3::bigint, NULL)
        `,
        [auction.auction_id, auction.status, actorUserId],
      );

      const occurredAt = new Date().toISOString();
      const payload = JSON.stringify({
        auctionId: auction.uuid,
        auctionCode: auction.auction_code,
        oldStatus: auction.status,
        newStatus: 'CANCELLED',
        cancelledAt: occurredAt,
        cancelledBy: actorUserId,
      });

      await client.query(
        `
        INSERT INTO public.audit_logs (actor_user_id, action, entity_type, entity_id, old_values, new_values, ip_address, user_agent)
        VALUES ($1::bigint, 'AUCTION.ADMIN_CANCEL', 'AUCTION', $2, $3, $4, NULLIF($5, ''), $6)
        `,
        [
          actorUserId,
          auction.auction_id,
          JSON.stringify({ status: auction.status }),
          payload,
          sanitizeIpForDb(meta.ip),
          meta.userAgent,
        ],
      );

      const eventId = randomUUID();
      await client.query(
        `
        INSERT INTO public.event_logs (
          event_id, event_type, aggregate_type, aggregate_id, operator_user_id, message, payload, trace_id, occurred_at
        )
        VALUES ($1, 'AuctionCancelled', 'AUCTION', $2, $3::bigint, $4, $5, $6, CURRENT_TIMESTAMP)
        `,
        [
          eventId,
          auction.uuid,
          actorUserId,
          `Admin đã hủy phiên đấu giá ${auction.auction_code}.`,
          payload,
          meta.traceId,
        ],
      );

      await client.query(
        `INSERT INTO public.integration_outbox
          (event_id, event_type, aggregate_type, aggregate_id, payload, correlation_id)
         VALUES ($1::uuid, 'AuctionCancelled', 'AUCTION', $2, $3, $4)`,
        [eventId, auction.uuid, payload, meta.traceId],
      );

      await client.query('COMMIT');
    } catch (error) {
      await client.query('ROLLBACK').catch(() => undefined);
      throw error;
    } finally {
      client.release();
    }
  }

  async listAuditLogs(query: {
    search?: string;
    module?: string;
    sensitivity?: string;
    outcome?: string;
    timeRange?: string;
    page: number;
    pageSize: number;
  }): Promise<AdminAuditLogListResponseDto> {
    const conditions: string[] = ['1=1'];
    const params: unknown[] = [];

    if (query.search && query.search.trim()) {
      const rawSearch = query.search.trim();
      const cleanId = rawSearch.replace(/^[#]?(AUD|aud)[-_]?/, '');

      params.push(`%${rawSearch.replace(/[\\%_]/g, '\\$&')}%`);
      const sIdx = params.length;

      params.push(`%${cleanId.replace(/[\\%_]/g, '\\$&')}%`);
      const idIdx = params.length;

      conditions.push(`(
        al.audit_log_id::text ILIKE $${idIdx} ESCAPE '\\'
        OR ('AUD-' || al.audit_log_id::text) ILIKE $${sIdx} ESCAPE '\\'
        OR al.action ILIKE $${sIdx} ESCAPE '\\'
        OR al.entity_type ILIKE $${sIdx} ESCAPE '\\'
        OR al.entity_id ILIKE $${sIdx} ESCAPE '\\'
        OR COALESCE(al.ip_address::text, '') ILIKE $${sIdx} ESCAPE '\\'
        OR ('trace-aud-' || al.audit_log_id::text) ILIKE $${sIdx} ESCAPE '\\'
        OR COALESCE(u.full_name, '') ILIKE $${sIdx} ESCAPE '\\'
        OR COALESCE(u.email, '') ILIKE $${sIdx} ESCAPE '\\'
      )`);
    }

    // SRS §5.8: filter theo module (map module → entity_types)
    if (query.module && query.module !== 'ALL') {
      const moduleEntityMap: Record<string, string[]> = {
        IAM: ['USER', 'ROLE', 'USER_SESSION'],
        COMMERCE: ['ORDER', 'PAYMENT', 'REFUND'],
        AUCTION: ['AUCTION'],
        REPUTATION: ['REPUTATION', 'RATING', 'PENALTY'],
        SYSTEM: ['SYSTEM_CONFIG'],
      };
      const entityTypes = moduleEntityMap[query.module] ?? [];
      if (entityTypes.length > 0) {
        params.push(entityTypes);
        conditions.push(`UPPER(al.entity_type) = ANY($${params.length}::text[])`);
      }
    }

    // filter theo timeRange
    if (query.timeRange && query.timeRange !== 'all') {
      const intervalMap: Record<string, string> = {
        today: `DATE_TRUNC('day', NOW())`,
        '7days': `NOW() - INTERVAL '7 days'`,
        '30days': `NOW() - INTERVAL '30 days'`,
        '90days': `NOW() - INTERVAL '90 days'`,
      };
      const interval = intervalMap[query.timeRange];
      if (interval) {
        conditions.push(`al.created_at >= ${interval}`);
      }
    }

    const whereClause = conditions.join(' AND ');
    const countRes = await this.pool.query<{ total: number }>(
      `
      SELECT COUNT(*)::int AS total
      FROM public.audit_logs al
      LEFT JOIN public.users u ON u.user_id = al.actor_user_id
      WHERE ${whereClause}
      `,
      params,
    );
    const totalFiltered = countRes.rows[0]?.total ?? 0;
    const offset = (query.page - 1) * query.pageSize;

    const listParams = [...params, query.pageSize, offset];
    const rowsRes = await this.pool.query<{
      audit_log_id: string;
      action: string;
      entity_type: string;
      entity_id: string;
      old_values: string | null;
      new_values: string | null;
      ip_address: string | null;
      user_agent: string | null;
      created_at: Date | string;
      actor_name: string | null;
      actor_email: string | null;
    }>(
      `
      SELECT
        al.audit_log_id::text,
        al.action,
        al.entity_type,
        al.entity_id,
        al.old_values,
        al.new_values,
        al.ip_address::text,
        al.user_agent,
        al.created_at,
        u.full_name AS actor_name,
        u.email AS actor_email
      FROM public.audit_logs al
      LEFT JOIN public.users u ON u.user_id = al.actor_user_id
      WHERE ${whereClause}
      ORDER BY al.created_at DESC, al.audit_log_id DESC
      LIMIT $${listParams.length - 1}::int OFFSET $${listParams.length}::int
      `,
      listParams,
    );

    const items: AdminAuditLogItemDto[] = rowsRes.rows.map((r) => {
      let oldObj: Record<string, unknown> | null = null;
      let newObj: Record<string, unknown> | null = null;
      try {
        if (r.old_values) oldObj = JSON.parse(r.old_values) as Record<string, unknown>;
      } catch {
        oldObj = { raw: r.old_values };
      }
      try {
        if (r.new_values) newObj = JSON.parse(r.new_values) as Record<string, unknown>;
      } catch {
        newObj = { raw: r.new_values };
      }

      const upperEntity = r.entity_type.toUpperCase();
      const module: AdminAuditLogItemDto['module'] =
        upperEntity === 'USER' || upperEntity === 'ROLE'
          ? 'IAM'
          : upperEntity === 'PRODUCT' || upperEntity === 'CATEGORY'
            ? 'Catalog'
            : upperEntity === 'ORDER'
              ? 'Order'
              : upperEntity === 'AUCTION'
                ? 'Auction'
                : 'System';

      const isCritical =
        r.action.includes('DELETE') ||
        r.action.includes('FORCE_STOP') ||
        r.action.includes('PENALTY');
      const isSensitive =
        isCritical || r.action.includes('PASSWORD') || r.action.includes('REPUTATION');

      return {
        id: `AUD-${r.audit_log_id}`,
        timestamp: new Date(utcTimestamp(r.created_at)).toLocaleString('vi-VN'),
        actorName: r.actor_name ?? 'Hệ thống / Admin',
        actorRole: 'ADMIN',
        actorUsername: r.actor_email ?? 'system@nexus.vn',
        action: r.action,
        actionLabel: r.action,
        module,
        entityType: r.entity_type,
        entityId: r.entity_id,
        entityLabel: `${r.entity_type} #${r.entity_id}`,
        sensitivity: isCritical ? 'CRITICAL' : isSensitive ? 'SENSITIVE' : 'NORMAL',
        outcome: 'SUCCESS',
        ipAddress: r.ip_address ?? '127.0.0.1',
        userAgent: r.user_agent ?? 'Nexus-System',
        traceId: `trace-aud-${r.audit_log_id}`,
        summary: `Thực thi hành động ${r.action} trên thực thể ${r.entity_type} (${r.entity_id}).`,
        oldValues: oldObj,
        newValues: newObj,
      };
    });

    return {
      summary: {
        totalRecords: totalFiltered,
        sensitiveCount: items.filter((i) => i.sensitivity !== 'NORMAL').length,
        criticalAlertsCount: items.filter((i) => i.sensitivity === 'CRITICAL').length,
        lastSyncedAgo: 'Trực tiếp (Real-time)',
      },
      items,
      totalFiltered,
      page: query.page,
      pageSize: query.pageSize,
    };
  }

  async listEventLogs(query: {
    search?: string;
    type?: string;
    severity?: string;
    service?: string;
    correlationId?: string;
    sortBy?: 'time' | 'action' | 'operator' | 'id';
    sortOrder?: 'asc' | 'desc';
    page: number;
    pageSize: number;
  }): Promise<AdminEventLogListResponseDto> {
    const conditions: string[] = ['el.deleted_at IS NULL'];
    const params: unknown[] = [];

    if (query.search && query.search.trim()) {
      const rawSearch = query.search.trim();
      const cleanId = rawSearch.replace(/^[#]?(EVT|evt)[-_]?/, '');

      params.push(`%${rawSearch.replace(/[\\%_]/g, '\\$&')}%`);
      const sIdx = params.length;

      params.push(`%${cleanId.replace(/[\\%_]/g, '\\$&')}%`);
      const idIdx = params.length;

      conditions.push(`(
        el.event_log_id::text ILIKE $${idIdx} ESCAPE '\\'
        OR ('EVT-' || el.event_log_id::text) ILIKE $${sIdx} ESCAPE '\\'
        OR el.event_type ILIKE $${sIdx} ESCAPE '\\'
        OR COALESCE(el.message, '') ILIKE $${sIdx} ESCAPE '\\'
        OR el.aggregate_type ILIKE $${sIdx} ESCAPE '\\'
        OR el.aggregate_id ILIKE $${sIdx} ESCAPE '\\'
        OR COALESCE(el.trace_id, '') ILIKE $${sIdx} ESCAPE '\\'
        OR el.event_id::text ILIKE $${sIdx} ESCAPE '\\'
        OR COALESCE(el.payload, '') ILIKE $${sIdx} ESCAPE '\\'
        OR COALESCE(u.full_name, '') ILIKE $${sIdx} ESCAPE '\\'
        OR COALESCE(u.email, '') ILIKE $${sIdx} ESCAPE '\\'
        OR EXISTS (
          SELECT 1 FROM public.orders ord
          LEFT JOIN public.order_items oi ON oi.order_id = ord.order_id
          WHERE (ord.uuid::text = el.aggregate_id OR ord.order_id::text = el.aggregate_id)
            AND (ord.order_code ILIKE $${sIdx} ESCAPE '\\' OR oi.product_name_snapshot ILIKE $${sIdx} ESCAPE '\\')
        )
        OR EXISTS (
          SELECT 1 FROM public.products prd
          WHERE (prd.uuid::text = el.aggregate_id OR prd.product_id::text = el.aggregate_id)
            AND prd.product_name ILIKE $${sIdx} ESCAPE '\\'
        )
        OR EXISTS (
          SELECT 1 FROM public.auctions auc
          LEFT JOIN public.products pauc ON pauc.product_id = auc.product_id
          WHERE (auc.uuid::text = el.aggregate_id OR auc.auction_id::text = el.aggregate_id)
            AND (auc.auction_code ILIKE $${sIdx} ESCAPE '\\' OR pauc.product_name ILIKE $${sIdx} ESCAPE '\\')
        )
        OR EXISTS (
          SELECT 1 FROM public.product_skus ps
          JOIN public.products psku ON psku.product_id = ps.product_id
          WHERE (ps.uuid::text = el.aggregate_id OR ps.sku_id::text = el.aggregate_id)
            AND (ps.sku_code ILIKE $${sIdx} ESCAPE '\\' OR psku.product_name ILIKE $${sIdx} ESCAPE '\\')
        )
        OR EXISTS (
          SELECT 1 FROM public.notifications notf
          WHERE (notf.uuid::text = el.aggregate_id OR notf.notification_id::text = el.aggregate_id)
            AND (notf.title ILIKE $${sIdx} ESCAPE '\\' OR notf.content ILIKE $${sIdx} ESCAPE '\\')
        )
      )`);
    }

    // SRS §3.2.1: filter theo type (map type → aggregate_type)
    if (query.type && query.type !== 'All') {
      const typeAggMap: Record<string, string[]> = {
        User: ['USER'],
        Product: ['PRODUCT'],
        Order: ['ORDER'],
        Auction: ['AUCTION'],
        Cart: ['CART'],
        Shipping: ['SHIPMENT'],
        Notification: ['NOTIFICATION'],
        System: ['SYSTEM', 'SYSTEM_CONFIG', 'SKU'],
      };
      const aggs = typeAggMap[query.type] ?? [query.type.toUpperCase()];
      const placeholders = aggs.map((a) => {
        params.push(a);
        return `$${params.length}`;
      });
      conditions.push(`UPPER(el.aggregate_type) IN (${placeholders.join(', ')})`);
    }

    // filter theo correlationId / trace_id
    if (query.correlationId && query.correlationId.trim()) {
      params.push(`%${query.correlationId.trim().replace(/[\\%_]/g, '\\$&')}%`);
      conditions.push(`COALESCE(el.trace_id, '') ILIKE $${params.length} ESCAPE '\\'`);
    }

    // filter theo severity
    if (query.severity && query.severity !== 'All') {
      if (query.severity === 'CRITICAL') {
        conditions.push(`(el.event_type ILIKE '%Timeout%' OR el.event_type ILIKE '%ForceStopped%' OR el.event_type ILIKE '%Penalty%' OR el.event_type ILIKE '%Deleted%')`);
      } else if (query.severity === 'WARNING') {
        conditions.push(`(el.event_type ILIKE '%Cancel%' OR el.event_type ILIKE '%Adjust%') AND NOT (el.event_type ILIKE '%Timeout%' OR el.event_type ILIKE '%ForceStopped%' OR el.event_type ILIKE '%Penalty%' OR el.event_type ILIKE '%Deleted%')`);
      } else if (query.severity === 'INFO') {
        conditions.push(`NOT (el.event_type ILIKE '%Timeout%' OR el.event_type ILIKE '%ForceStopped%' OR el.event_type ILIKE '%Penalty%' OR el.event_type ILIKE '%Deleted%' OR el.event_type ILIKE '%Cancel%' OR el.event_type ILIKE '%Adjust%')`);
      }
    }

    // filter theo microservice
    if (query.service && query.service !== 'ALL') {
      const serviceAggMap: Record<string, string[]> = {
        'auction-service': ['AUCTION'],
        'commerce-service': ['ORDER', 'CART'],
        'order-service': ['ORDER'],
        'catalog-service': ['PRODUCT'],
        'user-service': ['USER'],
        'iam-service': ['USER'],
        'fulfillment-service': ['SHIPMENT', 'SKU'],
        'shipping-service': ['SHIPMENT'],
        'notification-service': ['NOTIFICATION'],
      };
      const aggs = serviceAggMap[query.service] ?? [query.service.toUpperCase()];
      const placeholders = aggs.map((a) => {
        params.push(a);
        return `$${params.length}`;
      });
      conditions.push(`UPPER(el.aggregate_type) IN (${placeholders.join(', ')})`);
    }

    const whereClause = conditions.join(' AND ');
    const countRes = await this.pool.query<{ total: number }>(
      `
      SELECT COUNT(*)::int AS total
      FROM public.event_logs el
      LEFT JOIN public.users u ON u.user_id = el.operator_user_id
      WHERE ${whereClause}
      `,
      params,
    );
    const totalFiltered = countRes.rows[0]?.total ?? 0;
    const offset = (query.page - 1) * query.pageSize;

    const orderDirection = query.sortOrder === 'asc' ? 'ASC' : 'DESC';
    let orderBy = 'COALESCE(el.occurred_at, el.created_at, NOW()) DESC, el.event_log_id DESC';
    if (query.sortBy === 'time') {
      orderBy = `COALESCE(el.occurred_at, el.created_at, NOW()) ${orderDirection}, el.event_log_id ${orderDirection}`;
    } else if (query.sortBy === 'action') {
      orderBy = `el.event_type ${orderDirection}, el.event_log_id ${orderDirection}`;
    } else if (query.sortBy === 'operator') {
      orderBy = `COALESCE(u.full_name, 'System') ${orderDirection}, el.event_log_id ${orderDirection}`;
    } else if (query.sortBy === 'id') {
      orderBy = `el.event_log_id ${orderDirection}`;
    }

    const listParams = [...params, query.pageSize, offset];
    const rowsRes = await this.pool.query<{
      event_log_id: string;
      event_id: string;
      event_type: string;
      aggregate_type: string;
      aggregate_id: string;
      message: string | null;
      payload: string | null;
      trace_id: string | null;
      occurred_at: Date | string | null;
      operator_name: string | null;
      target_name: string | null;
      target_code: string | null;
    }>(
      `
      SELECT
        el.event_log_id::text,
        el.event_id,
        el.event_type,
        el.aggregate_type,
        el.aggregate_id,
        el.message,
        el.payload,
        el.trace_id,
        COALESCE(el.occurred_at, el.created_at, NOW()) AS occurred_at,
        u.full_name AS operator_name,
        target_info.target_name,
        target_info.target_code
      FROM public.event_logs el
      LEFT JOIN public.users u ON u.user_id = el.operator_user_id
      LEFT JOIN LATERAL (
        SELECT
          CASE
            WHEN UPPER(el.aggregate_type) = 'ORDER' THEN (
              SELECT oi.product_name_snapshot
              FROM public.orders ord
              LEFT JOIN public.order_items oi ON oi.order_id = ord.order_id
              WHERE ord.uuid::text = el.aggregate_id OR ord.order_id::text = el.aggregate_id
              ORDER BY oi.order_item_id ASC
              LIMIT 1
            )
            WHEN UPPER(el.aggregate_type) = 'AUCTION' THEN (
              SELECT p.product_name
              FROM public.auctions a
              LEFT JOIN public.products p ON p.product_id = a.product_id
              WHERE a.uuid::text = el.aggregate_id OR a.auction_id::text = el.aggregate_id
              LIMIT 1
            )
            WHEN UPPER(el.aggregate_type) = 'PRODUCT' THEN (
              SELECT p.product_name
              FROM public.products p
              WHERE p.uuid::text = el.aggregate_id OR p.product_id::text = el.aggregate_id
              LIMIT 1
            )
            WHEN UPPER(el.aggregate_type) = 'SKU' THEN (
              SELECT p.product_name
              FROM public.product_skus ps
              JOIN public.products p ON p.product_id = ps.product_id
              WHERE ps.uuid::text = el.aggregate_id OR ps.sku_id::text = el.aggregate_id
              LIMIT 1
            )
            WHEN UPPER(el.aggregate_type) = 'NOTIFICATION' THEN (
              SELECT n.title
              FROM public.notifications n
              WHERE n.uuid::text = el.aggregate_id OR n.notification_id::text = el.aggregate_id
              LIMIT 1
            )
            WHEN UPPER(el.aggregate_type) = 'USER' THEN (
              SELECT usr.full_name
              FROM public.users usr
              WHERE usr.uuid::text = el.aggregate_id OR usr.user_id::text = el.aggregate_id
              LIMIT 1
            )
            ELSE NULL
          END AS target_name,
          CASE
            WHEN UPPER(el.aggregate_type) = 'ORDER' THEN (
              SELECT ord.order_code
              FROM public.orders ord
              WHERE ord.uuid::text = el.aggregate_id OR ord.order_id::text = el.aggregate_id
              LIMIT 1
            )
            WHEN UPPER(el.aggregate_type) = 'AUCTION' THEN (
              SELECT a.auction_code
              FROM public.auctions a
              WHERE a.uuid::text = el.aggregate_id OR a.auction_id::text = el.aggregate_id
              LIMIT 1
            )
            WHEN UPPER(el.aggregate_type) = 'PRODUCT' THEN (
              SELECT 'PRD-' || p.product_id::text
              FROM public.products p
              WHERE p.uuid::text = el.aggregate_id OR p.product_id::text = el.aggregate_id
              LIMIT 1
            )
            WHEN UPPER(el.aggregate_type) = 'SKU' THEN (
              SELECT ps.sku_code
              FROM public.product_skus ps
              WHERE ps.uuid::text = el.aggregate_id OR ps.sku_id::text = el.aggregate_id
              LIMIT 1
            )
            WHEN UPPER(el.aggregate_type) = 'NOTIFICATION' THEN (
              SELECT 'NTF-' || n.notification_id::text
              FROM public.notifications n
              WHERE n.uuid::text = el.aggregate_id OR n.notification_id::text = el.aggregate_id
              LIMIT 1
            )
            WHEN UPPER(el.aggregate_type) = 'USER' THEN (
              SELECT '@' || usr.username
              FROM public.users usr
              WHERE usr.uuid::text = el.aggregate_id OR usr.user_id::text = el.aggregate_id
              LIMIT 1
            )
            ELSE NULL
          END AS target_code
      ) target_info ON true
      WHERE ${whereClause}
      ORDER BY ${orderBy}
      LIMIT $${listParams.length - 1}::int OFFSET $${listParams.length}::int
      `,
      listParams,
    );

    const items: AdminEventLogItemDto[] = rowsRes.rows.map((r) => {
      let parsedPayload: Record<string, unknown> = {};
      try {
        if (r.payload) parsedPayload = JSON.parse(r.payload) as Record<string, unknown>;
      } catch {
        parsedPayload = { raw: r.payload };
      }

      const agg = r.aggregate_type.toUpperCase();
      const type: AdminEventLogItemDto['type'] =
        agg === 'AUCTION'
          ? 'Auction'
          : agg === 'ORDER'
            ? 'Order'
            : agg === 'PRODUCT'
              ? 'Product'
              : agg === 'USER'
                ? 'User'
                : agg === 'CART'
                  ? 'Cart'
                  : agg === 'SHIPMENT'
                    ? 'Shipping'
                    : agg === 'NOTIFICATION'
                      ? 'Notification'
                      : 'System';

      const severity: AdminEventLogItemDto['severity'] =
        r.event_type.includes('Timeout') ||
        r.event_type.includes('ForceStopped') ||
        r.event_type.includes('Penalty') ||
        r.event_type.includes('Deleted')
          ? 'CRITICAL'
          : r.event_type.includes('Cancel') || r.event_type.includes('Adjust')
            ? 'WARNING'
            : 'INFO';

      const service =
        type === 'Auction'
          ? 'auction-service'
          : type === 'Order' || type === 'Cart'
            ? 'commerce-service'
            : type === 'Product'
              ? 'catalog-service'
              : type === 'User'
                ? 'user-service'
                : type === 'Shipping'
                  ? 'fulfillment-service'
                  : type === 'Notification'
                    ? 'notification-service'
                    : 'system-service';

      const checksumSha256 = createHash('sha256')
        .update(`${r.event_id}:${r.event_type}:${r.payload ?? ''}`)
        .digest('hex');

      const occurredIso = utcTimestamp(r.occurred_at);

      const targetName =
        r.target_name ||
        (parsedPayload.productName as string | undefined) ||
        (parsedPayload.title as string | undefined) ||
        (parsedPayload.name as string | undefined) ||
        null;

      const targetCode =
        r.target_code ||
        (parsedPayload.orderCode as string | undefined) ||
        (parsedPayload.auctionCode as string | undefined) ||
        (parsedPayload.skuCode as string | undefined) ||
        null;

      return {
        id: `EVT-${r.event_log_id}`,
        time: new Date(occurredIso).toLocaleString('vi-VN'),
        timestampIso: occurredIso,
        action: r.event_type,
        severity,
        operator: r.operator_name ?? 'System Worker',
        operatorRole: r.operator_name ? 'OPERATOR' : 'SYSTEM',
        message: r.message ?? `${r.event_type} (${r.aggregate_id})`,
        detailMessage: `Aggregate ${r.aggregate_type} [${r.aggregate_id}] emitted ${r.event_type}.`,
        type,
        aggregateType: r.aggregate_type,
        aggregateId: r.aggregate_id,
        targetCode,
        targetName,
        source: `${service} / Outbox`,
        service,
        correlationId: r.trace_id ?? r.event_id,
        checksumSha256,
        payload: parsedPayload,
      };
    });

    return {
      totalRecords: totalFiltered,
      brokerStatus: {
        healthy: true,
        cluster: 'PostgreSQL Transactional Outbox',
        throughput: 'Real-time WebSocket Stream',
        consumerLag: '0 ms',
      },
      items,
      totalFiltered,
      page: query.page,
      pageSize: query.pageSize,
    };
  }

  async getEventLogDetail(eventLogId: string): Promise<AdminEventLogItemDto | null> {
    const rawId = eventLogId.trim();
    const cleanId = rawId.replace(/^[#]?(EVT|evt)[-_]?/, '');

    const res = await this.pool.query<{
      event_log_id: string;
      event_id: string;
      event_type: string;
      aggregate_type: string;
      aggregate_id: string;
      message: string | null;
      payload: string | null;
      trace_id: string | null;
      occurred_at: Date | string | null;
      deleted_at: Date | string | null;
      operator_name: string | null;
      operator_id: string | null;
      target_name: string | null;
      target_code: string | null;
    }>(
      `
      SELECT
        el.event_log_id::text,
        el.event_id,
        el.event_type,
        el.aggregate_type,
        el.aggregate_id,
        el.message,
        el.payload,
        el.trace_id,
        el.deleted_at,
        COALESCE(el.occurred_at, el.created_at, NOW()) AS occurred_at,
        u.full_name AS operator_name,
        el.operator_user_id::text AS operator_id,
        target_info.target_name,
        target_info.target_code
      FROM public.event_logs el
      LEFT JOIN public.users u ON u.user_id = el.operator_user_id
      LEFT JOIN LATERAL (
        SELECT
          CASE
            WHEN UPPER(el.aggregate_type) = 'ORDER' THEN (
              SELECT oi.product_name_snapshot
              FROM public.orders ord
              LEFT JOIN public.order_items oi ON oi.order_id = ord.order_id
              WHERE ord.uuid::text = el.aggregate_id OR ord.order_id::text = el.aggregate_id
              ORDER BY oi.order_item_id ASC
              LIMIT 1
            )
            WHEN UPPER(el.aggregate_type) = 'AUCTION' THEN (
              SELECT p.product_name
              FROM public.auctions a
              LEFT JOIN public.products p ON p.product_id = a.product_id
              WHERE a.uuid::text = el.aggregate_id OR a.auction_id::text = el.aggregate_id
              LIMIT 1
            )
            WHEN UPPER(el.aggregate_type) = 'PRODUCT' THEN (
              SELECT p.product_name
              FROM public.products p
              WHERE p.uuid::text = el.aggregate_id OR p.product_id::text = el.aggregate_id
              LIMIT 1
            )
            WHEN UPPER(el.aggregate_type) = 'SKU' THEN (
              SELECT p.product_name
              FROM public.product_skus ps
              JOIN public.products p ON p.product_id = ps.product_id
              WHERE ps.uuid::text = el.aggregate_id OR ps.sku_id::text = el.aggregate_id
              LIMIT 1
            )
            WHEN UPPER(el.aggregate_type) = 'NOTIFICATION' THEN (
              SELECT n.title
              FROM public.notifications n
              WHERE n.uuid::text = el.aggregate_id OR n.notification_id::text = el.aggregate_id
              LIMIT 1
            )
            WHEN UPPER(el.aggregate_type) = 'USER' THEN (
              SELECT usr.full_name
              FROM public.users usr
              WHERE usr.uuid::text = el.aggregate_id OR usr.user_id::text = el.aggregate_id
              LIMIT 1
            )
            ELSE NULL
          END AS target_name,
          CASE
            WHEN UPPER(el.aggregate_type) = 'ORDER' THEN (
              SELECT ord.order_code
              FROM public.orders ord
              WHERE ord.uuid::text = el.aggregate_id OR ord.order_id::text = el.aggregate_id
              LIMIT 1
            )
            WHEN UPPER(el.aggregate_type) = 'AUCTION' THEN (
              SELECT a.auction_code
              FROM public.auctions a
              WHERE a.uuid::text = el.aggregate_id OR a.auction_id::text = el.aggregate_id
              LIMIT 1
            )
            WHEN UPPER(el.aggregate_type) = 'PRODUCT' THEN (
              SELECT 'PRD-' || p.product_id::text
              FROM public.products p
              WHERE p.uuid::text = el.aggregate_id OR p.product_id::text = el.aggregate_id
              LIMIT 1
            )
            WHEN UPPER(el.aggregate_type) = 'SKU' THEN (
              SELECT ps.sku_code
              FROM public.product_skus ps
              WHERE ps.uuid::text = el.aggregate_id OR ps.sku_id::text = el.aggregate_id
              LIMIT 1
            )
            WHEN UPPER(el.aggregate_type) = 'NOTIFICATION' THEN (
              SELECT 'NTF-' || n.notification_id::text
              FROM public.notifications n
              WHERE n.uuid::text = el.aggregate_id OR n.notification_id::text = el.aggregate_id
              LIMIT 1
            )
            WHEN UPPER(el.aggregate_type) = 'USER' THEN (
              SELECT '@' || usr.username
              FROM public.users usr
              WHERE usr.uuid::text = el.aggregate_id OR usr.user_id::text = el.aggregate_id
              LIMIT 1
            )
            ELSE NULL
          END AS target_code
      ) target_info ON true
      WHERE (el.event_log_id::text = $1 OR el.event_id = $2 OR ('EVT-' || el.event_log_id::text) = $2)
        AND el.deleted_at IS NULL
      LIMIT 1
      `,
      [cleanId, rawId]
    );

    if (res.rows.length === 0) {
      return null;
    }

    const r = res.rows[0]!;
    let parsedPayload: Record<string, unknown> = {};
    try {
      if (r.payload) parsedPayload = JSON.parse(r.payload) as Record<string, unknown>;
    } catch {
      parsedPayload = { raw: r.payload };
    }

    const agg = r.aggregate_type.toUpperCase();
    const type: AdminEventLogItemDto['type'] =
      agg === 'AUCTION'
        ? 'Auction'
        : agg === 'ORDER'
          ? 'Order'
          : agg === 'PRODUCT'
            ? 'Product'
            : agg === 'USER'
              ? 'User'
              : agg === 'CART'
                ? 'Cart'
                : agg === 'SHIPMENT'
                  ? 'Shipping'
                  : agg === 'NOTIFICATION'
                    ? 'Notification'
                    : 'System';

    const severity: AdminEventLogItemDto['severity'] =
      r.event_type.includes('Timeout') ||
      r.event_type.includes('ForceStopped') ||
      r.event_type.includes('Penalty') ||
      r.event_type.includes('Deleted')
        ? 'CRITICAL'
        : r.event_type.includes('Cancel') || r.event_type.includes('Adjust')
          ? 'WARNING'
          : 'INFO';

    const service =
      type === 'Auction'
        ? 'auction-service'
        : type === 'Order' || type === 'Cart'
          ? 'commerce-service'
          : type === 'Product'
            ? 'catalog-service'
            : type === 'User'
              ? 'user-service'
              : type === 'Shipping'
                ? 'fulfillment-service'
                : type === 'Notification'
                  ? 'notification-service'
                  : 'system-service';

    const checksumSha256 = createHash('sha256')
      .update(`${r.event_id}:${r.event_type}:${r.payload ?? ''}`)
      .digest('hex');

    const occurredIso = utcTimestamp(r.occurred_at);

    const targetName =
      r.target_name ||
      (parsedPayload.productName as string | undefined) ||
      (parsedPayload.title as string | undefined) ||
      (parsedPayload.name as string | undefined) ||
      null;

    const targetCode =
      r.target_code ||
      (parsedPayload.orderCode as string | undefined) ||
      (parsedPayload.auctionCode as string | undefined) ||
      (parsedPayload.skuCode as string | undefined) ||
      null;

    return {
      id: `EVT-${r.event_log_id}`,
      time: new Date(occurredIso).toLocaleString('vi-VN'),
      timestampIso: occurredIso,
      action: r.event_type,
      severity,
      operator: r.operator_name ?? (r.operator_id ? `User #${r.operator_id}` : 'System Worker'),
      operatorRole: r.operator_name ? 'OPERATOR' : 'SYSTEM',
      message: r.message ?? `${r.event_type} (${r.aggregate_id})`,
      detailMessage: `Aggregate ${r.aggregate_type} [${r.aggregate_id}] emitted ${r.event_type}.`,
      type,
      aggregateType: r.aggregate_type,
      aggregateId: r.aggregate_id,
      targetCode,
      targetName,
      source: `${service} / Outbox`,
      service,
      correlationId: r.trace_id ?? r.event_id,
      checksumSha256,
      payload: parsedPayload,
    };
  }

  async getDashboard(timeRange: string): Promise<AdminDashboardResponseDto> {
    return new AdminDashboardRepository(this.pool).getDashboard(timeRange);
  }

  // =========================================================================
  // SHIPPING ORCHESTRATION & LOGISTICS (SRS 3.6.2 & ROLE ADMIN)
  // =========================================================================

  private mapShipmentUiStatus(rawStatus: string): AdminShipmentItemDto['status'] {
    const s = (rawStatus || '').toUpperCase();
    if (s === 'DELIVERED' || s === 'DONE') return 'DONE';
    if (s === 'FAILED') return 'FAILED';
    if (s === 'RETURNED') return 'RETURNED';
    if (s === 'IN_TRANSIT' || s === 'TRANSIT') return 'TRANSIT';
    return 'DELIVERING';
  }

  private parseRecipient(raw: unknown, fallbackBuyerName: string, fallbackPhone = '0901-xxx-xxx'): {
    name: string;
    phone: string;
    address: string;
  } {
    let obj: Record<string, unknown> = {};
    if (typeof raw === 'string') {
      try {
        obj = JSON.parse(raw);
      } catch {
        return {
          name: fallbackBuyerName,
          phone: fallbackPhone,
          address: raw || 'Địa chỉ đang cập nhật',
        };
      }
    } else if (typeof raw === 'object' && raw !== null) {
      obj = raw as Record<string, unknown>;
    }
    const name = String(obj.recipientName || obj.name || fallbackBuyerName || 'Khách hàng');
    const phone = String(obj.phone || fallbackPhone);
    const address = String(
      obj.addressLine ||
      [obj.address, obj.ward, obj.district, obj.province].filter(Boolean).join(', ') ||
      'Địa chỉ đang cập nhật'
    );
    return { name, phone, address };
  }

  async getShippingStats(): Promise<AdminShippingStatsDto> {
    const summaryRes = await this.pool.query<{
      total_shipments: number;
      active_shipments: number;
      ready_for_pickup_count: number;
      in_transit_count: number;
      delivered_count: number;
      delivered_today: number;
      issues_count: number;
    }>(`
      SELECT
        COUNT(*)::int AS total_shipments,
        COUNT(*) FILTER (WHERE status IN ('READY_FOR_PICKUP', 'PICKED_UP', 'IN_TRANSIT', 'DELIVERING', 'SHIPPING'))::int AS active_shipments,
        COUNT(*) FILTER (WHERE status IN ('READY_FOR_PICKUP', 'PENDING', 'READY_TO_PICK'))::int AS ready_for_pickup_count,
        COUNT(*) FILTER (WHERE status IN ('PICKED_UP', 'PICKED', 'IN_TRANSIT', 'DELIVERING', 'SHIPPING'))::int AS in_transit_count,
        COUNT(*) FILTER (WHERE status IN ('DELIVERED', 'DONE'))::int AS delivered_count,
        COUNT(*) FILTER (WHERE status IN ('DELIVERED', 'DONE') AND (delivered_at >= CURRENT_DATE OR updated_at >= CURRENT_DATE))::int AS delivered_today,
        COUNT(*) FILTER (WHERE status IN ('FAILED', 'RETURNED'))::int AS issues_count
      FROM public.shipments
    `);
    const s = summaryRes.rows[0]!;
    const finished = s.delivered_count + s.issues_count;
    const computedSuccessRate = finished > 0 ? Number(((s.delivered_count / finished) * 100).toFixed(1)) : 0;

    const carrierRes = await this.pool.query<{
      carrier_code: string;
      carrier_name: string;
      total_shipments: number;
      delivered_shipments: number;
    }>(`
      SELECT
        c.carrier_code,
        c.carrier_name,
        COUNT(s.shipment_id)::int AS total_shipments,
        COUNT(s.shipment_id) FILTER (WHERE s.status IN ('DELIVERED', 'DONE'))::int AS delivered_shipments
      FROM public.carriers c
      LEFT JOIN public.shipments s ON s.carrier_code = c.carrier_code
      GROUP BY c.carrier_code, c.carrier_name
      ORDER BY total_shipments DESC
    `);

    return {
      activeShipments: s.active_shipments,
      readyForPickupCount: s.ready_for_pickup_count,
      inTransitCount: s.in_transit_count,
      activeChange: '',
      deliveredCount: s.delivered_count,
      deliveredToday: s.delivered_today,
      issuesCount: s.issues_count,
      issuesAttention: s.issues_count,
      successRate: computedSuccessRate,
      successRateChange: '',
      totalShipments: s.total_shipments,
      carrierMetrics: carrierRes.rows.map((r) => ({
        carrierCode: r.carrier_code,
        carrierName: r.carrier_name,
        totalShipments: r.total_shipments,
        deliveredShipments: r.delivered_shipments,
        successRate: r.total_shipments > 0 ? Number(((r.delivered_shipments / r.total_shipments) * 100).toFixed(1)) : 98.7,
        avgDeliveryDays: 2.4,
      })),
    };
  }

  async listShipments(query: AdminShipmentListQuery): Promise<AdminShipmentListResponseDto> {
    const conditions: string[] = ['1=1'];
    const params: unknown[] = [];

    if (query.search && query.search.trim()) {
      const escaped = `%${query.search.trim().replace(/[\\%_]/g, '\\$&')}%`;
      params.push(escaped);
      const idx = params.length;
      conditions.push(`(
        s.tracking_number ILIKE $${idx} ESCAPE '\\'
        OR s.shipment_code ILIKE $${idx} ESCAPE '\\'
        OR o.order_code ILIKE $${idx} ESCAPE '\\'
        OR seller.full_name ILIKE $${idx} ESCAPE '\\'
        OR buyer.full_name ILIKE $${idx} ESCAPE '\\'
        OR COALESCE(s.recipient_snapshot::text, '') ILIKE $${idx} ESCAPE '\\'
      )`);
    }

    if (query.carrier && query.carrier !== 'ALL' && query.carrier !== 'Tất cả') {
      params.push(query.carrier);
      const idx = params.length;
      conditions.push(`(s.carrier_code ILIKE $${idx} OR COALESCE(c.carrier_name, '') ILIKE $${idx})`);
    }

    if (query.status && query.status !== 'ALL' && query.status !== 'Tất cả') {
      const st = query.status.toUpperCase();
      if (st === 'OVERRIDDEN' || st === 'ĐÃ GHI ĐÈ' || st === 'GHI ĐÈ' || st === 'ĐƠN ĐÃ GHI ĐÈ') {
        conditions.push(`EXISTS (
          SELECT 1 FROM public.shipment_status_history ssh
          WHERE ssh.shipment_id = s.shipment_id AND (ssh.event_key LIKE 'MANUAL_OVERRIDE_%' OR ssh.description LIKE '%[Admin Manual Override]%')
        )`);
      } else if (st === 'DELIVERING' || st === 'ĐANG GIAO' || st === 'ĐANG GIAO HÀNG') {
        conditions.push(`s.status IN ('READY_FOR_PICKUP', 'PICKED_UP', 'IN_TRANSIT', 'DELIVERING')`);
      } else if (st === 'TRANSIT' || st === 'ĐANG VẬN CHUYỂN') {
        conditions.push(`s.status IN ('IN_TRANSIT', 'PICKED_UP')`);
      } else if (st === 'DONE' || st === 'DELIVERED' || st === 'THÀNH CÔNG' || st === 'ĐÃ GIAO THÀNH CÔNG') {
        conditions.push(`s.status IN ('DELIVERED', 'DONE')`);
      } else if (st === 'FAILED' || st === 'THẤT BẠI' || st === 'GIAO HÀNG THẤT BẠI') {
        conditions.push(`s.status IN ('FAILED')`);
      } else if (st === 'RETURNED' || st === 'HOÀN VỀ KHO' || st === 'ĐÃ HOÀN VỀ KHO') {
        conditions.push(`s.status IN ('RETURNED')`);
      } else {
        params.push(st);
        conditions.push(`s.status = $${params.length}`);
      }
    }

    const whereClause = conditions.join(' AND ');

    const countRes = await this.pool.query<{ total: number }>(`
      SELECT COUNT(*)::int AS total
      FROM public.shipments s
      JOIN public.orders o ON o.order_id = s.order_id
      JOIN public.users seller ON seller.user_id = o.seller_id
      JOIN public.users buyer ON buyer.user_id = o.buyer_id
      LEFT JOIN public.carriers c ON c.carrier_code = s.carrier_code
      WHERE ${whereClause}
    `, params);

    const totalItems = countRes.rows[0]?.total ?? 0;
    const offset = (query.page - 1) * query.pageSize;

    const listParams = [...params, query.pageSize, offset];
    const rowsRes = await this.pool.query<{
      shipment_uuid: string;
      shipment_code: string;
      order_uuid: string;
      order_code: string;
      order_price: string;
      carrier_code: string;
      carrier_name: string | null;
      service_type: string;
      tracking_number: string;
      shipping_fee: string;
      status: string;
      failure_reason: string | null;
      recipient_snapshot: unknown;
      seller_uuid: string;
      seller_name: string;
      seller_province: string | null;
      buyer_name: string;
      buyer_phone: string | null;
      created_at: Date | string;
      updated_at: Date | string;
      product_name: string | null;
      product_image: string | null;
      sku_code: string | null;
      current_location: string | null;
      has_manual_override: boolean;
      override_description: string | null;
    }>(`
      SELECT
        s.uuid::text AS shipment_uuid,
        s.shipment_code,
        o.uuid::text AS order_uuid,
        o.order_code,
        o.total_amount::text AS order_price,
        s.carrier_code,
        c.carrier_name,
        s.service_type,
        s.tracking_number,
        s.shipping_fee::text,
        s.status,
        s.failure_reason,
        s.recipient_snapshot,
        seller.uuid::text AS seller_uuid,
        seller.full_name AS seller_name,
        (
          SELECT ua.province
          FROM public.user_addresses ua
          WHERE ua.user_id = seller.user_id AND ua.is_default = true
          LIMIT 1
        ) AS seller_province,
        buyer.full_name AS buyer_name,
        buyer.phone AS buyer_phone,
        s.created_at,
        s.updated_at,
        (
          SELECT oi.product_name_snapshot
          FROM public.order_items oi
          WHERE oi.order_id = s.order_id
          ORDER BY oi.order_item_id ASC
          LIMIT 1
        ) AS product_name,
        (
          SELECT pi.image_url
          FROM public.order_items oi
          JOIN public.product_images pi ON pi.product_id = oi.product_id
          WHERE oi.order_id = s.order_id
          ORDER BY pi.is_primary DESC, pi.sort_order ASC, pi.image_id ASC
          LIMIT 1
        ) AS product_image,
        (
          SELECT oi.sku_code_snapshot
          FROM public.order_items oi
          WHERE oi.order_id = s.order_id
          ORDER BY oi.order_item_id ASC
          LIMIT 1
        ) AS sku_code,
        (
          SELECT ssh.location
          FROM public.shipment_status_history ssh
          WHERE ssh.shipment_id = s.shipment_id AND ssh.location IS NOT NULL AND ssh.location <> ''
          ORDER BY ssh.occurred_at DESC
          LIMIT 1
        ) AS current_location,
        (
          EXISTS (
            SELECT 1 FROM public.shipment_status_history ssh
            WHERE ssh.shipment_id = s.shipment_id AND (ssh.event_key LIKE 'MANUAL_OVERRIDE_%' OR ssh.description LIKE '%[Admin Manual Override]%')
          )
        ) AS has_manual_override,
        (
          SELECT ssh.description
          FROM public.shipment_status_history ssh
          WHERE ssh.shipment_id = s.shipment_id AND (ssh.event_key LIKE 'MANUAL_OVERRIDE_%' OR ssh.description LIKE '%[Admin Manual Override]%')
          ORDER BY ssh.occurred_at DESC
          LIMIT 1
        ) AS override_description
      FROM public.shipments s
      JOIN public.orders o ON o.order_id = s.order_id
      JOIN public.users seller ON seller.user_id = o.seller_id
      JOIN public.users buyer ON buyer.user_id = o.buyer_id
      LEFT JOIN public.carriers c ON c.carrier_code = s.carrier_code
      WHERE ${whereClause}
      ORDER BY s.created_at DESC
      LIMIT $${listParams.length - 1} OFFSET $${listParams.length}
    `, listParams);

    const items: AdminShipmentItemDto[] = rowsRes.rows.map((row) => {
      const recipient = this.parseRecipient(row.recipient_snapshot, row.buyer_name, row.buyer_phone || '0901-xxx-xxx');
      const carrierDisplay = row.carrier_name || (row.carrier_code === 'GHN' ? 'Giao Hàng Nhanh' : row.carrier_code === 'GHTK' ? 'Giao Hàng Tiết Kiệm' : row.carrier_code);
      return {
        id: row.shipment_uuid,
        shipmentId: row.shipment_uuid,
        shipmentCode: row.shipment_code,
        trackingCode: row.tracking_number || row.shipment_code,
        trackingNumber: row.tracking_number || row.shipment_code,
        orderId: row.order_uuid,
        orderCode: row.order_code,
        orderPrice: Number(wholeVnd(row.order_price)).toLocaleString('vi-VN') + ' đ',
        carrier: carrierDisplay,
        carrierCode: row.carrier_code,
        serviceType: row.service_type || `${row.carrier_code} Tiêu chuẩn`,
        senderName: row.seller_name,
        senderLocation: row.seller_province || 'Hà Nội',
        senderUserId: row.seller_uuid,
        recipientName: recipient.name,
        recipientAddress: recipient.address,
        recipientPhone: recipient.phone,
        weight: '1.2 kg',
        status: this.mapShipmentUiStatus(row.status),
        rawStatus: row.status,
        shippingFee: Number(row.shipping_fee || 0),
        productName: row.product_name || 'Đồng hồ & Phụ kiện cao cấp',
        productImage: row.product_image,
        skuCode: row.sku_code || 'SKU-NEXUS-01',
        failureReason: row.failure_reason,
        createdAt: utcTimestamp(row.created_at),
        updatedAt: utcTimestamp(row.updated_at),
        currentLocation: row.current_location || row.seller_province || 'Hà Nội',
        hasManualOverride: Boolean(row.has_manual_override),
        overrideReason: row.override_description ? row.override_description.replace(/^\[Admin Manual Override\]\s*/, '') : null,
      };
    });

    const stats = await this.getShippingStats();

    return {
      items,
      totalItems,
      page: query.page,
      pageSize: query.pageSize,
      summary: {
        activeCount: stats.activeShipments,
        deliveredCount: stats.deliveredCount,
        issuesCount: stats.issuesCount,
        successRate: stats.successRate,
      },
    };
  }

  async getShipmentDetail(shipmentUuid: string): Promise<AdminShipmentItemDto | null> {
    const rowRes = await this.pool.query<{
      shipment_id: string;
      shipment_uuid: string;
      shipment_code: string;
      order_uuid: string;
      order_code: string;
      order_price: string;
      carrier_code: string;
      carrier_name: string | null;
      service_type: string;
      tracking_number: string;
      shipping_fee: string;
      status: string;
      failure_reason: string | null;
      recipient_snapshot: unknown;
      seller_uuid: string;
      seller_name: string;
      seller_province: string | null;
      buyer_name: string;
      buyer_phone: string | null;
      created_at: Date | string;
      updated_at: Date | string;
      product_name: string | null;
      product_image: string | null;
      sku_code: string | null;
    }>(`
      SELECT
        s.shipment_id::text,
        s.uuid::text AS shipment_uuid,
        s.shipment_code,
        o.uuid::text AS order_uuid,
        o.order_code,
        o.total_amount::text AS order_price,
        s.carrier_code,
        c.carrier_name,
        s.service_type,
        s.tracking_number,
        s.shipping_fee::text,
        s.status,
        s.failure_reason,
        s.recipient_snapshot,
        seller.uuid::text AS seller_uuid,
        seller.full_name AS seller_name,
        (
          SELECT ua.province
          FROM public.user_addresses ua
          WHERE ua.user_id = seller.user_id AND ua.is_default = true
          LIMIT 1
        ) AS seller_province,
        buyer.full_name AS buyer_name,
        buyer.phone AS buyer_phone,
        s.created_at,
        s.updated_at,
        (
          SELECT oi.product_name_snapshot
          FROM public.order_items oi
          WHERE oi.order_id = s.order_id
          ORDER BY oi.order_item_id ASC
          LIMIT 1
        ) AS product_name,
        (
          SELECT pi.image_url
          FROM public.order_items oi
          JOIN public.product_images pi ON pi.product_id = oi.product_id
          WHERE oi.order_id = s.order_id
          ORDER BY pi.is_primary DESC, pi.sort_order ASC, pi.image_id ASC
          LIMIT 1
        ) AS product_image,
        (
          SELECT oi.sku_code_snapshot
          FROM public.order_items oi
          WHERE oi.order_id = s.order_id
          ORDER BY oi.order_item_id ASC
          LIMIT 1
        ) AS sku_code
      FROM public.shipments s
      JOIN public.orders o ON o.order_id = s.order_id
      JOIN public.users seller ON seller.user_id = o.seller_id
      JOIN public.users buyer ON buyer.user_id = o.buyer_id
      LEFT JOIN public.carriers c ON c.carrier_code = s.carrier_code
      WHERE s.uuid::text = $1 OR s.shipment_code = $1 OR s.tracking_number = $1
      LIMIT 1
    `, [shipmentUuid]);

    const row = rowRes.rows[0];
    if (!row) return null;

    const recipient = this.parseRecipient(row.recipient_snapshot, row.buyer_name, row.buyer_phone || '0901-xxx-xxx');
    const carrierDisplay = row.carrier_name || (row.carrier_code === 'GHN' ? 'Giao Hàng Nhanh' : row.carrier_code === 'GHTK' ? 'Giao Hàng Tiết Kiệm' : row.carrier_code);

    const historyRes = await this.pool.query<{
      history_uuid: string;
      event_key: string;
      internal_status: string;
      description: string | null;
      location: string | null;
      occurred_at: Date | string | null;
      created_at: Date | string;
    }>(`
      SELECT
        h.uuid::text AS history_uuid,
        h.event_key,
        h.internal_status,
        h.description,
        h.location,
        h.occurred_at,
        h.created_at
      FROM public.shipment_status_history h
      WHERE h.shipment_id = $1::bigint
      ORDER BY COALESCE(h.occurred_at, h.created_at) DESC, h.shipment_history_id DESC
    `, [row.shipment_id]);

    const history: AdminShipmentHistoryDto[] = historyRes.rows.map((h) => {
      const dt = new Date(utcTimestamp(h.occurred_at || h.created_at));
      return {
        id: h.history_uuid,
        historyId: h.history_uuid,
        time: dt.toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' }) + ' ' + dt.toLocaleDateString('vi-VN'),
        event: h.description || `Cập nhật trạng thái: ${h.internal_status}`,
        location: h.location || 'Trung tâm trung chuyển',
        status: h.internal_status,
        eventKey: h.event_key,
        occurredAt: utcTimestamp(h.occurred_at || h.created_at),
      };
    });

    const overrideEv = historyRes.rows.find(
      (h) => h.event_key?.startsWith('MANUAL_OVERRIDE_') || h.description?.includes('[Admin Manual Override]')
    );
    const latestLocation = historyRes.rows.find((h) => Boolean(h.location && h.location.trim()))?.location;

    return {
      id: row.shipment_uuid,
      shipmentId: row.shipment_uuid,
      shipmentCode: row.shipment_code,
      trackingCode: row.tracking_number || row.shipment_code,
      trackingNumber: row.tracking_number || row.shipment_code,
      orderId: row.order_uuid,
      orderCode: row.order_code,
      orderPrice: Number(wholeVnd(row.order_price)).toLocaleString('vi-VN') + ' đ',
      carrier: carrierDisplay,
      carrierCode: row.carrier_code,
      serviceType: row.service_type || `${row.carrier_code} Tiêu chuẩn`,
      senderName: row.seller_name,
      senderLocation: row.seller_province || 'Hà Nội',
      senderUserId: row.seller_uuid,
      recipientName: recipient.name,
      recipientAddress: recipient.address,
      recipientPhone: recipient.phone,
      weight: '1.2 kg',
      status: this.mapShipmentUiStatus(row.status),
      rawStatus: row.status,
      shippingFee: Number(row.shipping_fee || 0),
      productName: row.product_name || 'Đồng hồ & Phụ kiện cao cấp',
      productImage: row.product_image,
      skuCode: row.sku_code || 'SKU-NEXUS-01',
      failureReason: row.failure_reason,
      createdAt: utcTimestamp(row.created_at),
      updatedAt: utcTimestamp(row.updated_at),
      history,
      currentLocation: latestLocation || row.seller_province || 'Hà Nội',
      hasManualOverride: Boolean(overrideEv),
      overrideReason: overrideEv?.description ? overrideEv.description.replace(/^\[Admin Manual Override\]\s*/, '') : null,
    };
  }

  async listEligibleOrders(): Promise<AdminEligibleOrderDto[]> {
    const res = await this.pool.query<{
      order_uuid: string;
      order_code: string;
      buyer_name: string;
      buyer_phone: string | null;
      seller_name: string;
      total_amount: string;
      shipping_fee: string;
      shipping_method: string;
      shipping_recipient: string | null;
      shipping_phone: string | null;
      shipping_address_snapshot: unknown;
      items_count: number;
      product_name: string | null;
      sku_code: string | null;
    }>(`
      SELECT
        o.uuid::text AS order_uuid,
        o.order_code,
        buyer.full_name AS buyer_name,
        buyer.phone AS buyer_phone,
        seller.full_name AS seller_name,
        o.total_amount::text,
        o.shipping_fee::text,
        COALESCE(o.shipping_method, 'GHN') AS shipping_method,
        o.shipping_recipient,
        o.shipping_phone,
        o.shipping_address_snapshot,
        (SELECT COUNT(*)::int FROM public.order_items oi WHERE oi.order_id = o.order_id) AS items_count,
        (
          SELECT oi.product_name_snapshot
          FROM public.order_items oi
          WHERE oi.order_id = o.order_id
          LIMIT 1
        ) AS product_name,
        (
          SELECT oi.sku_code_snapshot
          FROM public.order_items oi
          WHERE oi.order_id = o.order_id
          LIMIT 1
        ) AS sku_code
      FROM public.orders o
      JOIN public.users buyer ON buyer.user_id = o.buyer_id
      JOIN public.users seller ON seller.user_id = o.seller_id
      WHERE (
        (o.status IN ('PAID', 'PROCESSING', 'CONFIRMED', 'SHIPPING') AND EXISTS (
          SELECT 1 FROM public.payments p
          WHERE p.order_id = o.order_id
            AND (p.status = 'SUCCEEDED' OR (p.payment_method = 'COD' AND p.status IN ('PENDING', 'SUCCEEDED')))
        ))
        OR (o.status = 'PENDING_PAYMENT' AND EXISTS (
          SELECT 1 FROM public.payments p
          WHERE p.order_id = o.order_id AND p.payment_method = 'COD' AND p.status = 'PENDING'
        ))
      )
      AND NOT EXISTS (
        SELECT 1 FROM public.shipments s WHERE s.order_id = o.order_id AND s.status <> 'CANCELLED'
      )
      ORDER BY o.created_at DESC
      LIMIT 50
    `);

    return res.rows.map((row) => {
      const recipient = this.parseRecipient(row.shipping_address_snapshot, row.shipping_recipient || row.buyer_name, row.shipping_phone || row.buyer_phone || '0901-xxx-xxx');
      return {
        id: row.order_uuid,
        orderId: row.order_uuid,
        orderCode: row.order_code,
        buyerName: row.buyer_name,
        buyerPhone: row.buyer_phone || '',
        sellerName: row.seller_name,
        totalAmount: Number(wholeVnd(row.total_amount)),
        shippingFee: Number(row.shipping_fee || 0),
        shippingMethod: row.shipping_method,
        recipientName: recipient.name,
        recipientPhone: recipient.phone,
        recipientAddress: recipient.address,
        itemsCount: row.items_count,
        productName: row.product_name || 'Sản phẩm đơn hàng',
        skuCode: row.sku_code || 'SKU-ORD',
      };
    });
  }

  async getShippingQuoteContext(orderId: string): Promise<AdminShippingQuoteContext | null> {
    const result = await this.pool.query<{
      order_uuid: string;
      order_code: string;
      shipping_fee: string;
      subtotal: string;
      total_amount: string;
      payment_method: string | null;
      shipping_recipient: string | null;
      shipping_phone: string | null;
      shipping_address_snapshot: unknown;
      items_json: unknown;
    }>(`
      SELECT
        o.uuid::text AS order_uuid,
        o.order_code,
        o.shipping_fee::text,
        o.subtotal::text,
        o.total_amount::text,
        (SELECT p.payment_method FROM public.payments p WHERE p.order_id = o.order_id ORDER BY p.payment_id DESC LIMIT 1) AS payment_method,
        o.shipping_recipient,
        o.shipping_phone,
        o.shipping_address_snapshot,
        COALESCE((
          SELECT json_agg(json_build_object(
            'name', oi.product_name_snapshot,
            'code', oi.sku_code_snapshot,
            'quantity', oi.quantity,
            'price', oi.unit_price,
            'weightGrams', COALESCE(NULLIF(ps.weight_grams, 0), NULLIF(p.weight_grams, 0), 500)
          ) ORDER BY oi.order_item_id)
          FROM public.order_items oi
          JOIN public.product_skus ps ON ps.sku_id = oi.sku_id
          JOIN public.products p ON p.product_id = ps.product_id
          WHERE oi.order_id = o.order_id
        ), '[]'::json) AS items_json
      FROM public.orders o
      WHERE o.uuid::text = $1 OR o.order_id::text = $1 OR o.order_code = $1
      LIMIT 1
    `, [orderId]);
    const row = result.rows[0];
    if (!row) return null;

    let address: Record<string, unknown> = {};
    if (typeof row.shipping_address_snapshot === 'string') {
      try {
        const parsed: unknown = JSON.parse(row.shipping_address_snapshot);
        if (typeof parsed === 'object' && parsed !== null && !Array.isArray(parsed)) {
          address = parsed as Record<string, unknown>;
        }
      } catch {
        address = { addressLine: row.shipping_address_snapshot };
      }
    } else if (typeof row.shipping_address_snapshot === 'object' && row.shipping_address_snapshot !== null) {
      address = row.shipping_address_snapshot as Record<string, unknown>;
    }

    let rawItems = row.items_json;
    if (typeof rawItems === 'string') {
      try {
        rawItems = JSON.parse(rawItems) as unknown;
      } catch {
        rawItems = [];
      }
    }
    const items = Array.isArray(rawItems)
      ? rawItems.flatMap((item: unknown) => {
        if (typeof item !== 'object' || item === null) return [];
        const value = item as Record<string, unknown>;
        const quantity = Number(value.quantity);
        const price = Number(value.price);
        const weightGrams = Number(value.weightGrams);
        if (typeof value.name !== 'string' || typeof value.code !== 'string' ||
          !Number.isInteger(quantity) || quantity < 1 ||
          !Number.isFinite(price) || !Number.isFinite(weightGrams)) return [];
        return [{ name: value.name, code: value.code, quantity, price, weightGrams }];
      })
      : [];
    const districtId = Number(address.ghnDistrictId);
    const addressLine = [
      address.addressLine,
      address.ward,
      address.district,
      address.province,
    ].filter((part): part is string => typeof part === 'string' && Boolean(part.trim())).join(', ');

    return {
      orderId: row.order_uuid,
      orderCode: row.order_code,
      shippingFee: Number(row.shipping_fee),
      subtotal: Number(row.subtotal),
      totalAmount: Number(row.total_amount),
      paymentMethod: row.payment_method,
      recipientName: row.shipping_recipient || 'Khách hàng',
      recipientPhone: row.shipping_phone || '',
      addressLine,
      toDistrictId: Number.isInteger(districtId) && districtId > 0 ? districtId : null,
      toWardCode: typeof address.ghnWardCode === 'string' ? address.ghnWardCode : null,
      weightGrams: items.reduce((total, item) => total + item.weightGrams * item.quantity, 0),
      items,
    };
  }

  async createShipment(
    actorUserId: string,
    input: CreateAdminShipmentInput,
    meta: RequestMeta,
    carrierOrder?: { trackingNumber: string; serviceType: string; estimatedDeliveryAt?: string | null },
  ): Promise<AdminShipmentItemDto> {
    const client = await this.pool.connect();
    let hasReleased = false;
    try {
      await client.query('BEGIN');
      await client.query("SET LOCAL lock_timeout = '5s'");

      const actorDbId = await resolveActorBigIntId(client, actorUserId);

      const orderRes = await client.query<{
        order_id: string;
        order_uuid: string;
        order_code: string;
        shipping_fee: string;
        shipping_method: string;
        shipping_recipient: string | null;
        shipping_phone: string | null;
        shipping_address_snapshot: unknown;
        status: string;
        eligible: boolean;
      }>(`
        SELECT
          o.order_id::text,
          o.uuid::text AS order_uuid,
          o.order_code,
          o.shipping_fee::text,
          o.shipping_method,
          o.shipping_recipient,
          o.shipping_phone,
          o.shipping_address_snapshot,
          o.status,
          (
            (o.status IN ('PAID', 'PROCESSING', 'CONFIRMED', 'SHIPPING') AND EXISTS (
              SELECT 1 FROM public.payments p WHERE p.order_id = o.order_id
                AND (p.status = 'SUCCEEDED' OR (p.payment_method = 'COD' AND p.status IN ('PENDING', 'SUCCEEDED')))
            ))
            OR (o.status = 'PENDING_PAYMENT' AND EXISTS (
              SELECT 1 FROM public.payments p WHERE p.order_id = o.order_id
                AND p.payment_method = 'COD' AND p.status = 'PENDING'
            ))
          ) AS eligible
        FROM public.orders o
        WHERE o.uuid::text = $1 OR o.order_id::text = $1
        FOR UPDATE
      `, [input.orderId]);

      const order = orderRes.rows[0];
      if (!order) {
        throw new AppError(404, 'ORDER_NOT_FOUND', 'Không tìm thấy đơn hàng cần tạo vận đơn.');
      }
      if (!order.eligible) {
        throw new AppError(409, 'ORDER_NOT_ELIGIBLE', 'Đơn hàng chưa đủ điều kiện tạo vận đơn.');
      }

      const dupCheck = await client.query<{ shipment_id: string }>(`
        SELECT shipment_id::text FROM public.shipments WHERE order_id = $1::bigint AND status <> 'CANCELLED' LIMIT 1
      `, [order.order_id]);
      if (dupCheck.rows.length > 0) {
        throw new AppError(409, 'SHIPMENT_ALREADY_EXISTS', 'Đơn hàng này đã có vận đơn đang xử lý.');
      }

      const trackingNumber = carrierOrder?.trackingNumber || input.customTrackingNumber ||
        `${input.carrierCode}-${randomUUID().slice(0, 8).toUpperCase()}`;
      const shipmentCode = `SHP-${randomUUID().slice(0, 8).toUpperCase()}`;
      const carrier = input.carrierCode.toUpperCase();
      const serviceType = carrierOrder?.serviceType || input.serviceType || `${carrier} Tiêu chuẩn (Nexus)`;

      const recipient = this.parseRecipient(
        order.shipping_address_snapshot,
        order.shipping_recipient || 'Khách hàng',
        order.shipping_phone || '0901-xxx-xxx'
      );

      const insertRes = await client.query<{ shipment_id: string; uuid: string }>(`
        INSERT INTO public.shipments (
          shipment_code, order_id, carrier_code, service_type,
          tracking_number, shipping_fee, status, order_status_before_shipping,
          recipient_snapshot, estimated_delivery_at, created_at, updated_at
        ) VALUES (
          $1, $2::bigint, $3, $4,
          $5, $6::numeric, 'READY_FOR_PICKUP', $7,
          $8, COALESCE($9::timestamptz, CURRENT_TIMESTAMP + INTERVAL '3 days'), CURRENT_TIMESTAMP, CURRENT_TIMESTAMP
        )
        RETURNING shipment_id::text, uuid::text
      `, [
        shipmentCode,
        order.order_id,
        carrier,
        serviceType,
        trackingNumber,
        order.shipping_fee || '0',
        order.status,
        JSON.stringify(recipient),
        carrierOrder?.estimatedDeliveryAt ?? null,
      ]);

      const newShipment = insertRes.rows[0]!;

      // Insert initial history event
      await client.query(`
        INSERT INTO public.shipment_status_history (
          shipment_id, internal_status, description, location, event_key, occurred_at, created_at
        ) VALUES (
          $1::bigint, 'READY_FOR_PICKUP', 'Quản trị viên đã tạo vận đơn trên hệ thống điều phối.',
          'Kho trung tâm sàn', $2, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP
        )
      `, [newShipment.shipment_id, `ShipmentCreated_${randomUUID()}`]);

      // Update order status if PROCESSING
      await client.query(`
        UPDATE public.orders
        SET status = 'SHIPPING', updated_at = CURRENT_TIMESTAMP
        WHERE order_id = $1::bigint AND status IN ('PENDING_PAYMENT', 'PROCESSING', 'CONFIRMED', 'PAID')
      `, [order.order_id]);

      // Emit Audit Log
      await client.query(`
        INSERT INTO public.audit_logs (
          actor_user_id, action, entity_type, entity_id, new_values, ip_address, user_agent, created_at
        ) VALUES (
          $1::bigint, 'SHIPPING.CREATE_SHIPMENT', 'SHIPMENT', $2, $3, NULLIF($4, ''), $5, CURRENT_TIMESTAMP
        )
      `, [
        actorDbId,
        newShipment.uuid,
        JSON.stringify({
          shipmentCode,
          trackingNumber,
          orderId: order.order_uuid,
          carrier,
          serviceType,
          note: input.note,
        }),
        sanitizeIpForDb(meta.ip),
        meta.userAgent,
      ]);

      // Emit Event Log
      const eventId = randomUUID();
      await client.query(`
        INSERT INTO public.event_logs (
          event_id, event_type, aggregate_type, aggregate_id, operator_user_id,
          message, payload, trace_id, occurred_at
        ) VALUES (
          $1, 'ShipmentCreated', 'SHIPMENT', $2, $3::bigint,
          $4, $5, $6, CURRENT_TIMESTAMP
        )
      `, [
        eventId,
        newShipment.uuid,
        actorDbId,
        `Vận đơn mới ${trackingNumber} đã được khởi tạo bởi Quản trị viên.`,
        JSON.stringify({ trackingNumber, orderCode: order.order_code, carrier }),
        meta.traceId,
      ]);

      await client.query('COMMIT');
      client.release();
      hasReleased = true;

      const detail = await this.getShipmentDetail(newShipment.uuid);
      if (!detail) throw new AppError(500, 'SHIPMENT_CREATION_FAILED', 'Không thể lấy thông tin vận đơn vừa tạo.');
      return detail;
    } catch (err) {
      if (!hasReleased) {
        await client.query('ROLLBACK').catch(() => undefined);
      }
      throw err;
    } finally {
      if (!hasReleased) {
        client.release();
      }
    }
  }

  async updateShipmentStatus(
    actorUserId: string,
    shipmentUuid: string,
    status: string,
    note: string | undefined,
    meta: RequestMeta,
  ): Promise<AdminShipmentItemDto> {
    const client = await this.pool.connect();
    let hasReleased = false;
    try {
      await client.query('BEGIN');
      await client.query("SET LOCAL lock_timeout = '5s'");

      const actorDbId = await resolveActorBigIntId(client, actorUserId);

      const shipRes = await client.query<{
        shipment_id: string;
        uuid: string;
        status: string;
        tracking_number: string;
        order_id: string;
      }>(`
        SELECT shipment_id::text, uuid::text, status, tracking_number, order_id::text
        FROM public.shipments
        WHERE uuid::text = $1 OR shipment_code = $1 OR tracking_number = $1
        FOR UPDATE
      `, [shipmentUuid]);

      const current = shipRes.rows[0];
      if (!current) throw new AppError(404, 'SHIPMENT_NOT_FOUND', 'Không tìm thấy vận đơn cần cập nhật.');

      const oldStatus = current.status;
      const newStatus = status.toUpperCase();

      await client.query(`
        UPDATE public.shipments
        SET status = $2::varchar,
            failure_reason = CASE WHEN $2::varchar = 'FAILED' THEN $3::varchar ELSE failure_reason END,
            delivered_at = CASE WHEN $2::varchar = 'DELIVERED' THEN CURRENT_TIMESTAMP ELSE delivered_at END,
            shipped_at = CASE WHEN $2::varchar = 'IN_TRANSIT' AND shipped_at IS NULL THEN CURRENT_TIMESTAMP ELSE shipped_at END,
            updated_at = CURRENT_TIMESTAMP
        WHERE shipment_id = $1::bigint
      `, [current.shipment_id, newStatus, note || null]);

      // Insert status history
      const desc = note || `Quản trị viên cập nhật trạng thái vận đơn sang ${newStatus}.`;
      await client.query(`
        INSERT INTO public.shipment_status_history (
          shipment_id, internal_status, description, location, event_key, occurred_at, created_at
        ) VALUES (
          $1::bigint, $2, $3, 'Hệ thống vận hành sàn', $4, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP
        )
      `, [current.shipment_id, newStatus, desc, `AdminStatusUpdate_${randomUUID()}`]);

      // If delivered, update order status
      if (newStatus === 'DELIVERED') {
        await client.query(`
          UPDATE public.orders
          SET status = 'DELIVERED', updated_at = CURRENT_TIMESTAMP
          WHERE order_id = $1::bigint
        `, [current.order_id]);
      }

      // Audit Log
      await client.query(`
        INSERT INTO public.audit_logs (
          actor_user_id, action, entity_type, entity_id, old_values, new_values, ip_address, user_agent, created_at
        ) VALUES (
          $1::bigint, 'SHIPPING.UPDATE_STATUS', 'SHIPMENT', $2, $3, $4, NULLIF($5, ''), $6, CURRENT_TIMESTAMP
        )
      `, [
        actorDbId,
        current.uuid,
        JSON.stringify({ status: oldStatus }),
        JSON.stringify({ status: newStatus, note }),
        sanitizeIpForDb(meta.ip),
        meta.userAgent,
      ]);

      // Event Log
      const eventType = newStatus === 'DELIVERED' ? 'ShipmentDelivered' : newStatus === 'FAILED' ? 'ShipmentFailed' : 'ShipmentInTransit';
      await client.query(`
        INSERT INTO public.event_logs (
          event_id, event_type, aggregate_type, aggregate_id, operator_user_id,
          message, payload, trace_id, occurred_at
        ) VALUES (
          $1, $2, 'SHIPMENT', $3, $4::bigint,
          $5, $6, $7, CURRENT_TIMESTAMP
        )
      `, [
        randomUUID(),
        eventType,
        current.uuid,
        actorDbId,
        `Vận đơn ${current.tracking_number} chuyển trạng thái từ ${oldStatus} sang ${newStatus}.`,
        JSON.stringify({ oldStatus, newStatus, note }),
        meta.traceId,
      ]);

      await client.query('COMMIT');
      client.release();
      hasReleased = true;

      const detail = await this.getShipmentDetail(current.uuid);
      if (!detail) throw new AppError(500, 'SHIPMENT_UPDATE_FAILED', 'Không thể tải lại chi tiết vận đơn.');
      return detail;
    } catch (err) {
      if (!hasReleased) {
        await client.query('ROLLBACK').catch(() => undefined);
      }
      throw err;
    } finally {
      if (!hasReleased) {
        client.release();
      }
    }
  }

  async manualOverrideShipment(
    actorUserId: string,
    shipmentUuid: string,
    input: ManualOverrideShipmentInput,
    meta: RequestMeta,
  ): Promise<AdminShipmentItemDto> {
    const client = await this.pool.connect();
    let hasReleased = false;
    try {
      await client.query('BEGIN');
      await client.query("SET LOCAL lock_timeout = '5s'");

      const actorDbId = await resolveActorBigIntId(client, actorUserId);

      const shipRes = await client.query<{
        shipment_id: string;
        uuid: string;
        status: string;
        tracking_number: string;
        order_id: string;
      }>(`
        SELECT shipment_id::text, uuid::text, status, tracking_number, order_id::text
        FROM public.shipments
        WHERE uuid::text = $1 OR shipment_code = $1 OR tracking_number = $1
        FOR UPDATE
      `, [shipmentUuid]);

      const current = shipRes.rows[0];
      if (!current) throw new AppError(404, 'SHIPMENT_NOT_FOUND', 'Không tìm thấy vận đơn để ghi đè thủ công.');

      const oldStatus = current.status;
      const targetStatus = input.status.toUpperCase();
      const location = input.location || 'Admin Control Center (Hà Nội Hub)';
      const description = `[Admin Manual Override] ${input.reason}${input.note ? ` (${input.note})` : ''}`;

      await client.query(`
        UPDATE public.shipments
        SET status = $2::varchar,
            failure_reason = CASE WHEN $2::varchar = 'FAILED' THEN $3::varchar ELSE failure_reason END,
            delivered_at = CASE WHEN $2::varchar = 'DELIVERED' THEN CURRENT_TIMESTAMP ELSE delivered_at END,
            shipped_at = CASE WHEN $2::varchar = 'IN_TRANSIT' AND shipped_at IS NULL THEN CURRENT_TIMESTAMP ELSE shipped_at END,
            updated_at = CURRENT_TIMESTAMP
        WHERE shipment_id = $1::bigint
      `, [current.shipment_id, targetStatus, input.reason]);

      // Insert status history with UUID
      await client.query(`
        INSERT INTO public.shipment_status_history (
          shipment_id, internal_status, description, location, event_key, occurred_at, created_at
        ) VALUES (
          $1::bigint, $2, $3, $4, $5, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP
        )
      `, [
        current.shipment_id,
        targetStatus,
        description,
        location,
        `MANUAL_OVERRIDE_${randomUUID()}`,
      ]);

      // If delivered or cancelled, sync order status
      if (targetStatus === 'DELIVERED') {
        await client.query(`
          UPDATE public.orders
          SET status = 'DELIVERED', updated_at = CURRENT_TIMESTAMP
          WHERE order_id = $1::bigint
        `, [current.order_id]);
      } else if (targetStatus === 'CANCELLED') {
        await client.query(`
          UPDATE public.orders
          SET status = 'CANCELLED', updated_at = CURRENT_TIMESTAMP
          WHERE order_id = $1::bigint AND status NOT IN ('COMPLETED', 'DELIVERED')
        `, [current.order_id]);
      }

      // Record Audit Log (SRS SHIPPING.MANUAL_OVERRIDE)
      await client.query(`
        INSERT INTO public.audit_logs (
          actor_user_id, action, entity_type, entity_id, old_values, new_values, ip_address, user_agent, created_at
        ) VALUES (
          $1::bigint, 'SHIPPING.MANUAL_OVERRIDE', 'SHIPMENT', $2, $3, $4, NULLIF($5, ''), $6, CURRENT_TIMESTAMP
        )
      `, [
        actorDbId,
        current.uuid,
        JSON.stringify({ status: oldStatus }),
        JSON.stringify({
          status: targetStatus,
          overrideReason: input.reason,
          location,
          note: input.note,
        }),
        sanitizeIpForDb(meta.ip),
        meta.userAgent,
      ]);

      // Record Event Log
      await client.query(`
        INSERT INTO public.event_logs (
          event_id, event_type, aggregate_type, aggregate_id, operator_user_id,
          message, payload, trace_id, occurred_at
        ) VALUES (
          $1, 'ShipmentOverrideApplied', 'SHIPMENT', $2, $3::bigint,
          $4, $5, $6, CURRENT_TIMESTAMP
        )
      `, [
        randomUUID(),
        current.uuid,
        actorDbId,
        `Vận đơn ${current.tracking_number} đã được Quản trị viên ghi đè thủ công sang trạng thái ${targetStatus}. Lý do: ${input.reason}`,
        JSON.stringify({ oldStatus, newStatus: targetStatus, reason: input.reason, location }),
        meta.traceId,
      ]);

      await client.query('COMMIT');
      client.release();
      hasReleased = true;

      const detail = await this.getShipmentDetail(current.uuid);
      if (!detail) throw new AppError(500, 'OVERRIDE_FAILED', 'Không thể tải lại vận đơn sau khi ghi đè.');
      return detail;
    } catch (err) {
      if (!hasReleased) {
        await client.query('ROLLBACK').catch(() => undefined);
      }
      throw err;
    } finally {
      if (!hasReleased) {
        client.release();
      }
    }
  }

  async getUserActivity(userId: string): Promise<AdminUserActivityDto> {
    const userRes = await this.pool.query<{ user_id: string; uuid: string }>(
      `SELECT user_id::text, uuid::text
       FROM public.users
       WHERE deleted_at IS NULL AND (uuid::text = $1 OR user_id::text = $1)
       LIMIT 1`,
      [userId],
    );
    const target = userRes.rows[0];
    if (!target) {
      throw new AppError(404, 'USER_NOT_FOUND', 'Không tìm thấy tài khoản người dùng.');
    }

    const [orderStatsRes, ordersRes, auctionStatsRes, auctionsRes, violationsRes] = await Promise.all([
      this.pool.query<{
        total_orders: number;
        completed_orders: number;
        cancelled_orders: number;
      }>(
        `SELECT
           COUNT(*)::int AS total_orders,
           COUNT(*) FILTER (WHERE UPPER(status) IN ('COMPLETED', 'DELIVERED', 'PAID'))::int AS completed_orders,
           COUNT(*) FILTER (WHERE UPPER(status) IN ('CANCELLED', 'REFUNDED', 'FAILED'))::int AS cancelled_orders
         FROM public.orders
         WHERE buyer_id = $1::bigint OR seller_id = $1::bigint`,
        [target.user_id],
      ),
      this.pool.query<{
        order_id: string;
        order_code: string;
        role_in_order: 'BUYER' | 'SELLER';
        counterparty_name: string | null;
        first_item_name: string | null;
        item_count: number;
        total_amount: string;
        status: string;
        payment_status: string | null;
        created_at: Date | string;
      }>(
        `SELECT
           COALESCE(o.uuid::text, o.order_id::text) AS order_id,
           o.order_code,
           CASE WHEN o.seller_id = $1::bigint THEN 'SELLER' ELSE 'BUYER' END AS role_in_order,
           CASE WHEN o.seller_id = $1::bigint THEN bu.full_name ELSE su.full_name END AS counterparty_name,
           (SELECT oi.product_name_snapshot FROM public.order_items oi WHERE oi.order_id = o.order_id ORDER BY oi.order_item_id ASC LIMIT 1) AS first_item_name,
           (SELECT COUNT(*)::int FROM public.order_items oi WHERE oi.order_id = o.order_id) AS item_count,
           o.total_amount::text AS total_amount,
           o.status,
           (SELECT p.status FROM public.payments p WHERE p.order_id = o.order_id ORDER BY (p.status = 'SUCCEEDED') DESC, p.payment_id DESC LIMIT 1) AS payment_status,
           o.created_at
         FROM public.orders o
         LEFT JOIN public.users bu ON bu.user_id = o.buyer_id
         LEFT JOIN public.users su ON su.user_id = o.seller_id
         WHERE o.buyer_id = $1::bigint OR o.seller_id = $1::bigint
         ORDER BY o.created_at DESC, o.order_id DESC
         LIMIT 20`,
        [target.user_id],
      ),
      this.pool.query<{
        total_auctions: number;
        won_auctions: number;
        bids_count: number;
      }>(
        `SELECT
           (
             SELECT COUNT(DISTINCT a.auction_id)::int
             FROM public.auctions a
             WHERE a.seller_id = $1::bigint
                OR a.winner_user_id = $1::bigint
                OR EXISTS (SELECT 1 FROM public.auction_bids b WHERE b.auction_id = a.auction_id AND b.bidder_id = $1::bigint)
           ) AS total_auctions,
           (SELECT COUNT(*)::int FROM public.auctions a WHERE a.winner_user_id = $1::bigint) AS won_auctions,
           (SELECT COUNT(*)::int FROM public.auction_bids b WHERE b.bidder_id = $1::bigint) AS bids_count`,
        [target.user_id],
      ),
      this.pool.query<{
        auction_id: string;
        auction_code: string;
        product_name: string | null;
        role_in_auction: 'SELLER' | 'WINNER' | 'BIDDER';
        current_price: string;
        starting_price: string;
        status: string;
        end_at: Date | string;
        created_at: Date | string;
      }>(
        `SELECT
           COALESCE(a.uuid::text, a.auction_id::text) AS auction_id,
           a.auction_code,
           p.product_name,
           CASE
             WHEN a.seller_id = $1::bigint THEN 'SELLER'
             WHEN a.winner_user_id = $1::bigint THEN 'WINNER'
             ELSE 'BIDDER'
           END AS role_in_auction,
           a.current_price::text AS current_price,
           a.starting_price::text AS starting_price,
           a.status,
           a.end_at,
           a.created_at
         FROM public.auctions a
         LEFT JOIN public.products p ON p.product_id = a.product_id
         WHERE a.seller_id = $1::bigint
            OR a.winner_user_id = $1::bigint
            OR EXISTS (SELECT 1 FROM public.auction_bids b WHERE b.auction_id = a.auction_id AND b.bidder_id = $1::bigint)
         ORDER BY a.created_at DESC, a.auction_id DESC
         LIMIT 20`,
        [target.user_id],
      ),
      this.pool.query<{ violations_count: number }>(
        `SELECT COUNT(*)::int AS violations_count
         FROM public.audit_logs
         WHERE entity_type = 'USER'
           AND (entity_id = $1 OR entity_id = $2)
           AND action = 'REPUTATION.PENALTY.APPLY'`,
        [target.user_id, target.uuid],
      ),
    ]);

    let disputesCount = 0;
    try {
      const dispRes = await this.pool.query<{ cnt: number }>(
        `SELECT COUNT(*)::int AS cnt
         FROM public.order_disputes d
         JOIN public.orders o ON o.order_id = d.order_id
         WHERE o.buyer_id = $1::bigint OR o.seller_id = $1::bigint`,
        [target.user_id],
      );
      disputesCount = dispRes.rows[0]?.cnt ?? 0;
    } catch {
      disputesCount = 0;
    }

    const os = orderStatsRes.rows[0] ?? { total_orders: 0, completed_orders: 0, cancelled_orders: 0 };
    const as = auctionStatsRes.rows[0] ?? { total_auctions: 0, won_auctions: 0, bids_count: 0 };
    const completionRate =
      os.total_orders > 0
        ? Math.round((os.completed_orders / os.total_orders) * 1000) / 10
        : 100;

    const orders: AdminUserOrderSummaryItem[] = ordersRes.rows.map((r) => {
      const extra = Math.max(0, Number(r.item_count ?? 1) - 1);
      const itemsSummary = r.first_item_name
        ? extra > 0
          ? `${r.first_item_name} (+${extra} sản phẩm)`
          : r.first_item_name
        : `Đơn hàng #${r.order_code}`;
      return {
        orderId: r.order_id,
        orderCode: r.order_code,
        roleInOrder: r.role_in_order,
        counterpartyName: r.counterparty_name ?? 'Thành viên NEXUS',
        itemsSummary,
        itemCount: Number(r.item_count ?? 0),
        totalAmount: Number(r.total_amount ?? 0),
        status: r.status,
        paymentStatus: r.payment_status ?? 'UNKNOWN',
        createdAt: utcTimestamp(r.created_at),
      };
    });

    const auctions: AdminUserAuctionSummaryItem[] = auctionsRes.rows.map((r) => ({
      auctionId: r.auction_id,
      auctionCode: r.auction_code,
      productName: r.product_name ?? `Phiên đấu giá #${r.auction_code}`,
      roleInAuction: r.role_in_auction,
      currentPrice: Number(r.current_price ?? 0),
      startingPrice: Number(r.starting_price ?? 0),
      status: r.status,
      endAt: utcTimestamp(r.end_at),
      createdAt: utcTimestamp(r.created_at),
    }));

    return {
      userId: target.uuid,
      summary: {
        totalOrders: os.total_orders,
        completedOrders: os.completed_orders,
        cancelledOrders: os.cancelled_orders,
        completionRate,
        totalAuctions: as.total_auctions,
        wonAuctions: as.won_auctions,
        bidsCount: as.bids_count,
        violationsCount: violationsRes.rows[0]?.violations_count ?? 0,
        disputesCount,
      },
      orders,
      auctions,
    };
  }

  async listReputationHistory(query: {
    search?: string;
    mode?: string;
    page: number;
    pageSize: number;
  }): Promise<AdminReputationHistoryListResponseDto> {
    const summaryRes = await this.pool.query<{
      total_events: number;
      penalty_events: number;
      adjust_events: number;
    }>(
      `SELECT
         COUNT(*)::int AS total_events,
         COUNT(*) FILTER (WHERE action = 'REPUTATION.PENALTY.APPLY')::int AS penalty_events,
         COUNT(*) FILTER (WHERE action = 'USER.REPUTATION.ADJUST')::int AS adjust_events
       FROM public.audit_logs
       WHERE entity_type = 'USER'
         AND action IN ('REPUTATION.PENALTY.APPLY', 'USER.REPUTATION.ADJUST', 'USER.CREATE')`,
    );

    const conditions: string[] = [
      `al.entity_type = 'USER'`,
      `al.action IN ('REPUTATION.PENALTY.APPLY', 'USER.REPUTATION.ADJUST', 'USER.CREATE')`,
    ];
    const params: unknown[] = [];

    if (query.mode && query.mode !== 'ALL') {
      if (query.mode === 'PENALTY') {
        conditions.push(`al.action = 'REPUTATION.PENALTY.APPLY'`);
      } else if (query.mode === 'ADJUST') {
        conditions.push(`al.action = 'USER.REPUTATION.ADJUST'`);
      } else if (query.mode === 'INIT') {
        conditions.push(`al.action = 'USER.CREATE'`);
      }
    }

    if (query.search && query.search.trim()) {
      params.push(`%${query.search.trim().replace(/[\\%_]/g, '\\$&')}%`);
      const idx = params.length;
      conditions.push(`(
        COALESCE(u.full_name, '') ILIKE $${idx} ESCAPE '\\'
        OR COALESCE(u.username, '') ILIKE $${idx} ESCAPE '\\'
        OR COALESCE(u.email, '') ILIKE $${idx} ESCAPE '\\'
        OR COALESCE(al.new_values, '') ILIKE $${idx} ESCAPE '\\'
        OR COALESCE(actor.full_name, '') ILIKE $${idx} ESCAPE '\\'
      )`);
    }

    const whereClause = conditions.join(' AND ');
    const countRes = await this.pool.query<{ total: number }>(
      `SELECT COUNT(*)::int AS total
       FROM public.audit_logs al
       LEFT JOIN public.users u ON (u.user_id::text = al.entity_id OR u.uuid::text = al.entity_id)
       LEFT JOIN public.users actor ON actor.user_id = al.actor_user_id
       WHERE ${whereClause}`,
      params,
    );

    const totalItems = countRes.rows[0]?.total ?? 0;
    const offset = (query.page - 1) * query.pageSize;
    const listParams = [...params, query.pageSize, offset];

    const rowsRes = await this.pool.query<{
      audit_log_id: string;
      action: string;
      old_values: string | null;
      new_values: string | null;
      created_at: Date | string;
      target_uuid: string | null;
      target_full_name: string | null;
      target_username: string | null;
      target_roles: string[] | null;
      actor_name: string | null;
    }>(
      `SELECT
         al.audit_log_id::text,
         al.action,
         al.old_values,
         al.new_values,
         al.created_at,
         COALESCE(u.uuid::text, al.entity_id) AS target_uuid,
         u.full_name AS target_full_name,
         u.username AS target_username,
         COALESCE((
           SELECT array_agg(r.role_code ORDER BY r.role_id)
           FROM public.user_roles ur
           JOIN public.roles r ON r.role_id = ur.role_id AND r.deleted_at IS NULL
           WHERE ur.user_id = u.user_id
         ), ARRAY['BUYER']::varchar[]) AS target_roles,
         actor.full_name AS actor_name
       FROM public.audit_logs al
       LEFT JOIN public.users u ON (u.user_id::text = al.entity_id OR u.uuid::text = al.entity_id)
       LEFT JOIN public.users actor ON actor.user_id = al.actor_user_id
       WHERE ${whereClause}
       ORDER BY al.created_at DESC, al.audit_log_id DESC
       LIMIT $${listParams.length - 1}::int OFFSET $${listParams.length}::int`,
      listParams,
    );

    const items: AdminReputationHistoryEntryDto[] = rowsRes.rows.map((h) => {
      let oldObj: Record<string, unknown> = {};
      let newObj: Record<string, unknown> = {};
      try {
        if (h.old_values) oldObj = JSON.parse(h.old_values) as Record<string, unknown>;
      } catch {
        // ignore
      }
      try {
        if (h.new_values) newObj = JSON.parse(h.new_values) as Record<string, unknown>;
      } catch {
        // ignore
      }

      const roles = Array.isArray(h.target_roles) ? h.target_roles : ['BUYER'];
      const userRole = normalizePrimaryRole(roles);

      if (h.action === 'USER.CREATE') {
        return {
          eventId: `AUD-${h.audit_log_id}`,
          userId: h.target_uuid ?? '',
          userFullName: h.target_full_name ?? 'Thành viên mới',
          username: h.target_username ?? '',
          userRole,
          action: h.action,
          mode: 'INIT',
          eventType: 'Khởi tạo tài khoản thành viên',
          pointsDelta: INITIAL_DEFAULT_REPUTATION,
          oldScore: 0,
          newScore: INITIAL_DEFAULT_REPUTATION,
          reason: 'Điểm uy tín mặc định khi đăng ký tài khoản mới.',
          penaltyCode: null,
          actorName: h.actor_name ?? 'Hệ thống',
          occurredAt: utcTimestamp(h.created_at),
        };
      }

      const oldScore = Number(oldObj.reputationScore ?? INITIAL_DEFAULT_REPUTATION);
      const newScore = Number(newObj.reputationScore ?? oldScore);
      const pointsDelta = Number(newObj.pointsDelta ?? newScore - oldScore);
      const rawReason = String(newObj.reason ?? 'Cập nhật điểm uy tín thành viên.');
      const cleanedReason = rawReason
        .replace(/\s*\((?:SRS|USER\.|REPUTATION\.)[^)]*\)/gi, '')
        .trim();

      return {
        eventId: `AUD-${h.audit_log_id}`,
        userId: h.target_uuid ?? '',
        userFullName: h.target_full_name ?? 'Thành viên NEXUS',
        username: h.target_username ?? '',
        userRole,
        action: h.action,
        mode: h.action === 'REPUTATION.PENALTY.APPLY' ? 'PENALTY' : 'ADJUST',
        eventType:
          h.action === 'REPUTATION.PENALTY.APPLY'
            ? 'Ghi nhận vi phạm quy định mua bán'
            : 'Điều chỉnh điểm uy tín',
        pointsDelta,
        oldScore,
        newScore,
        reason: cleanedReason || 'Cập nhật điểm uy tín thành viên.',
        penaltyCode: newObj.penaltyCode ? String(newObj.penaltyCode) : null,
        actorName: h.actor_name ?? 'Nhân viên hỗ trợ',
        occurredAt: utcTimestamp(h.created_at),
      };
    });

    const s = summaryRes.rows[0] ?? { total_events: 0, penalty_events: 0, adjust_events: 0 };
    return {
      items,
      totalItems,
      page: query.page,
      pageSize: query.pageSize,
      totalPages: totalItems > 0 ? Math.ceil(totalItems / query.pageSize) : 1,
      summary: {
        totalEvents: s.total_events,
        penaltyEvents: s.penalty_events,
        adjustEvents: s.adjust_events,
      },
    };
  }
}
