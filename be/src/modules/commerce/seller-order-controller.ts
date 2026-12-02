import type { Request, Response } from 'express';
import { AppError } from '../../shared/errors.js';
import { bearer } from '../user/controllers/auth.controller.js';
import type { AuthService } from '../user/services/auth.service.js';
import type { OrderStockService } from '../checkout/order-stock-service.js';
import type { SellerOrderService } from './seller-order-service.js';
import { sellerOrderCancelDto, sellerOrderDispatchDto, sellerOrderIdDto, sellerOrderQueryDto } from './seller-order-dto.js';
import { z } from 'zod';
export class SellerOrderController {
  constructor(private auth: AuthService,private service: SellerOrderService,private stock?: OrderStockService) {}
  private async actor(req: Request, permissions: string[]) {
    const { user } = await this.auth.authenticate(bearer(req));
    if (!user.roles.includes('SELLER') || permissions.some(code => !user.permissions.includes(code)))
      throw new AppError(403,'SELLER_ORDER_FORBIDDEN','Bạn chưa được cấp quyền thao tác đơn hàng Seller.');
    return user;
  }
  private send(res: Response, data: unknown) { return res.json({statusCode:200,message:'Success',data,timestamp:new Date().toISOString(),traceId:res.locals.traceId}); }
  list = async (req: Request,res: Response) => {
    const user = await this.actor(req,['ORDER.LIST']);
    this.send(res,await this.service.list(user.id,sellerOrderQueryDto.parse(req.query)));
  };
  detail = async (req: Request,res: Response) => {
    const user = await this.actor(req,['ORDER.VIEW']);
    this.send(res,await this.service.detail(user.id,sellerOrderIdDto.parse(req.params.orderId),user.permissions));
  };
  cancel = async (req: Request,res: Response) => {
    const user = await this.actor(req,['ORDER.VIEW','ORDER.CANCEL']);
    this.send(res,await this.service.cancel(user.id,sellerOrderIdDto.parse(req.params.orderId),sellerOrderCancelDto.parse(req.body),String(res.locals.traceId)));
  };
  dispatch = async (req: Request,res: Response) => {
    const user = await this.actor(req,['ORDER.VIEW','PRODUCT.UPDATE']);
    const id = sellerOrderIdDto.parse(req.params.orderId), input = sellerOrderDispatchDto.parse(req.body), key = z.uuid().parse(req.get('Idempotency-Key'));
    if (!this.stock) throw new AppError(503,'STOCK_UNAVAILABLE','Dịch vụ xuất kho chưa sẵn sàng.');
    this.send(res,await this.stock.dispatch(user.id,id,input,key));
  };
}
