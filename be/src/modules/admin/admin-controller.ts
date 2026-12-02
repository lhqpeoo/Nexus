
import { z } from 'zod';
import { adminOrderIdDto, adminOrderQueryDto, adminOrderCancelDto } from './admin-order-dto.js';
import type { Request, Response } from 'express';
import { AppError } from '../../shared/errors.js';
import { bearer, meta } from '../user/controllers/auth.controller.js';
import type { AuthService } from '../user/services/auth.service.js';
import {
  adjustAdminUserReputationDto,
  adminAuctionIdDto,
  adminAuctionBidHistoryQueryDto,
  adminDashboardQueryDto,
  adminRoleCodeParamDto,
  adminShipmentListQueryDto,
  adminShipmentUuidParamDto,
  adminUserIdParamDto,
  adminUserListQueryDto,
  assignAdminUserRolesDto,
  changeAdminUserPasswordDto,
  createAdminRoleDto,
  createAdminShipmentDto,
  createAdminUserDto,
  forceStopAuctionDto,
  manualOverrideShipmentDto,
  quoteAdminShipmentDto,
  updateAdminShipmentStatusDto,
  updateAdminRoleDto,
  updateAdminUserDto,
} from './admin-dto.js';
import type { AdminService } from './admin-service.js';
import type { ShippingService } from '../shipping/shipping-service.js';
import type { BuyerAuctionService } from '../auction/buyer-auction-service.js';

export class AdminController {
  constructor(
    private readonly auth: AuthService,
    private readonly service: AdminService,
    private readonly shipping?: ShippingService,
    private readonly buyerAuctions?: BuyerAuctionService,
  ) { }

  private async requireAdminOrSupport(req: Request, requireAdminOnly = false): Promise<string> {
    const identity = await this.auth.authenticate(bearer(req));
    const roles = identity.user.roles;

    if (requireAdminOnly) {
      if (!roles.includes('ADMIN')) {
        throw new AppError(403, 'FORBIDDEN', 'Chức năng này chỉ dành cho Quản trị viên (ADMIN).');
      }
      return identity.user.id;
    }

    if (!roles.includes('ADMIN') && !roles.includes('SUPPORT')) {
      throw new AppError(403, 'FORBIDDEN', 'Bạn không có quyền truy cập phân hệ Quản trị.');
    }

    return identity.user.id;
  }

  private async requirePermission(
    req: Request,
    permission: string,
    adminOnly = true,
  ): Promise<string> {
    const { user } = await this.auth.authenticate(bearer(req));
    const allowedRole = user.roles.includes('ADMIN') || (!adminOnly && user.roles.includes('SUPPORT'));
    if (!allowedRole || !user.permissions.includes(permission)) {
      throw new AppError(403, 'PERMISSION_DENIED', 'Bạn chưa được cấp quyền thực hiện thao tác này.');
    }
    return user.id;
  }

  private async requireStaffForCustomerAction(
    req: Request,
    adminPermission: string,
    supportPermissions: string[],
  ): Promise<{ userId: string; isAdmin: boolean }> {
    const { user } = await this.auth.authenticate(bearer(req));
    const isAdmin = user.roles.includes('ADMIN');
    const isSupport = user.roles.includes('SUPPORT');

    if (isAdmin && user.permissions.includes(adminPermission)) {
      return { userId: user.id, isAdmin: true };
    }
    if (
      isSupport &&
      supportPermissions.some((perm) => user.permissions.includes(perm))
    ) {
      return { userId: user.id, isAdmin: false };
    }
    throw new AppError(403, 'PERMISSION_DENIED', 'Bạn chưa được cấp quyền thực hiện thao tác này.');
  }

  listUsers = async (req: Request, res: Response): Promise<void> => {
    await this.requirePermission(req, 'USER.LIST', false);
    const query = adminUserListQueryDto.parse(req.query);
    const result = await this.service.listUsers(query);
    res.json(result);
  };

  getUserDetail = async (req: Request, res: Response): Promise<void> => {
    await this.requirePermission(req, 'USER.VIEW', false);
    const { userId } = adminUserIdParamDto.parse(req.params);
    const result = await this.service.getUserDetail(userId);
    res.json(result);
  };

  getUserActivity = async (req: Request, res: Response): Promise<void> => {
    await this.requirePermission(req, 'USER.VIEW', false);
    const { userId } = adminUserIdParamDto.parse(req.params);
    const result = await this.service.getUserActivity(userId);
    res.json(result);
  };

  listReputationHistory = async (req: Request, res: Response): Promise<void> => {
    await this.requireStaffForCustomerAction(req, 'USER.LIST', ['USER.LIST', 'USER.VIEW']);
    const search = typeof req.query.search === 'string' ? req.query.search.trim().slice(0, 120) : undefined;
    const modeRaw = typeof req.query.mode === 'string' ? req.query.mode.toUpperCase() : 'ALL';
    const mode = ['ALL', 'PENALTY', 'ADJUST', 'INIT'].includes(modeRaw) ? modeRaw : 'ALL';
    const page = Math.max(1, Number.parseInt(String(req.query.page ?? '1'), 10) || 1);
    const pageSize = Math.min(50, Math.max(1, Number.parseInt(String(req.query.pageSize ?? '20'), 10) || 20));
    const result = await this.service.listReputationHistory({ search, mode, page, pageSize });
    res.json(result);
  };

  createUser = async (req: Request, res: Response): Promise<void> => {
    const actorId = await this.requirePermission(req, 'USER.CREATE');
    const input = createAdminUserDto.parse(req.body);
    const created = await this.service.createUser(actorId, input, meta(req, res));
    res.status(201).json(created);
  };

  updateUser = async (req: Request, res: Response): Promise<void> => {
    const actor = await this.requireStaffForCustomerAction(req, 'USER.UPDATE', ['USER.UPDATE', 'USER.VIEW']);
    const { userId } = adminUserIdParamDto.parse(req.params);
    if (!actor.isAdmin) {
      const target = await this.service.getUserDetail(userId);
      if (target.roles.includes('ADMIN') || target.roles.includes('SUPPORT')) {
        throw new AppError(
          403,
          'SUPPORT_SCOPE_FORBIDDEN',
          'Nhân viên Hỗ trợ chỉ được phép cập nhật thông tin tài khoản Người mua (BUYER) và Người bán (SELLER).',
        );
      }
    }
    const input = updateAdminUserDto.parse(req.body);
    const updated = await this.service.updateUser(actor.userId, userId, input, meta(req, res));
    res.json(updated);
  };

  deleteUser = async (req: Request, res: Response): Promise<void> => {
    const actorId = await this.requirePermission(req, 'USER.DELETE');
    const { userId } = adminUserIdParamDto.parse(req.params);
    await this.service.deleteUser(actorId, userId, meta(req, res));
    res.json({ message: 'Đã xóa mềm tài khoản và thu hồi toàn bộ phiên đăng nhập.' });
  };

  changeUserPassword = async (req: Request, res: Response): Promise<void> => {
    const actorId = await this.requirePermission(req, 'USER.CHANGE_PASSWORD');
    const { userId } = adminUserIdParamDto.parse(req.params);
    const { newPassword } = changeAdminUserPasswordDto.parse(req.body);
    await this.service.changeUserPassword(actorId, userId, newPassword, meta(req, res));
    res.json({ message: 'Đổi mật khẩu cho người dùng thành công.' });
  };

  adjustUserReputation = async (req: Request, res: Response): Promise<void> => {
    const actor = await this.requireStaffForCustomerAction(req, 'USER.REPUTATION.ADJUST', [
      'USER.REPUTATION.ADJUST',
      'REPUTATION.PENALTY.APPLY',
      'USER.UPDATE',
      'USER.VIEW',
    ]);
    const { userId } = adminUserIdParamDto.parse(req.params);
    if (!actor.isAdmin) {
      const target = await this.service.getUserDetail(userId);
      if (target.roles.includes('ADMIN') || target.roles.includes('SUPPORT')) {
        throw new AppError(
          403,
          'SUPPORT_SCOPE_FORBIDDEN',
          'Nhân viên Hỗ trợ chỉ được phép xử lý uy tín cho tài khoản Người mua (BUYER) và Người bán (SELLER).',
        );
      }
    }
    const input = adjustAdminUserReputationDto.parse(req.body);
    const updated = await this.service.adjustUserReputation(actor.userId, userId, input, meta(req, res));
    res.json(updated);
  };

  listRoles = async (req: Request, res: Response): Promise<void> => {
    await this.requirePermission(req, 'ROLE.LIST', false);
    const roles = await this.service.listRoles();
    res.json({ items: roles });
  };

  listPermissions = async (req: Request, res: Response): Promise<void> => {
    await this.requirePermission(req, 'ROLE.VIEW', false);
    const permissions = await this.service.listPermissions();
    res.json({ items: permissions });
  };

  createRole = async (req: Request, res: Response): Promise<void> => {
    const actorId = await this.requirePermission(req, 'ROLE.CREATE');
    const input = createAdminRoleDto.parse(req.body);
    await this.service.createRole(actorId, input, meta(req, res));
    res.status(201).json({ message: 'Đã tạo vai trò.' });
  };

  updateRole = async (req: Request, res: Response): Promise<void> => {
    const actorId = await this.requirePermission(req, 'ROLE.UPDATE');
    const { roleCode } = adminRoleCodeParamDto.parse(req.params);
    const input = updateAdminRoleDto.parse(req.body);
    await this.service.updateRole(actorId, roleCode, input, meta(req, res));
    res.json({ message: 'Đã cập nhật vai trò.' });
  };

  deleteRole = async (req: Request, res: Response): Promise<void> => {
    const actorId = await this.requirePermission(req, 'ROLE.DELETE');
    const { roleCode } = adminRoleCodeParamDto.parse(req.params);
    await this.service.deleteRole(actorId, roleCode, meta(req, res));
    res.json({ message: 'Đã xóa vai trò.' });
  };

  assignUserRoles = async (req: Request, res: Response): Promise<void> => {
    const actorId = await this.requirePermission(req, 'USER.UPDATE');
    const { userId } = adminUserIdParamDto.parse(req.params);
    const { roleCodes } = assignAdminUserRolesDto.parse(req.body);
    const updated = await this.service.assignUserRoles(actorId, userId, roleCodes, meta(req, res));
    res.json(updated);
  };

  private async orderActor(req: Request, permission: string) {
    const { user } = await this.auth.authenticate(bearer(req));
    const allowedRole = user.roles.some(role => ['ADMIN', 'SUPPORT'].includes(role));

    if (!allowedRole || !user.permissions.includes(permission)) {
      throw new AppError(403, 'ORDER_FORBIDDEN', 'Bạn chưa được cấp quyền thao tác đơn hàng này.');
    }

    return user;
  }

  private async auctionActor(
    req: Request,
    permission: string,
    supportAllowed = false,
  ): Promise<{ id: string; roles: string[]; permissions: string[] }> {
    const { user } = await this.auth.authenticate(bearer(req));
    const hasRole = user.roles.includes('ADMIN') ||
      (supportAllowed && user.roles.includes('SUPPORT'));

    if (!hasRole || !user.permissions.includes(permission)) {
      throw new AppError(403, 'AUCTION_FORBIDDEN', 'Bạn chưa được cấp quyền xem hoặc thao tác phiên đấu giá.');
    }

    return user;
  }

  listOrders = async (req: Request, res: Response): Promise<void> => {
    await this.orderActor(req, 'ORDER.LIST');
    res.json(await this.service.listOrders(adminOrderQueryDto.parse(req.query)));
  };

  getOrderDetail = async (req: Request, res: Response): Promise<void> => {
    const user = await this.orderActor(req, 'ORDER.VIEW');
    const orderId = adminOrderIdDto.parse(req.params.orderId);
    res.json(
      await this.service.getOrderDetail(
        orderId,
        user.permissions.includes('ORDER.CANCEL'),
      ),
    );
  };

  cancelOrder = async (req: Request, res: Response): Promise<void> => {
    const user = await this.orderActor(req, 'ORDER.CANCEL');

    if (!user.permissions.includes('ORDER.VIEW')) {
      throw new AppError(403, 'ORDER_FORBIDDEN', 'Bạn chưa được cấp quyền xem đơn hàng.');
    }

    const orderId = adminOrderIdDto.parse(req.params.orderId);
    res.json(
      await this.service.cancelOrder(
        user.id,
        orderId,
        adminOrderCancelDto.parse(req.body),
        meta(req, res).traceId,
        user.roles.includes('ADMIN') ? 'Admin' : 'Support',
      ),
    );
  };

  orderReceipt = async (req: Request, res: Response) => {
    await this.orderActor(req, 'ORDER.VIEW');
    res.json(await this.service.orderReceipt(adminOrderIdDto.parse(req.params.orderId)));
  };

  receiptDocument = async (req: Request, res: Response) => {
    const { user } = await this.auth.authenticate(bearer(req));
    res.json(await this.service.receiptDocument(z.uuid().parse(req.params.receiptId), user));
  };

  listAuctions = async (req: Request, res: Response): Promise<void> => {
    await this.auctionActor(req, 'AUCTION.LIST', true);

    const page = Math.max(1, Number(req.query.page ?? 1) || 1);
    const pageSize = Math.min(100, Math.max(1, Number(req.query.pageSize ?? 20) || 20));
    const search = typeof req.query.search === 'string' ? req.query.search : undefined;
    const status = typeof req.query.status === 'string' ? req.query.status : undefined;

    const auctions = await this.service.listAuctions({ search, status, page, pageSize });
    res.json(auctions);
  };

  getAuctionDetail = async (req: Request, res: Response): Promise<void> => {
    const actor = await this.auctionActor(req, 'AUCTION.VIEW', true);
    const auctionId = adminAuctionIdDto.parse(req.params.auctionId ?? '');
    const detail = await this.service.getAuctionDetail(auctionId);
    if (actor.roles.includes('SUPPORT') && !actor.roles.includes('ADMIN')) {
      const { recent_bids: _recentBids, ...supportDetail } = detail;
      res.json({ ...supportDetail, recent_bids: [] });
      return;
    }
    res.json({
      ...detail,
      can_end_early: Boolean(this.buyerAuctions?.demoSettlementEnabled && actor.permissions.includes('AUCTION.ADMIN_CANCEL')
        && detail.status === 'ACTIVE' && Date.parse(detail.start_at) < Date.now()),
    });
  };

  listAuctionBidHistory = async (req: Request, res: Response): Promise<void> => {
    await this.auctionActor(req, 'AUCTION.VIEW_BID_HISTORY', true);
    const auctionId = adminAuctionIdDto.parse(req.params.auctionId ?? '');
    const query = adminAuctionBidHistoryQueryDto.parse(req.query);
    res.json(await this.service.listAuctionBidHistory(auctionId, query.page, query.pageSize));
  };

  cancelAuction = async (req: Request, res: Response): Promise<void> => {
    const { id: actorId } = await this.auctionActor(req, 'AUCTION.ADMIN_CANCEL');
    const auctionId = adminAuctionIdDto.parse(req.params.auctionId ?? '');
    await this.service.cancelAuction(actorId, auctionId, meta(req, res));
    res.json({ message: 'Đã hủy phiên đấu giá thành công.' });
  };

  endAuctionEarly = async (req: Request, res: Response): Promise<void> => {
    const { id: actorId } = await this.auctionActor(req, 'AUCTION.ADMIN_CANCEL');
    if (!this.buyerAuctions?.demoSettlementEnabled) {
      throw new AppError(403, 'AUCTION_DEMO_DISABLED', 'Chỉ có thể kết thúc phiên sớm trong môi trường DEV.');
    }
    const auctionId = z.uuid().parse(req.params.auctionId);
    await this.buyerAuctions.endEarly(auctionId, actorId, meta(req, res));
    res.json(await this.service.getAuctionDetail(auctionId));
  };

  listAuditLogs = async (req: Request, res: Response): Promise<void> => {
    // SRS §5.8 & RBAC: AUDIT_LOG.VIEW chỉ dành cho ADMIN (không phải Support)
    await this.requirePermission(req, 'AUDIT_LOG.VIEW', true);

    const page = Math.max(1, Number(req.query.page ?? 1) || 1);
    const pageSize = Math.min(100, Math.max(1, Number(req.query.pageSize ?? 15) || 15));
    const result = await this.service.listAuditLogs({
      search: typeof req.query.search === 'string' ? req.query.search : undefined,
      module: typeof req.query.module === 'string' ? req.query.module : undefined,
      sensitivity: typeof req.query.sensitivity === 'string' ? req.query.sensitivity : undefined,
      outcome: typeof req.query.outcome === 'string' ? req.query.outcome : undefined,
      timeRange: typeof req.query.timeRange === 'string' ? req.query.timeRange : undefined,
      page,
      pageSize,
    });

    res.json(result);
  };

  listEventLogs = async (req: Request, res: Response): Promise<void> => {
    await this.requirePermission(req, 'EVENT_LOG.VIEW', false);

    const page = Math.max(1, Number(req.query.page ?? 1) || 1);
    const pageSize = Math.min(100, Math.max(1, Number(req.query.pageSize ?? 15) || 15));
    const sortBy = typeof req.query.sortBy === 'string' && ['time', 'action', 'operator', 'id'].includes(req.query.sortBy)
      ? (req.query.sortBy as 'time' | 'action' | 'operator' | 'id')
      : undefined;
    const sortOrder = typeof req.query.sortOrder === 'string' && ['asc', 'desc'].includes(req.query.sortOrder.toLowerCase())
      ? (req.query.sortOrder.toLowerCase() as 'asc' | 'desc')
      : undefined;

    const result = await this.service.listEventLogs({
      search: typeof req.query.search === 'string' ? req.query.search : undefined,
      type: typeof req.query.type === 'string' ? req.query.type : undefined,
      severity: typeof req.query.severity === 'string' ? req.query.severity : undefined,
      service: typeof req.query.service === 'string' ? req.query.service : undefined,
      correlationId: typeof req.query.correlationId === 'string' ? req.query.correlationId : undefined,
      sortBy,
      sortOrder,
      page,
      pageSize,
    });

    res.json(result);
  };

  getEventLogDetail = async (req: Request, res: Response): Promise<void> => {
    await this.requirePermission(req, 'EVENT_LOG.VIEW', false);

    const eventLogId = req.params.eventLogId as string;
    if (!eventLogId || !eventLogId.trim()) {
      throw new AppError(400, 'VALIDATION_ERROR', 'Mã nhật ký sự kiện không hợp lệ.');
    }

    const result = await this.service.getEventLogDetail(eventLogId);
    if (!result) {
      throw new AppError(404, 'EVENT_LOG_NOT_FOUND', 'Không tìm thấy nhật ký sự kiện hoặc bản ghi đã bị xóa.');
    }

    res.json(result);
  };

  getDashboard = async (req: Request, res: Response): Promise<void> => {
    await this.requireAdminOrSupport(req);
    const { timeRange } = adminDashboardQueryDto.parse(req.query);
    const result = await this.service.getDashboard(timeRange);

    res.json({
      statusCode: 200,
      message: 'Success',
      data: result,
      timestamp: new Date().toISOString(),
      traceId: res.locals.traceId,
    });
  };

  // =========================================================================
  // SHIPPING ORCHESTRATION & LOGISTICS (ROLE ADMIN - SRS 3.6.2 & RBAC)
  // =========================================================================

  getShippingStats = async (req: Request, res: Response): Promise<void> => {
    await this.requirePermission(req, 'SHIPPING.VIEW_SHIPMENT', false);
    const stats = await this.service.getShippingStats();
    res.json(stats);
  };

  listShipments = async (req: Request, res: Response): Promise<void> => {
    await this.requirePermission(req, 'SHIPPING.VIEW_SHIPMENT', false);
    const query = adminShipmentListQueryDto.parse(req.query);
    const result = await this.service.listShipments(query);
    if (this.shipping && result.items.length) {
      await this.shipping.autoSyncGhnShipmentsForStaff(result.items.map(item => item.id));
      res.json(await this.service.listShipments(query));
      return;
    }
    res.json(result);
  };

  getShipmentDetail = async (req: Request, res: Response): Promise<void> => {
    await this.requirePermission(req, 'SHIPPING.VIEW_SHIPMENT', false);
    const { shipmentUuid } = adminShipmentUuidParamDto.parse(req.params);
    await this.shipping?.autoSyncGhnShipmentForStaff(shipmentUuid);
    const detail = await this.service.getShipmentDetail(shipmentUuid);
    if (!detail) throw new AppError(404, 'SHIPMENT_NOT_FOUND', 'Không tìm thấy vận đơn.');
    res.json(detail);
  };

  listEligibleOrders = async (req: Request, res: Response): Promise<void> => {
    await this.requirePermission(req, 'SHIPPING.CREATE_SHIPMENT');
    const orders = await this.service.listEligibleOrders();
    res.json(orders);
  };

  createShipment = async (req: Request, res: Response): Promise<void> => {
    const actorUserId = await this.requirePermission(req, 'SHIPPING.CREATE_SHIPMENT');
    const input = createAdminShipmentDto.parse(req.body);
    const created = await this.service.createShipment(actorUserId, input, meta(req, res));
    res.status(201).json(created);
  };

  updateShipmentStatus = async (req: Request, res: Response): Promise<void> => {
    const actorUserId = await this.requirePermission(req, 'SHIPPING.UPDATE_STATUS', false);
    const { shipmentUuid } = adminShipmentUuidParamDto.parse(req.params);
    const input = updateAdminShipmentStatusDto.parse(req.body);
    const updated = await this.service.updateShipmentStatus(
      actorUserId,
      shipmentUuid,
      input.status,
      input.note,
      meta(req, res),
    );
    res.json(updated);
  };

  syncGhnShipment = async (req: Request, res: Response): Promise<void> => {
    await this.requirePermission(req, 'SHIPPING.UPDATE_STATUS', false);
    if (!this.shipping) throw new AppError(503, 'SHIPPING_SERVICE_UNAVAILABLE', 'Dịch vụ vận chuyển chưa sẵn sàng.');
    const { shipmentUuid } = adminShipmentUuidParamDto.parse(req.params);
    await this.shipping.syncGhnShipmentForStaff(shipmentUuid);
    const updated = await this.service.getShipmentDetail(shipmentUuid);
    if (!updated) throw new AppError(404, 'SHIPMENT_NOT_FOUND', 'Không tìm thấy vận đơn.');
    res.json(updated);
  };

  manualOverrideShipment = async (req: Request, res: Response): Promise<void> => {
    const actorUserId = await this.requirePermission(req, 'SHIPPING.MANUAL_OVERRIDE', false);
    const { shipmentUuid } = adminShipmentUuidParamDto.parse(req.params);
    const input = manualOverrideShipmentDto.parse(req.body);
    const overridden = await this.service.manualOverrideShipment(
      actorUserId,
      shipmentUuid,
      input,
      meta(req, res),
    );
    res.json(overridden);
  };

  quoteShipment = async (req: Request, res: Response): Promise<void> => {
    await this.requirePermission(req, 'SHIPPING.QUOTE', false);
    const input = quoteAdminShipmentDto.parse(req.body);
    res.json(await this.service.quoteShipment(input));
  };

  exportShipments = async (req: Request, res: Response): Promise<void> => {
    await this.requirePermission(req, 'SHIPPING.VIEW_SHIPMENT', false);
    const query = adminShipmentListQueryDto.parse(req.query);
    // Fetch up to 1000 records for CSV export
    const result = await this.service.listShipments({ ...query, page: 1, pageSize: 1000 });

    const escapeCsv = (val: unknown) => {
      const str = String(val ?? '').replace(/"/g, '""');
      return `"${str}"`;
    };

    const headers = [
      'Mã vận đơn',
      'Mã tracking',
      'Mã đơn hàng',
      'Người gửi',
      'Khu vực gửi',
      'Người nhận',
      'Số điện thoại nhận',
      'Địa chỉ nhận',
      'Đơn vị vận chuyển',
      'Gói dịch vụ',
      'Khối lượng',
      'Cước phí (VNĐ)',
      'Trạng thái',
      'Lý do thất bại (nếu có)',
      'Ngày tạo',
    ];

    const rows = result.items.map((item) => [
      escapeCsv(item.shipmentCode),
      escapeCsv(item.trackingCode),
      escapeCsv(item.orderCode),
      escapeCsv(item.senderName),
      escapeCsv(item.senderLocation),
      escapeCsv(item.recipientName),
      escapeCsv(item.recipientPhone),
      escapeCsv(item.recipientAddress),
      escapeCsv(item.carrier),
      escapeCsv(item.serviceType),
      escapeCsv(item.weight),
      escapeCsv(item.shippingFee),
      escapeCsv(item.rawStatus),
      escapeCsv(item.failureReason || ''),
      escapeCsv(item.createdAt),
    ]);

    const csvContent = '\uFEFF' + [headers.join(','), ...rows.map((r) => r.join(','))].join('\r\n');

    const dateStr = new Date().toISOString().slice(0, 10);
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="nexus-van-chuyen-${dateStr}.csv"`);
    res.send(csvContent);
  };
}
