import { createHash, randomUUID } from 'node:crypto';
import { AppError } from '../../shared/errors.js';
import type { CreateShipmentInput, GhnWebhookInput, ShipmentStatus, UpdateGhnOrderStatusInput, UpdateShipmentStatusInput } from './shipping-dto.js';
import { ShippingRepository } from './shipping-repository.js';
import type { GhnClient } from './ghn-client.js';
import { ghnStatusToShipmentStatus } from './shipping-types.js';

export const SHIPMENT_TRANSITIONS: Record<ShipmentStatus, ShipmentStatus[]> = {
  READY_FOR_PICKUP: ['PICKING', 'PICKED_UP', 'CANCELLED'],
  PICKING: ['PICKED_UP', 'CANCELLED'],
  PICKED_UP: ['IN_TRANSIT', 'DELIVERED', 'FAILED', 'RETURNED', 'CANCELLED'],
  IN_TRANSIT: ['DELIVERED', 'FAILED', 'RETURNED', 'CANCELLED'],
  FAILED: ['IN_TRANSIT', 'RETURNED', 'CANCELLED'],
  DELIVERED: [],
  RETURNED: [],
  CANCELLED: [],
};

function isMockGhnTrackingNumber(trackingNumber: string) {
  return /^NX-MVP-[A-F0-9]{12}$/i.test(trackingNumber) ||
    /^GHN-[A-F0-9]{8}$/i.test(trackingNumber);
}

export class ShippingService {
  private readonly autoSyncCache = new Map<string, { lastAttemptAt: number; inFlight?: Promise<void> }>();

  constructor(
    private readonly repository: Pick<ShippingRepository, keyof ShippingRepository>,
    private readonly ghnClient?: GhnClient,
    private readonly ghnFromDistrictId?: number,
    private readonly ghnFromWardCode?: string,
  ) {}

  async listShipments(sellerId: string, query: { status?: ShipmentStatus; carrier?: 'GHN' | 'GHTK'; search?: string }) {
    const shipments = await this.repository.listShipments(sellerId, query);
    await this.autoSyncShipmentBatch(shipments.map(shipment => ({ sellerId, shipment })));
    return this.repository.listShipments(sellerId, query);
  }

  listEligibleOrders(sellerId: string) {
    return this.repository.listEligibleOrders(sellerId);
  }

  async getShipment(sellerId: string, shipmentId: string) {
    const shipment = await this.repository.getShipment(sellerId, shipmentId);
    if (shipment) await this.autoSyncShipment(sellerId, shipment);
    return this.repository.getShipment(sellerId, shipmentId);
  }

  async quote(sellerId: string, orderId: string) {
    const order = await this.repository.findEligibleOrder(sellerId, orderId);
    if (!order) throw new AppError(404, 'ELIGIBLE_ORDER_NOT_FOUND', 'Không tìm thấy đơn đủ điều kiện vận chuyển.');
    const carriers: Array<'GHN' | 'GHTK'> = order.shippingMethod === 'GHN' ? ['GHN'] : ['GHTK'];
    return carriers.map(carrierCode => ({
      carrierCode,
      serviceType: `${carrierCode} Standard (MVP)`,
      shippingFee: order.shippingFee,
      estimatedDaysMin: 2,
      estimatedDaysMax: 5,
      feeSource: 'ORDER_CHECKOUT' as const,
    }));
  }

  async createShipment(sellerId: string, idempotencyKey: string, input: CreateShipmentInput) {
    const order = await this.repository.findOrderForSeller(sellerId, input.orderId);
    if (!order) {
      throw new AppError(404, 'ORDER_NOT_FOUND', 'Không tìm thấy đơn hàng.');
    }
    if (input.carrierCode !== order.shippingMethod) {
      throw new AppError(400, 'CARRIER_MISMATCH', 'Đơn vị vận chuyển phải khớp với lựa chọn đã chốt ở checkout.');
    }
    if (input.carrierCode === 'GHN' && this.ghnClient?.isConfigured()) {
      const existing = await this.repository.getShipmentByIdempotencyKey(sellerId, order.orderId, idempotencyKey);
      if (existing) return existing;
      if (!this.ghnFromDistrictId || !this.ghnFromWardCode) {
        throw new AppError(503, 'GHN_ORIGIN_ADDRESS_INCOMPLETE', 'Địa chỉ gửi GHN chưa được cấu hình đầy đủ.');
      }
      if (!order.recipient.ghnDistrictId || !order.recipient.ghnWardCode) {
        throw new AppError(
          400,
          'GHN_RECIPIENT_ADDRESS_INCOMPLETE',
          'Đơn hàng chưa lưu mã GHN quận/huyện và phường/xã cho địa chỉ nhận. Vui lòng liên hệ người mua cập nhật địa chỉ và nhờ quản trị viên xử lý đơn hàng cũ.',
        );
      }
      const recipientPhone = order.recipient.phone?.replace(/\D/g, '') ?? '';
      const normalizedPhone = recipientPhone.startsWith('84') && recipientPhone.length >= 11
        ? `0${recipientPhone.slice(2)}`
        : recipientPhone;
      if (!/^0\d{9}$/.test(normalizedPhone)) {
        throw new AppError(400, 'GHN_RECIPIENT_PHONE_INVALID', 'Số điện thoại người nhận phải gồm 10 chữ số và bắt đầu bằng 0.');
      }
      const services = await this.ghnClient.getAvailableServices(this.ghnFromDistrictId, order.recipient.ghnDistrictId);
      const service = services.find(candidate => candidate.serviceTypeId === 2) ?? services[0];
      if (!service) throw new AppError(502, 'GHN_SERVICE_UNAVAILABLE', 'GHN không có dịch vụ vận chuyển phù hợp cho địa chỉ này.');
      const weight = Math.max(200, order.totalWeightGrams ?? order.items?.reduce(
        (total, item) => total + item.weightGrams * item.quantity,
        0,
      ) ?? order.itemsCount * 500);
      const codAmount = order.totalAmount ?? order.subtotal + order.shippingFee;
      const created = await this.ghnClient.createShippingOrder({
        from_name: 'NEXUS Store',
        from_phone: '0353672233',
        from_address: '123 Đường Số 1, Phường Linh Trung, TP. Thủ Đức',
        from_district_id: Number(this.ghnFromDistrictId),
        from_ward_code: String(this.ghnFromWardCode),
        service_id: service.serviceId,
        to_district_id: order.recipient.ghnDistrictId,
        to_ward_code: order.recipient.ghnWardCode,
        to_name: order.recipient.recipientName,
        to_phone: normalizedPhone,
        to_address: order.recipient.addressLine,
        cod_amount: order.paymentMethod === 'COD' ? Math.min(Math.round(codAmount), 50_000_000) : 0,
        content: order.items?.map(item => item.name).join(', ') || order.orderCode,
        weight,
        length: 20,
        width: 15,
        height: 10,
        insurance_value: Math.min(Math.round(order.subtotal), 5_000_000),
        payment_type_id: 2,
        required_note: 'KHONGCHOXEMHANG',
        items: (order.items ?? []).map(item => ({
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
      return this.repository.createShipment({
        sellerId,
        order,
        carrierCode: input.carrierCode,
        idempotencyKey,
        trackingNumber: created.order_code,
        serviceType: service.shortName ?? 'GHN Standard',
        estimatedDeliveryAt: created.expected_delivery_time ?? null,
        carrierOrderCreated: true,
      });
    }

    return this.repository.createShipment({
      sellerId,
      order,
      carrierCode: input.carrierCode,
      idempotencyKey,
      trackingNumber: `NX-MVP-${randomUUID().replaceAll('-', '').slice(0, 12).toUpperCase()}`,
    });
  }

  async updateStatus(sellerId: string, shipmentId: string, input: UpdateShipmentStatusInput) {
    return this.updateStatusRecord(sellerId, shipmentId, input, true, true);
  }

  private async updateStatusRecord(
    sellerId: string,
    shipmentId: string,
    input: UpdateShipmentStatusInput,
    syncCarrier: boolean,
    allowNonSequential = false,
  ) {
    const shipment = await this.repository.getShipment(sellerId, shipmentId);
    if (!shipment) throw new AppError(404, 'SHIPMENT_NOT_FOUND', 'Không tìm thấy vận đơn.');
    const previousEvent = shipment.history?.find(event => event.eventKey === input.eventKey);
    if (previousEvent) {
      if (previousEvent.status !== input.status) {
        throw new AppError(409, 'IDEMPOTENCY_KEY_REUSED', 'Idempotency-Key đã được dùng cho trạng thái khác.');
      }
      return shipment;
    }
    const allowedTransitions = SHIPMENT_TRANSITIONS[shipment.status] ?? [];
    if (!(shipment.status in SHIPMENT_TRANSITIONS) ||
      (!allowNonSequential && !allowedTransitions.includes(input.status))) {
      throw new AppError(400, 'INVALID_STATE_TRANSITION', `Không thể chuyển từ ${shipment.status} sang ${input.status}.`);
    }
    if (input.status === 'FAILED' && !input.failureReason && !input.note) {
      throw new AppError(400, 'FAILURE_REASON_REQUIRED', 'Cần ghi rõ lý do giao hàng thất bại.');
    }
    let switchedOnGhn = false;
    const action = syncCarrier && shipment.carrierCode === 'GHN' && !isMockGhnTrackingNumber(shipment.trackingNumber)
      ? input.status === 'CANCELLED'
        ? 'cancel'
        : input.status === 'RETURNED'
          ? 'return'
          : input.status === 'IN_TRANSIT' && shipment.status === 'FAILED'
            ? 'storing'
            : null
      : null;
    if (action) {
      try {
        if (!this.ghnClient) throw new AppError(503, 'GHN_NOT_CONFIGURED', 'Dịch vụ GHN chưa được cấu hình.');
        await this.ghnClient.switchShippingOrderStatus(action, shipment.trackingNumber);
        switchedOnGhn = true;
      } catch (error) {
        console.warn('[GHN] switch-status failed; continuing with NEXUS update', {
          action,
          errorCode: error instanceof AppError ? error.code : 'GHN_SWITCH_STATUS_FAILED',
        });
      }
    }
    const note = [input.note, input.ghnStatus ? `GHN status: ${input.ghnStatus}` : undefined]
      .filter(Boolean)
      .join(' | ')
      .slice(0, 500);
    const updated = await this.repository.updateStatus(sellerId, shipmentId, shipment.status, {
      ...input,
      ...(note ? { note } : {}),
    });
    if (switchedOnGhn && action && this.ghnClient) {
      try {
        const detail = await this.ghnClient.getShippingOrderDetail(shipment.trackingNumber);
        const actualStatus = ghnStatusToShipmentStatus[detail.status.trim().toLowerCase()];
        if (actualStatus !== input.status) {
          console.warn('[GHN] switch-status accepted but current detail differs from NEXUS request', {
            action,
            expectedStatus: input.status,
            actualGhnStatus: detail.status,
          });
        }
      } catch (error) {
        console.warn('[GHN] post-switch detail check failed; continuing with NEXUS update', {
          action,
          errorCode: error instanceof AppError ? error.code : 'GHN_DETAIL_FAILED',
        });
      }
    }
    return updated;
  }

  async autoSyncGhnShipmentForStaff(shipmentId: string): Promise<void> {
    const owner = await this.repository.findShipmentById(shipmentId);
    if (!owner) return;
    const shipment = await this.repository.getShipment(owner.sellerId, owner.shipmentId);
    if (shipment) await this.autoSyncShipment(owner.sellerId, shipment);
  }

  async autoSyncGhnShipmentsForStaff(shipmentIds: string[]): Promise<void> {
    const uniqueIds = [...new Set(shipmentIds)];
    let nextIndex = 0;
    const workers = Array.from({ length: Math.min(4, uniqueIds.length) }, async () => {
      while (nextIndex < uniqueIds.length) {
        const shipmentId = uniqueIds[nextIndex++];
        if (shipmentId) await this.autoSyncGhnShipmentForStaff(shipmentId);
      }
    });
    await Promise.all(workers);
  }

  private async autoSyncShipmentBatch(
    shipments: Array<{
      sellerId: string;
      shipment: NonNullable<Awaited<ReturnType<ShippingRepository['getShipment']>>>;
    }>,
  ): Promise<void> {
    let nextIndex = 0;
    const workers = Array.from({ length: Math.min(4, shipments.length) }, async () => {
      while (nextIndex < shipments.length) {
        const item = shipments[nextIndex++];
        if (item) await this.autoSyncShipment(item.sellerId, item.shipment);
      }
    });
    await Promise.all(workers);
  }

  private async autoSyncShipment(
    sellerId: string,
    shipment: NonNullable<Awaited<ReturnType<ShippingRepository['getShipment']>>>,
  ): Promise<void> {
    if (shipment.carrierCode !== 'GHN' ||
      isMockGhnTrackingNumber(shipment.trackingNumber) ||
      ['DELIVERED', 'CANCELLED', 'RETURNED'].includes(shipment.status) ||
    !this.ghnClient?.hasApiCredentials()) return;

    const now = Date.now();
    const cached = this.autoSyncCache.get(shipment.trackingNumber);
    if (cached?.inFlight) {
      await cached.inFlight;
      return;
    }
    if (cached && now - cached.lastAttemptAt < 8000) return;

    const entry = { lastAttemptAt: now } as { lastAttemptAt: number; inFlight?: Promise<void> };
    const request = this.syncGhnShipmentRecord(sellerId, shipment)
      .then(() => undefined)
      .catch(error => {
        console.warn('[GHN] automatic shipment sync failed', {
          trackingNumber: shipment.trackingNumber,
          errorCode: error instanceof AppError ? error.code : 'GHN_AUTO_SYNC_FAILED',
        });
      })
      .finally(() => { delete entry.inFlight; });
    entry.inFlight = request;
    this.autoSyncCache.set(shipment.trackingNumber, entry);
    if (this.autoSyncCache.size > 1000) {
      for (const [trackingNumber, value] of this.autoSyncCache) {
        if (!value.inFlight && now - value.lastAttemptAt > 60_000) this.autoSyncCache.delete(trackingNumber);
      }
    }
    await request;
  }

  async syncGhnShipment(sellerId: string, shipmentId: string) {
    const shipment = await this.repository.getShipment(sellerId, shipmentId);
    if (!shipment) throw new AppError(404, 'SHIPMENT_NOT_FOUND', 'Không tìm thấy vận đơn.');
    return this.syncGhnShipmentRecord(sellerId, shipment);
  }

  async syncGhnShipmentForStaff(shipmentId: string) {
    const owner = await this.repository.findShipmentById(shipmentId);
    if (!owner) throw new AppError(404, 'SHIPMENT_NOT_FOUND', 'Không tìm thấy vận đơn.');
    const shipment = await this.repository.getShipment(owner.sellerId, owner.shipmentId);
    if (!shipment) throw new AppError(404, 'SHIPMENT_NOT_FOUND', 'Không tìm thấy vận đơn.');
    return this.syncGhnShipmentRecord(owner.sellerId, shipment);
  }

  private async syncGhnShipmentRecord(
    sellerId: string,
    shipment: Awaited<ReturnType<ShippingRepository['getShipment']>> & {},
  ) {
    if (shipment.carrierCode !== 'GHN' || isMockGhnTrackingNumber(shipment.trackingNumber)) {
      throw new AppError(400, 'GHN_SYNC_UNAVAILABLE', 'Chỉ có thể đồng bộ vận đơn GHN thật.');
    }
    if (!this.ghnClient) throw new AppError(503, 'GHN_NOT_CONFIGURED', 'Dịch vụ GHN chưa được cấu hình.');

    const detail = await this.ghnClient.getShippingOrderDetail(shipment.trackingNumber);
    const rawGhnStatus = detail.status.trim();
    const ghnStatus = rawGhnStatus.toLowerCase();
    const targetStatus = ghnStatusToShipmentStatus[ghnStatus];
    if (!targetStatus) {
      throw new AppError(502, 'GHN_STATUS_UNSUPPORTED', `GHN trả về trạng thái chưa được hỗ trợ: ${ghnStatus}.`);
    }

    const progression = this.getGhnSyncProgression(shipment.status, targetStatus);
    let updated = shipment;
    for (const status of progression) {
      updated = await this.updateStatusRecord(sellerId, shipment.shipmentId, {
        status,
        eventKey: `ghn-sync:${shipment.shipmentId}:${ghnStatus}:${status}`,
        note: `Đồng bộ từ GHN: ${rawGhnStatus}`,
      }, false);
    }
    return updated;
  }

  private getGhnSyncProgression(current: ShipmentStatus, target: ShipmentStatus): ShipmentStatus[] {
    if (current === target || ['DELIVERED', 'RETURNED', 'CANCELLED'].includes(current)) return [];
    if (target === 'PICKING') return current === 'READY_FOR_PICKUP' ? ['PICKING'] : [];
    if (target === 'PICKED_UP') {
      return current === 'READY_FOR_PICKUP' || current === 'PICKING' ? ['PICKED_UP'] : [];
    }
    if (target === 'IN_TRANSIT' || target === 'FAILED' || target === 'DELIVERED') {
      const progression: ShipmentStatus[] = [];
      if (current === 'READY_FOR_PICKUP' || current === 'PICKING') progression.push('PICKED_UP');
      if (['READY_FOR_PICKUP', 'PICKING', 'PICKED_UP', 'FAILED'].includes(current)) {
        progression.push('IN_TRANSIT');
      }
      if (target !== 'IN_TRANSIT') progression.push(target);
      return progression;
    }
    if (target === 'RETURNED') {
      return current === 'READY_FOR_PICKUP' || current === 'PICKING'
        ? ['PICKED_UP', 'RETURNED']
        : ['RETURNED'];
    }
    if (target === 'CANCELLED') return ['CANCELLED'];
    return [];
  }

  async handleGhnWebhook(input: GhnWebhookInput) {
    const owner = await this.repository.findShipmentById(input.OrderCode);
    if (!owner) return { matched: false as const };
    const shipment = await this.repository.getShipment(owner.sellerId, owner.shipmentId);
    if (!shipment ||
      shipment.carrierCode !== 'GHN' ||
      isMockGhnTrackingNumber(shipment.trackingNumber)) return { matched: false as const };

    const rawStatus = input.Status.trim();
    const statusKey = rawStatus.toLowerCase();
    const targetStatus = ghnStatusToShipmentStatus[statusKey];
    if (!targetStatus) {
      throw new AppError(422, 'GHN_STATUS_UNSUPPORTED', `GHN gửi trạng thái chưa được hỗ trợ: ${statusKey}.`);
    }

    const eventHash = createHash('sha256')
      .update(JSON.stringify([input.OrderCode, statusKey, input.LastUpdate ?? '', input.Reason ?? '']))
      .digest('hex')
      .slice(0, 32);
    const description = `Đồng bộ từ GHN: ${rawStatus}`;
    let updated = shipment;
    for (const status of this.getGhnSyncProgression(shipment.status, targetStatus)) {
      updated = await this.updateStatusRecord(owner.sellerId, shipment.shipmentId, {
        status,
        eventKey: `ghn-webhook:${eventHash}:${status}`,
        note: description,
        ...(status === 'FAILED' && input.Reason ? { failureReason: input.Reason } : {}),
      }, false);
    }
    return { matched: true as const, shipment: updated };
  }

  async updateOrderStatus(actorId: string, orderId: string, input: UpdateGhnOrderStatusInput, isAdmin = false) {
    const shipment = await this.repository.findShipmentByOrderId(orderId, isAdmin ? undefined : actorId);
    if (!shipment) throw new AppError(404, 'SHIPMENT_NOT_FOUND', 'Không tìm thấy vận đơn cho đơn hàng.');
    const current = await this.repository.getShipment(shipment.sellerId, shipment.shipmentId);
    if (!current) throw new AppError(404, 'SHIPMENT_NOT_FOUND', 'Không tìm thấy vận đơn cho đơn hàng.');
    return this.updateStatus(shipment.sellerId, shipment.shipmentId, {
      status: input.status,
      ...(input.ghnStatus ? { ghnStatus: input.ghnStatus } : {}),
      ...(input.status === 'FAILED' ? { note: 'Giao hàng không thành công' } : {}),
      eventKey: randomUUID(),
    });
  }
}