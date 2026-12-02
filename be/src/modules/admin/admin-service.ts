import type { OrderReceiptService } from '../commerce/order-receipt-service.js';
import type { AdminOrderService } from './admin-order-service.js';
import type { AdminOrderQuery } from './admin-order-types.js';
import { AppError } from '../../shared/errors.js';
import type { GhnClient } from '../shipping/ghn-client.js';
import { ghnStatusToShipmentStatus } from '../shipping/shipping-types.js';
import type { quoteAdminShipmentDto } from './admin-dto.js';
import type { z } from 'zod';
import { hash } from 'bcryptjs';
import type { RequestMeta } from '../user/types/auth.js';
import type {
  AdjustAdminUserReputationInput,
  AdminAuctionDetailDto,
  AdminAuctionBidHistoryResponseDto,
  AdminAuctionListResponseDto,
  AdminAuditLogListResponseDto,
  AdminDashboardResponseDto,
  AdminEventLogItemDto,
  AdminEventLogListResponseDto,
  AdminOrderListResponseDto,
  AdminPermissionDto,
  AdminRealtimePublisher,
  AdminRepository,
  AdminRoleSummaryDto,
  AdminShippingStatsDto,
  AdminShipmentListQuery,
  AdminShipmentListResponseDto,
  AdminShipmentItemDto,
  AdminEligibleOrderDto,
  CreateAdminShipmentInput,
  ManualOverrideShipmentInput,
  AdminUserDetailDto,
  AdminUserListQuery,
  AdminUserListResponseDto,
  CreateAdminUserInput,
  CreateAdminRoleInput,
  UpdateAdminUserInput,
  UpdateAdminRoleInput,
} from './admin-types.js';

function isMockGhnTrackingNumber(trackingNumber: string) {
  return /^NX-MVP-[A-F0-9]{12}$/i.test(trackingNumber) ||
    /^GHN-[A-F0-9]{8}$/i.test(trackingNumber);
}

export class AdminService {
  private realtimePublisher?: AdminRealtimePublisher;

  constructor(private readonly repository: AdminRepository, private readonly orders?: AdminOrderService,
    private readonly receipts?: OrderReceiptService, private readonly ghnClient?: GhnClient) {}

  setRealtimePublisher(publisher: AdminRealtimePublisher): void {
    this.realtimePublisher = publisher;
  }

  async listUsers(query: AdminUserListQuery): Promise<AdminUserListResponseDto> {
    return this.repository.listUsers(query);
  }

  async getUserDetail(userId: string): Promise<AdminUserDetailDto> {
    return this.repository.getUserDetail(userId);
  }

  async getUserActivity(userId: string) {
    return this.repository.getUserActivity(userId);
  }

  async listReputationHistory(query: {
    search?: string;
    mode?: string;
    page: number;
    pageSize: number;
  }) {
    return this.repository.listReputationHistory(query);
  }

  async createUser(
    actorUserId: string,
    input: CreateAdminUserInput,
    meta: RequestMeta,
  ): Promise<AdminUserDetailDto> {
    const passwordHash = await hash(input.password, 12);
    const created = await this.repository.createUser(actorUserId, input, passwordHash, meta);
    this.realtimePublisher?.publishUpdate(
      ['users', 'reputation', 'roles', 'dashboard', 'audit_logs', 'event_logs'],
      `Tài khoản mới ${created.username} (${created.primaryRole}) đã được tạo với điểm uy tín ${created.reputationScore}/100.`,
    );
    return created;
  }

  async updateUser(
    actorUserId: string,
    targetUserId: string,
    input: UpdateAdminUserInput,
    meta: RequestMeta,
  ): Promise<AdminUserDetailDto> {
    const updated = await this.repository.updateUser(actorUserId, targetUserId, input, meta);
    this.realtimePublisher?.publishUpdate(
      ['users', 'roles', 'dashboard', 'audit_logs', 'event_logs'],
      `Đã cập nhật thông tin tài khoản ${updated.fullName}.`,
    );
    return updated;
  }

  async deleteUser(actorUserId: string, targetUserId: string, meta: RequestMeta): Promise<void> {
    await this.repository.deleteUser(actorUserId, targetUserId, meta);
    this.realtimePublisher?.publishUpdate(
      ['users', 'reputation', 'roles', 'dashboard', 'audit_logs', 'event_logs'],
      'Đã xóa mềm tài khoản và thu hồi các phiên đăng nhập.',
    );
  }

  async changeUserPassword(
    actorUserId: string,
    targetUserId: string,
    newPassword: string,
    meta: RequestMeta,
  ): Promise<void> {
    const newPasswordHash = await hash(newPassword, 12);
    await this.repository.changeUserPassword(
      actorUserId,
      targetUserId,
      newPasswordHash,
      newPassword,
      meta,
    );
    this.realtimePublisher?.publishUpdate(
      ['users', 'audit_logs', 'event_logs'],
      'Đã đổi mật khẩu bảo mật cho tài khoản người dùng.',
    );
  }

  async adjustUserReputation(
    actorUserId: string,
    targetUserId: string,
    input: AdjustAdminUserReputationInput,
    meta: RequestMeta,
  ): Promise<AdminUserDetailDto> {
    const updated = await this.repository.adjustUserReputation(
      actorUserId,
      targetUserId,
      input,
      meta,
    );
    this.realtimePublisher?.publishUpdate(
      ['users', 'reputation', 'dashboard', 'audit_logs', 'event_logs'],
      `Điểm uy tín của ${updated.fullName} đã cập nhật thành ${updated.reputationScore}/100 (${updated.trustLevel}).`,
    );
    return updated;
  }

  async listRoles(): Promise<AdminRoleSummaryDto[]> {
    return this.repository.listRoles();
  }

  async listPermissions(): Promise<AdminPermissionDto[]> {
    return this.repository.listPermissions();
  }

  async createRole(actorUserId: string, input: CreateAdminRoleInput, meta: RequestMeta): Promise<void> {
    await this.repository.createRole(actorUserId, input, meta);
    this.realtimePublisher?.publishUpdate(
      ['roles', 'audit_logs', 'event_logs'],
      `Vai trò ${input.roleCode} đã được tạo.`,
    );
  }

  async updateRole(
    actorUserId: string,
    roleCode: string,
    input: UpdateAdminRoleInput,
    meta: RequestMeta,
  ): Promise<void> {
    await this.repository.updateRole(actorUserId, roleCode, input, meta);
    this.realtimePublisher?.publishUpdate(
      ['roles', 'audit_logs', 'event_logs'],
      `Vai trò ${roleCode} đã được cập nhật.`,
    );
  }

  async deleteRole(actorUserId: string, roleCode: string, meta: RequestMeta): Promise<void> {
    await this.repository.deleteRole(actorUserId, roleCode, meta);
    this.realtimePublisher?.publishUpdate(
      ['roles', 'audit_logs', 'event_logs'],
      `Vai trò ${roleCode} đã được xóa.`,
    );
  }

  async assignUserRoles(
    actorUserId: string,
    targetUserId: string,
    roleCodes: string[],
    meta: RequestMeta,
  ): Promise<AdminUserDetailDto> {
    const updated = await this.repository.assignUserRoles(actorUserId, targetUserId, roleCodes, meta);
    this.realtimePublisher?.publishUpdate(
      ['users', 'roles', 'audit_logs', 'event_logs'],
      `Vai trò của tài khoản ${updated.username} đã được cập nhật.`,
    );
    return updated;
  }

  async listOrders(query: AdminOrderQuery): Promise<AdminOrderListResponseDto> {
    return this.orders ? this.orders.list(query) : this.repository.listOrders(query);
  }

  async orderReceipt(orderId: string) {
    if (!this.receipts) throw new AppError(503, 'ORDER_SERVICE_UNAVAILABLE', 'Dịch vụ biên nhận chưa sẵn sàng.');
    return { receipt: await this.receipts.forOrder(orderId) };
  }

  receiptDocument(id:string,user:{id:string;roles:string[];permissions:string[]}) {
    if(!this.receipts) throw new AppError(503,'ORDER_SERVICE_UNAVAILABLE','Dịch vụ biên nhận chưa sẵn sàng.');
    return this.receipts.document(id,user);
  }

  getOrderDetail(orderId: string, canCancel: boolean) {
    if (!this.orders) throw new AppError(503, 'ORDER_SERVICE_UNAVAILABLE', 'Dịch vụ đơn hàng chưa sẵn sàng.');
    return this.orders.detail(orderId, canCancel);
  }

  async cancelOrder(actorId: string, orderId: string, input: { reason: string; version: string }, traceId: string, actorLabel: 'Admin' | 'Support' = 'Admin') {
    if (!this.orders) throw new AppError(503, 'ORDER_SERVICE_UNAVAILABLE', 'Dịch vụ đơn hàng chưa sẵn sàng.');
    const result = await this.orders.cancel(actorId, orderId, input, traceId, actorLabel);
    this.realtimePublisher?.publishUpdate(['orders', 'audit_logs', 'event_logs'], `Đơn hàng đã được ${actorLabel} hủy.`);
    return result;
  }

  async listAuctions(query: {
    search?: string;
    status?: string;
    page: number;
    pageSize: number;
  }): Promise<AdminAuctionListResponseDto> {
    return this.repository.listAuctions(query);
  }

  async getAuctionDetail(auctionId: string): Promise<AdminAuctionDetailDto> {
    return this.repository.getAuctionDetail(auctionId);
  }

  async listAuctionBidHistory(
    auctionId: string,
    page: number,
    pageSize: number,
  ): Promise<AdminAuctionBidHistoryResponseDto> {
    return this.repository.listAuctionBidHistory(auctionId, page, pageSize);
  }

  async cancelAuction(
    actorUserId: string,
    auctionId: string,
    meta: RequestMeta,
  ): Promise<void> {
    await this.repository.cancelAuction(actorUserId, auctionId, meta);
    this.realtimePublisher?.publishUpdate(
      ['auctions', 'dashboard', 'audit_logs', 'event_logs'],
      'Phiên đấu giá đã được hủy bởi Admin.',
    );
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
    return this.repository.listAuditLogs(query);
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
    return this.repository.listEventLogs(query);
  }

  async getEventLogDetail(eventLogId: string): Promise<AdminEventLogItemDto | null> {
    return this.repository.getEventLogDetail(eventLogId);
  }

  async getDashboard(timeRange: string): Promise<AdminDashboardResponseDto> {
    return this.repository.getDashboard(timeRange);
  }

  async getShippingStats(): Promise<AdminShippingStatsDto> {
    return this.repository.getShippingStats();
  }

  async listShipments(query: AdminShipmentListQuery): Promise<AdminShipmentListResponseDto> {
    return this.repository.listShipments(query);
  }

  async getShipmentDetail(shipmentUuid: string): Promise<AdminShipmentItemDto | null> {
    return this.repository.getShipmentDetail(shipmentUuid);
  }

  async listEligibleOrders(): Promise<AdminEligibleOrderDto[]> {
    return this.repository.listEligibleOrders();
  }

  async quoteShipment(input: z.infer<typeof quoteAdminShipmentDto>) {
    const orderId = 'orderId' in input ? input.orderId : undefined;
    const order = orderId
      ? await this.repository.getShippingQuoteContext(orderId)
      : null;
    if (orderId && !order) {
      throw new AppError(404, 'ORDER_NOT_FOUND', 'Không tìm thấy đơn hàng để báo giá vận chuyển.');
    }

    const fallback = {
      carrierCode: 'GHN' as const,
      serviceType: 'GHN Standard',
      shippingFee: order?.shippingFee ?? null,
      estimatedDaysMin: 2,
      estimatedDaysMax: 5,
      estimatedDeliveryAt: null,
      feeSource: order ? 'ORDER_CHECKOUT' as const : 'UNAVAILABLE' as const,
    };

    if (!this.ghnClient?.isConfigured()) return fallback;

    const toDistrictId = input.toDistrictId ?? order?.toDistrictId ?? null;
    const toWardCode = input.toWardCode ?? order?.toWardCode ?? null;
    if (!toDistrictId || !toWardCode) {
      throw new AppError(400, 'GHN_ADDRESS_INCOMPLETE', 'Cần mã quận/huyện và phường/xã GHN để tính cước.');
    }

    const weightGrams = input.weightGrams ?? order?.weightGrams ?? 500;
    const declaredValue = input.declaredValue ?? order?.subtotal ?? 0;

    const origin = this.ghnClient.getOrigin();
    if (!origin) return fallback;
    const services = await this.ghnClient.getAvailableServices(origin.districtId, toDistrictId);
    const service = services.find(candidate => candidate.serviceTypeId === 2) ?? services[0];
    if (!service) throw new AppError(502, 'GHN_SERVICE_UNAVAILABLE', 'GHN không có dịch vụ vận chuyển phù hợp cho địa chỉ này.');

    const [shippingFee, estimatedDeliveryAt] = await Promise.all([
      this.ghnClient.calculateShippingFee({
        service_id: service.serviceId,
        to_district_id: toDistrictId,
        to_ward_code: toWardCode,
        weight: weightGrams,
        insurance_value: Math.min(Math.round(declaredValue), 5_000_000),
      }),
      this.ghnClient.getLeadTime({
        service_id: service.serviceId,
        to_district_id: toDistrictId,
        to_ward_code: toWardCode,
      }),
    ]);
    const days = Math.max(1, Math.ceil((Date.parse(estimatedDeliveryAt) - Date.now()) / 86_400_000));
    return {
      ...fallback,
      serviceType: service.shortName ?? 'GHN Standard',
      shippingFee,
      estimatedDaysMin: days,
      estimatedDaysMax: days,
      estimatedDeliveryAt,
      feeSource: 'GHN' as const,
    };
  }

  async createShipment(
    actorUserId: string,
    input: CreateAdminShipmentInput,
    meta: RequestMeta,
  ): Promise<AdminShipmentItemDto> {
    const eligibleOrders = await this.repository.listEligibleOrders();
    if (!eligibleOrders.some(order => order.orderId === input.orderId)) {
      throw new AppError(409, 'ORDER_NOT_ELIGIBLE', 'Đơn hàng chưa đủ điều kiện hoặc đã có vận đơn đang hoạt động.');
    }
    let carrierOrder: Parameters<AdminRepository['createShipment']>[3];
    if (input.carrierCode.toUpperCase() === 'GHN' && this.ghnClient?.isConfigured()) {
      const order = await this.repository.getShippingQuoteContext(input.orderId);
      if (!order) throw new AppError(404, 'ORDER_NOT_FOUND', 'Không tìm thấy đơn hàng cần tạo vận đơn.');
      if (!order.toDistrictId || !order.toWardCode) {
        throw new AppError(400, 'GHN_ADDRESS_INCOMPLETE', 'Cần mã GHN cho địa chỉ nhận trước khi tạo vận đơn.');
      }
      const origin = this.ghnClient.getOrigin();
      if (!origin) throw new AppError(503, 'GHN_ORIGIN_NOT_CONFIGURED', 'Địa chỉ gửi hàng GHN chưa được cấu hình đầy đủ.');
      const services = await this.ghnClient.getAvailableServices(origin.districtId, order.toDistrictId);
      const service = services.find(candidate => candidate.serviceTypeId === 2) ?? services[0];
      if (!service) throw new AppError(502, 'GHN_SERVICE_UNAVAILABLE', 'GHN không có dịch vụ vận chuyển phù hợp cho địa chỉ này.');
      const phone = order.recipientPhone.replace(/\D/g, '');
      const normalizedPhone = phone.startsWith('84') && phone.length >= 11 ? `0${phone.slice(2)}` : phone;
      if (!/^0\d{9}$/.test(normalizedPhone)) {
        throw new AppError(400, 'GHN_RECIPIENT_PHONE_INVALID', 'Số điện thoại người nhận phải gồm 10 chữ số và bắt đầu bằng 0.');
      }
      const createdByCarrier = await this.ghnClient.createShippingOrder({
        from_name: 'NEXUS Store',
        from_phone: '0353672233',
        from_address: '123 Đường Số 1, Phường Linh Trung, TP. Thủ Đức',
        from_district_id: origin.districtId,
        from_ward_code: origin.wardCode,
        service_id: service.serviceId,
        to_district_id: order.toDistrictId,
        to_ward_code: order.toWardCode,
        to_name: order.recipientName,
        to_phone: normalizedPhone,
        to_address: order.addressLine,
        cod_amount: order.paymentMethod === 'COD' ? Math.min(Math.round(order.totalAmount), 50_000_000) : 0,
        content: order.items.map(item => item.name).join(', ') || order.orderCode,
        weight: Math.max(200, order.weightGrams),
        length: 20,
        width: 15,
        height: 10,
        insurance_value: Math.min(Math.round(order.subtotal), 5_000_000),
        payment_type_id: 2,
        required_note: 'KHONGCHOXEMHANG',
        items: order.items.map(item => ({
          name: item.name,
          code: item.code,
          quantity: item.quantity,
          price: item.price,
          weight: Math.max(item.weightGrams, 200),
          length: 20,
          width: 15,
          height: 10,
        })),
      });
      carrierOrder = {
        trackingNumber: createdByCarrier.order_code,
        serviceType: service.shortName ?? 'GHN Standard',
        estimatedDeliveryAt: createdByCarrier.expected_delivery_time,
      };
    }
    const created = await this.repository.createShipment(actorUserId, input, meta, carrierOrder);
    this.realtimePublisher?.publishUpdate(
      ['shipping', 'dashboard', 'audit_logs', 'event_logs'],
      `Vận đơn mới ${created.trackingNumber} đã được Quản trị viên khởi tạo cho đơn #${created.orderCode}.`,
    );
    return created;
  }

  async updateShipmentStatus(
    actorUserId: string,
    shipmentUuid: string,
    status: string,
    note: string | undefined,
    meta: RequestMeta,
  ): Promise<AdminShipmentItemDto> {
    const current = await this.repository.getShipmentDetail(shipmentUuid);
    if (!current) throw new AppError(404, 'SHIPMENT_NOT_FOUND', 'Không tìm thấy vận đơn.');
    const action = current.carrierCode === 'GHN' && !isMockGhnTrackingNumber(current.trackingNumber)
      ? status === 'CANCELLED'
        ? 'cancel'
        : status === 'RETURNED'
          ? 'return'
          : status === 'IN_TRANSIT' && ['FAILED', 'FAILED_DELIVERY', 'WAITING_RETURN'].includes(current.rawStatus)
            ? 'storing'
            : null
      : null;
    let switchedOnGhn = false;
    if (action) {
      try {
        if (!this.ghnClient) throw new AppError(503, 'GHN_NOT_CONFIGURED', 'Dịch vụ GHN chưa được cấu hình.');
        await this.ghnClient.switchShippingOrderStatus(action, current.trackingNumber);
        switchedOnGhn = true;
      } catch (error) {
        console.warn('[GHN] admin switch-status failed; continuing with NEXUS update', {
          action,
          errorCode: error instanceof AppError ? error.code : 'GHN_SWITCH_STATUS_FAILED',
        });
      }
    }
    const updated = await this.repository.updateShipmentStatus(
      actorUserId,
      shipmentUuid,
      status,
      note,
      meta,
    );
    if (switchedOnGhn && action && this.ghnClient) {
      try {
        const detail = await this.ghnClient.getShippingOrderDetail(current.trackingNumber);
        const actualStatus = ghnStatusToShipmentStatus[detail.status.trim().toLowerCase()];
        const expectedStatus = ghnStatusToShipmentStatus[status.toLowerCase()] ?? status;
        if (actualStatus !== expectedStatus) {
          console.warn('[GHN] admin switch-status accepted but current detail differs from NEXUS request', {
            action,
            expectedStatus,
            actualGhnStatus: detail.status,
          });
        }
      } catch (error) {
        console.warn('[GHN] admin post-switch detail check failed; continuing with NEXUS update', {
          action,
          errorCode: error instanceof AppError ? error.code : 'GHN_DETAIL_FAILED',
        });
      }
    }
    this.realtimePublisher?.publishUpdate(
      ['shipping', 'dashboard', 'audit_logs', 'event_logs'],
      `Trạng thái vận đơn ${updated.trackingNumber} đã được chuyển sang ${status}.`,
    );
    return updated;
  }

  async manualOverrideShipment(
    actorUserId: string,
    shipmentUuid: string,
    input: ManualOverrideShipmentInput,
    meta: RequestMeta,
  ): Promise<AdminShipmentItemDto> {
    const updated = await this.repository.manualOverrideShipment(
      actorUserId,
      shipmentUuid,
      input,
      meta,
    );
    this.realtimePublisher?.publishUpdate(
      ['shipping', 'dashboard', 'audit_logs', 'event_logs'],
      `[Ghi đè thủ công] Vận đơn ${updated.trackingNumber} đã được Quản trị viên cập nhật thành ${input.status}. Lý do: ${input.reason}`,
    );
    return updated;
  }
}
