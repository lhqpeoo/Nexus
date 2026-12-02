import type { Request, Response } from 'express';
import { z } from 'zod';
import { AppError } from '../../shared/errors.js';
import { bearer } from '../user/controllers/auth.controller.js';
import type { AuthService } from '../user/services/auth.service.js';
import type { OrderStockService } from './order-stock-service.js';
import { dispatchDto, orderPageDto, cancelOrderDto, orderIdentifierDto } from './order-stock-dto.js';
export class OrderStockController {
  constructor(private auth: AuthService, private service: OrderStockService) {}
  private actor = async (req: import('express').Request, role: string, permissions: string[]) => {
    const { user } = await this.auth.authenticate(bearer(req));
    if (!user.roles.includes(role) || permissions.some(p => !user.permissions.includes(p))) throw new AppError(403, 'STOCK_ORDER_FORBIDDEN', 'Bạn chưa được cấp quyền thao tác đơn hàng này.');
    return user;
  };
  private send = (res: import('express').Response, data: unknown) => res.json({ statusCode: 200, message: 'Success', data, timestamp: new Date().toISOString(), traceId: res.locals.traceId });
  queue = async (req: Request, res: Response) => {
    const user = await this.actor(req, 'SELLER', ['ORDER.LIST', 'PRODUCT.LIST']);
    const { page } = orderPageDto.parse(req.query);
    this.send(res, { ...await this.service.queue(user.id, page), canDispatch: false });
  };
  dispatch = async (req: Request, res: Response) => {
    const user = await this.actor(req, 'SELLER', ['ORDER.VIEW', 'PRODUCT.UPDATE']);
    this.send(res, await this.service.dispatch(user.id, z.uuid().parse(req.params.orderId), dispatchDto.parse(req.body), z.uuid().parse(req.get('Idempotency-Key'))));
  };
  cancel = async (req: Request, res: Response) => {
    const user = await this.actor(req, 'BUYER', ['ORDER.CANCEL']);
    const orderId = orderIdentifierDto.parse(req.params.orderId);
    const { reason } = cancelOrderDto.parse(req.body);
    this.send(res, await this.service.cancel(user.id, orderId, reason));
  };
}
