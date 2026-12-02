import type { Request, Response } from 'express';
import { AppError } from '../../shared/errors.js';
import { bearer, meta } from '../user/controllers/auth.controller.js';
import type { AuthService } from '../user/services/auth.service.js';
import { createSellerProductDto, productRequestKeyDto, sellerProductQueryDto, updateProductStatusDto, updateSellerProductDto } from './seller-product-dto.js';
import type { SellerProductService } from './seller-product-service.js';

export class SellerProductController {
  constructor(private auth: AuthService, private service: SellerProductService) {}
  private async actor(req: Request, permission: string) {
    const { user } = await this.auth.authenticate(bearer(req));
    if (!user.roles.includes('SELLER') || !user.permissions.includes(permission)) throw new AppError(403,'PRODUCT_FORBIDDEN','Bạn chưa được cấp quyền thao tác sản phẩm của Seller.');
    return user.id;
  }
  private send(res: Response, data: unknown, status = 200, message = 'Success') {
    res.status(status).json({statusCode:status,message:status===201?'Đã tạo sản phẩm thành công.':message,data,timestamp:new Date().toISOString(),traceId:res.locals.traceId});
  }
  list = async (req: Request, res: Response) => {
    const sellerId = await this.actor(req,'PRODUCT.LIST');
    this.send(res,await this.service.list(sellerId,sellerProductQueryDto.parse(req.query)));
  };
  getDetail = async (req: Request, res: Response) => {
    const sellerId = await this.actor(req,'PRODUCT.LIST');
    this.send(res,await this.service.getById(sellerId,String(req.params.productId)));
  };
  update = async (req: Request, res: Response) => {
    const sellerId = await this.actor(req,'PRODUCT.UPDATE');
    const input = updateSellerProductDto.parse(req.body);
    const updated = await this.service.update(sellerId,String(req.params.productId),input,meta(req,res));
    this.send(res,updated,200,'Cập nhật sản phẩm thành công.');
  };
  updateStatus = async (req: Request, res: Response) => {
    const sellerId = await this.actor(req,'PRODUCT.UPDATE');
    const { status } = updateProductStatusDto.parse(req.body);
    const result = await this.service.updateStatus(sellerId,String(req.params.productId),status,meta(req,res));
    this.send(res,result,200,status==='ACTIVE'?'Đã mở bán sản phẩm thành công.':'Đã ẩn sản phẩm thành công.');
  };
  delete = async (req: Request, res: Response) => {
    const sellerId = await this.actor(req,'PRODUCT.DELETE');
    const result = await this.service.delete(sellerId,String(req.params.productId),meta(req,res));
    this.send(res,result,200,'Đã xóa sản phẩm thành công.');
  };
  options = async (req: Request, res: Response) => {
    await this.actor(req,'PRODUCT.CREATE');
    this.send(res,await this.service.options());
  };
  authorizeUpload = async (req: Request, _res: Response, next: import('express').NextFunction) => {
    await this.actor(req, 'PRODUCT.CREATE'); next();
  };
  uploadImage = async (req: Request, res: Response) => {
    const data = await this.service.uploadImage(req.body, req.get('Content-Type')?.split(';')[0]?.trim() ?? '');
    res.status(201).json({ statusCode: 201, message: 'Đã tải ảnh lên Cloudinary.', data, timestamp: new Date().toISOString(), traceId: res.locals.traceId });
  };
  readImage = async (req: Request, res: Response) => {
    const image = await this.service.readImage(String(req.params.name));
    res.setHeader('Content-Type', image.type);
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Cross-Origin-Resource-Policy', 'same-origin');
    res.send(image.bytes);
  };
  create = async (req: Request, res: Response) => {
    const sellerId = await this.actor(req,'PRODUCT.CREATE');
    const input = createSellerProductDto.parse(req.body);
    const key = productRequestKeyDto.parse(req.get('Idempotency-Key'));
    this.send(res,await this.service.create(sellerId,input,key,meta(req,res)),201);
  };
}
