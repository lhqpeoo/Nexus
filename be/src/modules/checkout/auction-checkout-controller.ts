import type { Request, Response } from 'express';
import { z } from 'zod';
import { AppError } from '../../shared/errors.js';
import { bearer } from '../user/controllers/auth.controller.js';
import type { AuthService } from '../user/services/auth.service.js';
import type { AuctionCheckoutService } from './auction-checkout-service.js';
import { auctionAddressIdDto, inputDto } from './auction-checkout-dto.js';
export class AuctionCheckoutController {
  constructor(private auth: AuthService, private service: AuctionCheckoutService) {}
  private actor = async (req: import('express').Request) => {
    const { user } = await this.auth.authenticate(bearer(req));
    if (!user.roles.includes('BUYER') || !user.permissions.includes('ORDER.CREATE')) throw new AppError(403, 'ROLE_DENIED', 'Bạn chưa được cấp quyền tạo đơn hàng Buyer.');
    return user.id;
  };
  private send = (res: import('express').Response, data: unknown) => res.json({ statusCode: 200, message: 'Success', data, timestamp: new Date().toISOString(), traceId: res.locals.traceId });
  options = async (req: Request, res: Response) => this.send(res, await this.service.options(
    await this.actor(req), z.uuid().parse(req.params.auctionId), auctionAddressIdDto.optional().parse(req.query.addressId),
  ));
  create = async (req: Request, res: Response) => this.send(res, await this.service.create(await this.actor(req), z.uuid().parse(req.params.auctionId), inputDto.parse(req.body), z.uuid().parse(req.get('Idempotency-Key'))));
}
