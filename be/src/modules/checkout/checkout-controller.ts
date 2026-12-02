import type { Request, Response } from 'express';
import { AppError } from '../../shared/errors.js';
import { bearer } from '../user/controllers/auth.controller.js';
import type { AuthService } from '../user/services/auth.service.js';
import {
  addressIdentifierDto,
  buyerOrderPageDto,
  calculateShippingFeeDto,
  createAddressDto,
  createOrderDto,
  orderIdentifierDto,
  paymentCallbackDto,
  paymentCallbackProviderDto,
  receiptOrderIdentifierDto,
  updateAddressDto,
} from './checkout-dto.js';
import type { CheckoutService } from './checkout-service.js';

function createEnvelope<T>(res: Response, data: T, statusCode = 200, message = 'Success') {
  return {
    statusCode,
    message,
    data,
    timestamp: new Date().toISOString(),
    traceId: String(res.locals.traceId ?? ''),
  };
}

type RequestWithRawBody = Request & { rawBody?: Buffer };

export class CheckoutController {
  constructor(private readonly service: CheckoutService, private readonly auth: AuthService) {}

  private async buyer(req: Request) {
    const { user } = await this.auth.authenticate(bearer(req));
    if (!user.roles.includes('BUYER')) {
      throw new AppError(403, 'ROLE_DENIED', 'Chỉ tài khoản người mua mới được sử dụng checkout.');
    }
    return user;
  }

  listAddresses = async (req: Request, res: Response) => {
    const user = await this.buyer(req);
    res.json(createEnvelope(res, await this.service.listAddresses(user.id)));
  };

  createAddress = async (req: Request, res: Response) => {
    const user = await this.buyer(req);
    const input = createAddressDto.parse(req.body);
    res.status(201).json(createEnvelope(res, await this.service.createAddress(user.id, input), 201, 'Address created'));
  };

  updateAddress = async (req: Request, res: Response) => {
    const user = await this.buyer(req);
    const { addressId } = addressIdentifierDto.parse(req.params);
    const input = updateAddressDto.parse(req.body);
    res.json(createEnvelope(res, await this.service.updateAddress(user.id, addressId, input)));
  };

  deleteAddress = async (req: Request, res: Response) => {
    const user = await this.buyer(req);
    const { addressId } = addressIdentifierDto.parse(req.params);
    res.json(createEnvelope(res, await this.service.deleteAddress(user.id, addressId)));
  };

  calculateShippingFee = async (req: Request, res: Response) => {
    const user = await this.buyer(req);
    const input = calculateShippingFeeDto.parse(req.body);
    res.json(createEnvelope(res, await this.service.calculateShippingFee(user.id, input)));
  };

  createOrder = async (req: Request, res: Response) => {
    const user = await this.buyer(req);
    const input = createOrderDto.parse(req.body);
    const idempotencyKey = req.get('idempotency-key')?.trim();
    if (!idempotencyKey || idempotencyKey.length > 200) {
      throw new AppError(400, 'IDEMPOTENCY_KEY_REQUIRED', 'Thiếu hoặc sai Idempotency-Key.');
    }
    const result = await this.service.createOrder(user.id, idempotencyKey, input);
    res.status(201).json(createEnvelope(res, result, 201, 'Checkout created'));
  };

  getOrder = async (req: Request, res: Response) => {
    const user = await this.buyer(req);
    const { orderId } = orderIdentifierDto.parse(req.params);
    const order = await this.service.getOrder(user.id, orderId);
    if (!order) throw new AppError(404, 'ORDER_NOT_FOUND', 'Không tìm thấy đơn hàng.');
    res.json(createEnvelope(res, order));
  };

  listOrders = async (req: Request, res: Response) => {
    const user = await this.buyer(req);
    const data = Object.keys(req.query).length
      ? await this.service.listOrderPage(user.id, buyerOrderPageDto.parse(req.query))
      : await this.service.listOrders(user.id);
    res.json(createEnvelope(res, data));
  };

  confirmReceipt = async (req: Request, res: Response) => {
    const user = await this.buyer(req);
    const { orderId } = receiptOrderIdentifierDto.parse(req.params);
    res.json(createEnvelope(res, await this.service.confirmReceipt(user.id, orderId)));
  };

  paymentCallback = async (req: RequestWithRawBody, res: Response) => {
    const provider = paymentCallbackProviderDto.parse(req.params.provider);
    const input = paymentCallbackDto.parse(req.body);
    if (input.provider !== provider) {
      throw new AppError(400, 'PAYMENT_PROVIDER_MISMATCH', 'Cổng thanh toán không khớp với callback.');
    }
    const rawBody = req.rawBody;
    if (!rawBody) throw new AppError(400, 'PAYMENT_CALLBACK_BODY_MISSING', 'Không đọc được nội dung callback.');
    await this.service.applyPaymentCallback(input, rawBody, req.get('x-nexus-signature'));
    res.json(createEnvelope(res, { accepted: true }));
  };
}
