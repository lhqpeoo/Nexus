import { and, asc, desc, eq, isNull, sql } from 'drizzle-orm';
import { randomUUID } from 'node:crypto';
import { compare } from 'bcryptjs';
import type pg from 'pg';
import { createOrm, type OrmDatabase } from '../../db/orm.js';
import {
  auctions,
  auctionStatusHistory,
  auditLogs,
  eventLogs,
  integrationOutbox,
  permissions,
  refreshTokens,
  reputationSummaries,
  rolePermissions,
  roles,
  userAddresses,
  userRoles,
  users,
  userSessions,
} from '../../db/schema.js';
import { AppError } from '../../shared/errors.js';
import type { RequestMeta } from '../user/types/auth.js';
import {
  computeTrustLevel,
  INITIAL_DEFAULT_REPUTATION,
  MIN_REPUTATION_TO_BID,
  MIN_REPUTATION_TO_SELL,
  PgAdminRepository,
} from './admin-repository.js';
import type {
  AdjustAdminUserReputationInput,
  AdminAuctionDetailDto,
  AdminAuctionBidHistoryResponseDto,
  AdminAuctionListResponseDto,
  AdminAuditLogListResponseDto,
  AdminDashboardResponseDto,
  AdminEventLogListResponseDto,
  AdminOrderListResponseDto,
  AdminPermissionDto,
  AdminRepository,
  AdminRoleSummaryDto,
  AdminShippingStatsDto,
  AdminShipmentListQuery,
  AdminShipmentListResponseDto,
  AdminShipmentItemDto,
  AdminEligibleOrderDto,
  AdminShippingQuoteContext,
  CreateAdminShipmentInput,
  CreateAdminRoleInput,
  ManualOverrideShipmentInput,
  AdminUserDetailDto,
  AdminUserListQuery,
  AdminUserListResponseDto,
  CreateAdminUserInput,
  UpdateAdminUserInput,
  UpdateAdminRoleInput,
} from './admin-types.js';

export class DrizzleAdminRepository implements AdminRepository {
  private readonly orm: OrmDatabase;
  private readonly pgDelegate: PgAdminRepository;

  constructor(private readonly pool: pg.Pool) {
    this.orm = createOrm(pool);
    this.pgDelegate = new PgAdminRepository(pool);
  }

  async listUsers(query: AdminUserListQuery): Promise<AdminUserListResponseDto> {
    return this.pgDelegate.listUsers(query);
  }

  async getUserDetail(userId: string): Promise<AdminUserDetailDto> {
    return this.pgDelegate.getUserDetail(userId);
  }

  async createUser(
    actorUserId: string,
    input: CreateAdminUserInput,
    passwordHash: string,
    meta: RequestMeta,
  ): Promise<AdminUserDetailDto> {
    return this.pgDelegate.createUser(actorUserId, input, passwordHash, meta);
  }

  async updateUser(
    actorUserId: string,
    targetUserId: string,
    input: UpdateAdminUserInput,
    meta: RequestMeta,
  ): Promise<AdminUserDetailDto> {
    return this.pgDelegate.updateUser(actorUserId, targetUserId, input, meta);
  }

  async deleteUser(actorUserId: string, targetUserId: string, meta: RequestMeta): Promise<void> {
    return this.pgDelegate.deleteUser(actorUserId, targetUserId, meta);
  }

  async changeUserPassword(
    actorUserId: string,
    targetUserId: string,
    newPasswordHash: string,
    newPlainPassword: string,
    meta: RequestMeta,
  ): Promise<void> {
    return this.pgDelegate.changeUserPassword(
      actorUserId,
      targetUserId,
      newPasswordHash,
      newPlainPassword,
      meta,
    );
  }

  async adjustUserReputation(
    actorUserId: string,
    targetUserId: string,
    input: AdjustAdminUserReputationInput,
    meta: RequestMeta,
  ): Promise<AdminUserDetailDto> {
    return this.pgDelegate.adjustUserReputation(actorUserId, targetUserId, input, meta);
  }

  async listRoles(): Promise<AdminRoleSummaryDto[]> {
    const roleRows = await this.orm
      .select({
        roleId: sql<string>`${roles.roleId}::text`,
        roleCode: roles.roleCode,
        roleName: roles.roleName,
        description: roles.description,
        userCount: sql<number>`(
          SELECT COUNT(*)::int
          FROM public.user_roles ur
          JOIN public.users u ON u.user_id = ur.user_id AND u.deleted_at IS NULL
          WHERE ur.role_id = ${roles.roleId}
        )`,
      })
      .from(roles)
      .where(isNull(roles.deletedAt))
      .orderBy(sql`lower(${roles.roleName})`, asc(roles.roleCode));

    const permRows = await this.orm
      .select({
        roleId: sql<string>`${rolePermissions.roleId}::text`,
        permissionCode: permissions.permissionCode,
        permissionName: permissions.permissionName,
        moduleName: permissions.moduleName,
        description: permissions.description,
      })
      .from(rolePermissions)
      .innerJoin(permissions, eq(permissions.permissionId, rolePermissions.permissionId))
      .orderBy(asc(permissions.permissionCode));

    const permsByRole = new Map<string, AdminRoleSummaryDto['permissions']>();
    for (const p of permRows) {
      const list = permsByRole.get(p.roleId) ?? [];
      list.push({
        permissionCode: p.permissionCode,
        permissionName: p.permissionName,
        moduleName: p.moduleName ?? 'System',
        description: p.description ?? '',
      });
      permsByRole.set(p.roleId, list);
    }

    return roleRows.map((r) => ({
      roleCode: r.roleCode,
      roleName: r.roleName,
      description: r.description ?? '',
      userCount: r.userCount,
      permissions: permsByRole.get(r.roleId) ?? [],
    }));
  }

  async listPermissions(): Promise<AdminPermissionDto[]> {
    return this.pgDelegate.listPermissions();
  }

  async createRole(
    actorUserId: string,
    input: CreateAdminRoleInput,
    meta: RequestMeta,
  ): Promise<void> {
    return this.pgDelegate.createRole(actorUserId, input, meta);
  }

  async updateRole(
    actorUserId: string,
    roleCode: string,
    input: UpdateAdminRoleInput,
    meta: RequestMeta,
  ): Promise<void> {
    return this.pgDelegate.updateRole(actorUserId, roleCode, input, meta);
  }

  async deleteRole(actorUserId: string, roleCode: string, meta: RequestMeta): Promise<void> {
    return this.pgDelegate.deleteRole(actorUserId, roleCode, meta);
  }

  async assignUserRoles(
    actorUserId: string,
    targetUserId: string,
    roleCodes: string[],
    meta: RequestMeta,
  ): Promise<AdminUserDetailDto> {
    return this.pgDelegate.assignUserRoles(actorUserId, targetUserId, roleCodes, meta);
  }

  async listOrders(query: {
    search?: string;
    status?: string;
    page: number;
    pageSize: number;
  }): Promise<AdminOrderListResponseDto> {
    return this.pgDelegate.listOrders(query);
  }

  async listAuctions(query: {
    search?: string;
    status?: string;
    page: number;
    pageSize: number;
  }): Promise<AdminAuctionListResponseDto> {
    return this.pgDelegate.listAuctions(query);
  }

  async getAuctionDetail(auctionId: string): Promise<AdminAuctionDetailDto> {
    return this.pgDelegate.getAuctionDetail(auctionId);
  }

  async listAuctionBidHistory(
    auctionId: string,
    page: number,
    pageSize: number,
  ): Promise<AdminAuctionBidHistoryResponseDto> {
    return this.pgDelegate.listAuctionBidHistory(auctionId, page, pageSize);
  }

  async cancelAuction(
    actorUserId: string,
    auctionId: string,
    meta: RequestMeta,
  ): Promise<void> {
    const client = await this.pool.connect();
    try {
      const txOrm = createOrm(client);
      await client.query('BEGIN');
      await client.query("SET LOCAL lock_timeout = '3s'");

      const existingRows = await txOrm
        .select({
          auctionId: sql<string>`${auctions.auctionId}::text`,
          uuid: sql<string>`${auctions.uuid}::text`,
          auctionCode: auctions.auctionCode,
          status: auctions.status,
        })
        .from(auctions)
        .where(
          sql`(${auctions.uuid}::text = ${auctionId} OR ${auctions.auctionId}::text = ${auctionId})`,
        )
        .for('update');

      const auction = existingRows[0];
      if (!auction) {
        throw new AppError(404, 'AUCTION_NOT_FOUND', 'Không tìm thấy phiên đấu giá.');
      }

      const occurredAt = new Date().toISOString();
      const payload = JSON.stringify({
        auctionId: auction.uuid,
        auctionCode: auction.auctionCode,
        oldStatus: auction.status,
        newStatus: 'CANCELLED',
        cancelledAt: occurredAt,
        cancelledBy: actorUserId,
      });

      await txOrm
        .update(auctions)
        .set({
          status: 'CANCELLED',
          cancelledBy: actorUserId,
          updatedAt: sql`CURRENT_TIMESTAMP`,
          rowVersion: sql`${auctions.rowVersion} + 1`,
        })
        .where(eq(auctions.auctionId, auction.auctionId));

      await txOrm.insert(auctionStatusHistory).values({
        auctionId: auction.auctionId,
        oldStatus: auction.status,
        newStatus: 'CANCELLED',
        changedBy: actorUserId,
      });

      await txOrm.insert(auditLogs).values({
        actorUserId,
        action: 'AUCTION.ADMIN_CANCEL',
        entityType: 'AUCTION',
        entityId: auction.auctionId,
        oldValues: JSON.stringify({ status: auction.status }),
        newValues: payload,
        ipAddress: meta.ip,
        userAgent: meta.userAgent,
      });

      const eventId = randomUUID();
      await txOrm.insert(eventLogs).values({
        eventId,
        eventType: 'AuctionCancelled',
        aggregateType: 'AUCTION',
        aggregateId: auction.uuid,
        operatorUserId: actorUserId,
        message: `Admin đã hủy phiên đấu giá ${auction.auctionCode}.`,
        payload,
        traceId: meta.traceId,
        occurredAt: sql`CURRENT_TIMESTAMP`,
      });

      await txOrm.insert(integrationOutbox).values({
        eventId,
        eventType: 'AuctionCancelled',
        aggregateType: 'AUCTION',
        aggregateId: auction.uuid,
        payload,
        correlationId: meta.traceId,
      });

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
    return this.pgDelegate.listAuditLogs(query);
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
    return this.pgDelegate.listEventLogs(query);
  }

  async getEventLogDetail(eventLogId: string) {
    return this.pgDelegate.getEventLogDetail(eventLogId);
  }

  async getDashboard(timeRange: string): Promise<AdminDashboardResponseDto> {
    return this.pgDelegate.getDashboard(timeRange);
  }

  async getShippingStats(): Promise<AdminShippingStatsDto> {
    return this.pgDelegate.getShippingStats();
  }

  async listShipments(query: AdminShipmentListQuery): Promise<AdminShipmentListResponseDto> {
    return this.pgDelegate.listShipments(query);
  }

  async getShipmentDetail(shipmentUuid: string): Promise<AdminShipmentItemDto | null> {
    return this.pgDelegate.getShipmentDetail(shipmentUuid);
  }

  async listEligibleOrders(): Promise<AdminEligibleOrderDto[]> {
    return this.pgDelegate.listEligibleOrders();
  }

  async getShippingQuoteContext(orderId: string): Promise<AdminShippingQuoteContext | null> {
    return this.pgDelegate.getShippingQuoteContext(orderId);
  }

  async createShipment(
    actorUserId: string,
    input: CreateAdminShipmentInput,
    meta: RequestMeta,
    carrierOrder?: { trackingNumber: string; serviceType: string; estimatedDeliveryAt?: string | null },
  ): Promise<AdminShipmentItemDto> {
    return this.pgDelegate.createShipment(actorUserId, input, meta, carrierOrder);
  }

  async updateShipmentStatus(
    actorUserId: string,
    shipmentUuid: string,
    status: string,
    note: string | undefined,
    meta: RequestMeta,
  ): Promise<AdminShipmentItemDto> {
    return this.pgDelegate.updateShipmentStatus(actorUserId, shipmentUuid, status, note, meta);
  }

  async manualOverrideShipment(
    actorUserId: string,
    shipmentUuid: string,
    input: ManualOverrideShipmentInput,
    meta: RequestMeta,
  ): Promise<AdminShipmentItemDto> {
    return this.pgDelegate.manualOverrideShipment(actorUserId, shipmentUuid, input, meta);
  }

  async getUserActivity(userId: string) {
    return this.pgDelegate.getUserActivity(userId);
  }

  async listReputationHistory(query: {
    search?: string;
    mode?: string;
    page: number;
    pageSize: number;
  }) {
    return this.pgDelegate.listReputationHistory(query);
  }
}
