import type { Request, Response } from 'express';
import { AppError } from '../../shared/errors.js';
import { bearer, meta } from '../user/controllers/auth.controller.js';
import type { AuthService } from '../user/services/auth.service.js';
import { addCartItemDto, cartIdDto, emptyCartDto, updateCartItemDto } from './cart-dto.js';
import { type CartOperation, CartService } from './cart-service.js';

export class CartController {
  constructor(private auth: AuthService, private service: CartService) {}
  private async run(req: Request, res: Response, permission: string, parse: () => CartOperation) {
    const { user } = await this.auth.authenticate(bearer(req));
    if (!user.roles.includes('BUYER') || !user.permissions.includes(permission))
      throw new AppError(403,'CART_FORBIDDEN','Bạn chưa được cấp quyền thao tác giỏ hàng.');
    const data = await this.service.execute(user.id,parse(),meta(req,res));
    res.json({ statusCode:200,message:'Success',data,timestamp:new Date().toISOString(),traceId:res.locals.traceId });
  }
  get = (req: Request,res: Response) => this.run(req,res,'CART.VIEW',()=>({kind:'get'}));
  add = (req: Request,res: Response) => this.run(req,res,'CART.CREATE',()=>({kind:'add',...addCartItemDto.parse(req.body)}));
  update = (req: Request,res: Response) => this.run(req,res,'CART.UPDATE',()=>({kind:'update',itemId:cartIdDto.parse(req.params.itemId),...updateCartItemDto.parse(req.body)}));
  remove = (req: Request,res: Response) => this.run(req,res,'CART.REMOVE_ITEM',()=>({kind:'remove',itemId:cartIdDto.parse(req.params.itemId)}));
  validate = (req: Request,res: Response) => this.run(req,res,'CHECKOUT.START',()=>{ emptyCartDto.parse(req.body ?? {}); return {kind:'validate'}; });
}
