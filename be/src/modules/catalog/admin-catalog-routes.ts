import { Router,raw,type ErrorRequestHandler } from 'express';
import { rateLimit } from 'express-rate-limit';
import { ZodError } from 'zod';
import { AppError } from '../../shared/errors.js';
import type { AuthService } from '../user/services/auth.service.js';
import type { AdminCatalogService } from './admin-catalog-service.js';
import { AdminCatalogController } from './admin-catalog-controller.js';
export function adminCatalogRouter(auth:AuthService,service:AdminCatalogService){
  const router=Router(),c=new AdminCatalogController(auth,service);
  router.use(rateLimit({windowMs:60000,limit:120,standardHeaders:'draft-8',legacyHeaders:false,
    handler:(_req,_res,next)=>next(new AppError(429,'RATE_LIMITED','Quá nhiều yêu cầu. Vui lòng thử lại sau.'))}));
  router.get('/categories',c.categories);router.get('/categories/:id/edit',c.editCategory);router.get('/categories/:id',c.category);
  router.post('/categories',c.saveCategory(false));router.put('/categories/:id',c.saveCategory(true));router.delete('/categories/:id',c.delete('CATEGORY'));
  router.get('/products/options',c.options);
  router.get('/products/categories',c.productCategories);
  router.post('/products/images',c.authorizeUpload,raw({type:['image/jpeg','image/png','image/webp'],limit:'5mb'}),c.upload);
  router.get('/products',c.products);router.get('/products/:id/edit',c.editProduct);router.get('/products/:id',c.product);
  router.post('/products',c.saveProduct(false));router.put('/products/:id',c.saveProduct(true));router.delete('/products/:id',c.delete('PRODUCT'));
  const errors:ErrorRequestHandler=(error:unknown,_req,res,next)=>{
    if(error&&typeof error==='object'&&'type' in error&&error.type==='entity.too.large')error=new AppError(413,'IMAGE_TOO_LARGE','Mỗi ảnh tối đa 5 MB.');
    if(!(error instanceof AppError)&&!(error instanceof ZodError))return next(error);
    const status=error instanceof AppError?error.status:400;
    res.status(status).json({statusCode:status,code:error instanceof AppError?error.code:'VALIDATION_ERROR',message:error instanceof AppError?error.message:'Dữ liệu chưa hợp lệ.',data:null,timestamp:new Date().toISOString(),traceId:res.locals.traceId,
      ...(error instanceof ZodError?{errors:error.issues.map(i=>({field:i.path.join('.'),message:i.message}))}:{})});
  };router.use(errors);return router;
}
