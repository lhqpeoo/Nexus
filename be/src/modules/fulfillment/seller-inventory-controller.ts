import type { Request, Response } from 'express';
import { AppError } from '../../shared/errors.js';
import type { AuthService } from '../user/services/auth.service.js';
import { bearer, meta } from '../user/controllers/auth.controller.js';
import { adjustInventoryDto, inventoryIdDto, inventoryPageDto, inventoryQueryDto, inventoryRequestKeyDto } from './seller-inventory-dto.js';
import type { SellerInventoryService } from './seller-inventory-service.js';
export class SellerInventoryController {
  constructor(private auth: AuthService, private service: SellerInventoryService) {}
  private async actor(req: Request, permission = 'PRODUCT.LIST') {
    const { user } = await this.auth.authenticate(bearer(req));
    if (!user.roles.includes('SELLER') || !user.permissions.includes(permission))
      throw new AppError(403, 'INVENTORY_FORBIDDEN', 'Bạn chưa được cấp quyền thao tác kho của Seller.');
    return user;
  }
  private send(res: Response, data: unknown) { res.json({ statusCode: 200, message: 'Success', data, timestamp: new Date().toISOString(), traceId: res.locals.traceId }); }
  list = async (req: Request, res: Response) => { const user = await this.actor(req); this.send(res, await this.service.list(user.id, inventoryQueryDto.parse(req.query))); };
  overview = async (req: Request, res: Response) => { const user = await this.actor(req); this.send(res, await this.service.overview(user.id)); };
  options = async (req: Request, res: Response) => { const user = await this.actor(req); this.send(res, await this.service.options(user.id, user.permissions.includes('PRODUCT.UPDATE'))); };
  detail = async (req: Request, res: Response) => { const user = await this.actor(req); this.send(res, await this.service.detail(user.id, inventoryIdDto.parse(req.params.inventoryId))); };
  movements = async (req: Request, res: Response) => {
    const user = await this.actor(req), query = inventoryPageDto.parse(req.query);
    this.send(res, await this.service.movements(user.id, inventoryIdDto.parse(req.params.inventoryId), query.page, query.pageSize));
  };
  adjust = async (req: Request, res: Response) => {
    const user = await this.actor(req, 'PRODUCT.UPDATE');
    this.send(res, await this.service.adjust(user.id, inventoryIdDto.parse(req.params.inventoryId), adjustInventoryDto.parse(req.body), inventoryRequestKeyDto.parse(req.get('Idempotency-Key')), meta(req, res)));
  };
}
