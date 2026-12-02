import type { Request,Response,NextFunction } from 'express';
import type { AuthService } from '../user/services/auth.service.js';
import { bearer,meta } from '../user/controllers/auth.controller.js';
import { AppError } from '../../shared/errors.js';
import { catalogId,catalogQueryDto,categoryInputDto,productInputDto } from './admin-catalog-dto.js';
import type { AdminCatalogService } from './admin-catalog-service.js';
export class AdminCatalogController {
  constructor(private auth:AuthService,private service:AdminCatalogService){}
  private async actor(req:Request,permission:string|string[]){
    const {user}=await this.auth.authenticate(bearer(req));
    if(!user.roles.includes('ADMIN')||!(Array.isArray(permission)?permission:[permission]).some(p=>user.permissions.includes(p)))throw new AppError(403,'CATALOG_FORBIDDEN','Bạn không có quyền thực hiện thao tác này.');
    return user.id;
  }
  private send(res:Response,data:unknown,status=200){res.status(status).json({statusCode:status,message:'Success',data,timestamp:new Date().toISOString(),traceId:res.locals.traceId});}
  categories=async(req:Request,res:Response)=>{await this.actor(req,'CATEGORY.LIST');this.send(res,await this.service.categories());};
  category=async(req:Request,res:Response)=>{await this.actor(req,'CATEGORY.VIEW');const id=catalogId.parse(req.params.id);const row=(await this.service.categories()).find(r=>r.categoryId===id);if(!row)throw new AppError(404,'CATEGORY_NOT_FOUND','Không tìm thấy danh mục.');this.send(res,row);};
  editCategory=async(req:Request,res:Response)=>{await this.actor(req,'CATEGORY.UPDATE');const id=catalogId.parse(req.params.id);const row=(await this.service.categories()).find(r=>r.categoryId===id);if(!row)throw new AppError(404,'CATEGORY_NOT_FOUND','Không tìm thấy danh mục.');this.send(res,row);};
  saveCategory=(update:boolean)=>async(req:Request,res:Response)=>{
    const actor=await this.actor(req,update?'CATEGORY.UPDATE':'CATEGORY.CREATE');
    this.send(res,await this.service.saveCategory(actor,update?catalogId.parse(req.params.id):null,categoryInputDto.parse(req.body),meta(req,res)),update?200:201);
  };
  products=async(req:Request,res:Response)=>{await this.actor(req,'PRODUCT.LIST');this.send(res,await this.service.list(catalogQueryDto.parse(req.query)));};
  productCategories=async(req:Request,res:Response)=>{await this.actor(req,['PRODUCT.LIST','PRODUCT.CREATE','PRODUCT.UPDATE']);this.send(res,await this.service.productCategories());};
  product=async(req:Request,res:Response)=>{await this.actor(req,'PRODUCT.VIEW');this.send(res,await this.service.detail(catalogId.parse(req.params.id)));};
  editProduct=async(req:Request,res:Response)=>{await this.actor(req,'PRODUCT.UPDATE');this.send(res,await this.service.detail(catalogId.parse(req.params.id)));};
  options=async(req:Request,res:Response)=>{await this.actor(req,['PRODUCT.CREATE','PRODUCT.UPDATE']);this.send(res,await this.service.options());};
  saveProduct=(update:boolean)=>async(req:Request,res:Response)=>{
    const actor=await this.actor(req,update?'PRODUCT.UPDATE':'PRODUCT.CREATE');
    this.send(res,await this.service.saveProduct(actor,update?catalogId.parse(req.params.id):null,productInputDto.parse(req.body),meta(req,res)),update?200:201);
  };
  delete=(kind:'PRODUCT'|'CATEGORY')=>async(req:Request,res:Response)=>{
    const actor=await this.actor(req,`${kind}.DELETE`);this.send(res,await this.service.delete(actor,kind,catalogId.parse(req.params.id),meta(req,res)));
  };
  authorizeUpload=async(req:Request,_res:Response,next:NextFunction)=>{await this.actor(req,['PRODUCT.CREATE','PRODUCT.UPDATE']);next();};
  upload=async(req:Request,res:Response)=>{this.send(res,await this.service.upload(req.body,req.get('Content-Type')?.split(';')[0]?.trim()??''),201);};
}
