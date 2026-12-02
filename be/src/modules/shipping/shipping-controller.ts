import type { Request, Response } from 'express';
import { randomUUID, timingSafeEqual } from 'node:crypto';
import { AppError } from '../../shared/errors.js';
import { bearer } from '../user/controllers/auth.controller.js';
import type { AuthService } from '../user/services/auth.service.js';
import { createShipmentDto, ghnWebhookDto, orderIdDto, quoteDto, shipmentIdDto, shipmentListDto, updateGhnOrderStatusDto, updateShipmentStatusDto } from './shipping-dto.js';
import type { ShippingService } from './shipping-service.js';

function envelope<T>(res: Response, data: T, statusCode = 200) {
  return { statusCode, message: 'Success', data, timestamp: new Date().toISOString(), traceId: String(res.locals.traceId ?? '') };
}

export class ShippingController {
  constructor(
    private readonly auth: AuthService,
    private readonly service: ShippingService,
    private readonly ghnWebhookSecret?: string,
  ) {}

  private async seller(req: Request) {
    const { user } = await this.auth.authenticate(bearer(req));
    if (!user.roles.includes('SELLER')) throw new AppError(403, 'ROLE_DENIED', 'Chỉ Seller mới được quản lý vận đơn.');
    return user;
  }

  list = async (req: Request, res: Response) => {
    const seller = await this.seller(req);
    const query = shipmentListDto.parse(req.query);
    res.json(envelope(res, await this.service.listShipments(seller.id, query)));
  };

  eligibleOrders = async (req: Request, res: Response) => {
    const seller = await this.seller(req);
    res.json(envelope(res, await this.service.listEligibleOrders(seller.id)));
  };

  quote = async (req: Request, res: Response) => {
    const seller = await this.seller(req);
    const input = quoteDto.parse(req.body);
    res.json(envelope(res, await this.service.quote(seller.id, input.orderId)));
  };

  create = async (req: Request, res: Response) => {
    const seller = await this.seller(req);
    const key = req.get('Idempotency-Key')?.trim() ?? '';
    if (!key || key.length > 200) throw new AppError(400, 'IDEMPOTENCY_KEY_REQUIRED', 'Thiếu hoặc sai Idempotency-Key.');
    const input = createShipmentDto.parse(req.body);
    res.status(201).json(envelope(res, await this.service.createShipment(seller.id, key, input), 201));
  };

  detail = async (req: Request, res: Response) => {
    const seller = await this.seller(req);
    const { shipmentId } = shipmentIdDto.parse(req.params);
    const detail = await this.service.getShipment(seller.id, shipmentId);
    if (!detail) throw new AppError(404, 'SHIPMENT_NOT_FOUND', 'Không tìm thấy vận đơn.');
    res.json(envelope(res, detail));
  };

  updateStatus = async (req: Request, res: Response) => {
    const seller = await this.seller(req);
    if (!seller.permissions.includes('SHIPPING.UPDATE_STATUS'))
      throw new AppError(403,'SHIPPING_FORBIDDEN','Bạn chưa được cấp quyền cập nhật trạng thái vận chuyển.');
    const { shipmentId } = shipmentIdDto.parse(req.params);
    const parsed = updateShipmentStatusDto.parse(req.body);
    res.json(envelope(res, await this.service.updateStatus(seller.id, shipmentId, {
      ...parsed,
      eventKey: parsed.eventKey ?? randomUUID(),
    })));
  };

  syncGhn = async (req: Request, res: Response) => {
    const seller = await this.seller(req);
    if (!seller.permissions.includes('SHIPPING.UPDATE_STATUS')) {
      throw new AppError(403, 'SHIPPING_FORBIDDEN', 'Bạn chưa được cấp quyền cập nhật trạng thái vận chuyển.');
    }
    const { shipmentId } = shipmentIdDto.parse(req.params);
    res.json(envelope(res, await this.service.syncGhnShipment(seller.id, shipmentId)));
  };

  ghnWebhook = async (req: Request, res: Response) => {
    if (!this.ghnWebhookSecret) {
      throw new AppError(503, 'GHN_WEBHOOK_NOT_CONFIGURED', 'Webhook GHN chưa được cấu hình.');
    }
    const providedSecret = req.get('X-GHN-Webhook-Secret') ?? '';
    const expected = Buffer.from(this.ghnWebhookSecret);
    const provided = Buffer.from(providedSecret);
    if (expected.length !== provided.length || !timingSafeEqual(expected, provided)) {
      throw new AppError(401, 'GHN_WEBHOOK_UNAUTHORIZED', 'Webhook GHN không hợp lệ.');
    }
    const payload = ghnWebhookDto.parse(req.body);
    res.json(envelope(res, await this.service.handleGhnWebhook(payload)));
  };

  updateOrderStatus = async (req: Request, res: Response) => {
    const { user } = await this.auth.authenticate(bearer(req));
    const isAdmin = user.roles.includes('ADMIN');
    if (!isAdmin && !user.roles.includes('SELLER')) {
      throw new AppError(403, 'ROLE_DENIED', 'Chỉ Seller hoặc Admin mới được cập nhật trạng thái vận đơn.');
    }
    if (!user.permissions.includes('SHIPPING.UPDATE_STATUS')) {
      throw new AppError(403, 'SHIPPING_FORBIDDEN', 'Bạn chưa được cấp quyền cập nhật trạng thái vận chuyển.');
    }
    const { orderId } = orderIdDto.parse(req.params);
    const input = updateGhnOrderStatusDto.parse(req.body);
    res.json(envelope(res, await this.service.updateOrderStatus(user.id, orderId, input, isAdmin)));
  };
}
