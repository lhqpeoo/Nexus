import { beforeEach,describe,expect,it,vi } from 'vitest';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { AdminProductsPage } from '../src/pages/admin/AdminProductsPage';
import { AdminCategoriesPage } from '../src/pages/admin/AdminCategoriesPage';
import { AdminProductDetail } from '../src/features/catalog/components/AdminProductDetail';
import { AdminProductForm } from '../src/features/catalog/components/AdminProductForm';
import { AdminProductProfilePage } from '../src/features/catalog/components/AdminProductProfilePage';
import { AdminProductMediaFields } from '../src/features/catalog/components/AdminProductMediaFields';
import { adminCatalogService } from '../src/features/catalog/services/admin-catalog-service';
import { apiClient } from '../src/api/api-client';
const mock=vi.hoisted(()=>({permissions:null as string[]|null,state:{data:null as unknown,loading:false,error:'',refresh:vi.fn()}}));
vi.mock('../src/features/catalog/hooks/use-admin-catalog',()=>({useCatalogPermissions:()=>(permission:string)=>mock.permissions===null||mock.permissions.includes(permission),useCatalogSearch:(v:string)=>v,useAdminCatalog:()=>mock.state}));
beforeEach(()=>{vi.restoreAllMocks();mock.permissions=null;mock.state={data:null,loading:false,error:'',refresh:vi.fn()};});
describe('Admin catalog real API UI',()=>{
  it('renders empty products and categories without demo, commission or fake moderation',()=>{
    mock.state.data={items:[],totalItems:0,page:1,pageSize:12,totalPages:0};
    // Category lookup and product listing share a hook; use a blank lookup for this render.
    const hookData=mock.state.data as {items:unknown[];map?:()=>unknown[]};hookData.map=()=>[];
    let html=renderToStaticMarkup(createElement(AdminProductsPage));expect(html).toContain('No Data');expect(html).not.toContain('Rolex');expect(html).not.toContain('kiểm duyệt');
    mock.state.data=[];html=renderToStaticMarkup(createElement(AdminCategoriesPage));expect(html).toContain('No Data');expect(html).not.toContain('KYC');expect(html).not.toContain('VAT');
  });
  it('renders hierarchy and actual counts from API',()=>{
    mock.state.data=[{categoryId:'root',parentCategoryId:null,categoryName:'Điện tử',categorySlug:'electronics',description:'',sortOrder:0,status:'ACTIVE',productCount:4},{categoryId:'child',parentCategoryId:'root',categoryName:'Máy ảnh',categorySlug:'camera',description:'',sortOrder:0,status:'ACTIVE',productCount:2}];
    const html=renderToStaticMarkup(createElement(AdminCategoriesPage));expect(html).toContain('Điện tử › Máy ảnh');expect(html).not.toContain('commission');
    expect(html).toContain('2 danh mục');
    expect(html).toMatch(/tabular-nums[^>]*>4<\/span>/);
    expect(html).toContain('aria-label="Trạng thái danh mục"');
    expect(html).toContain('Danh mục gốc');
  });
  it('shows loading and API failure instead of fake success',()=>{
    mock.state.loading=true;expect(renderToStaticMarkup(createElement(AdminCategoriesPage))).toContain('Đang tải');
    mock.state={...mock.state,loading:false,error:'Backend unavailable'};const html=renderToStaticMarkup(createElement(AdminCategoriesPage));expect(html).toContain('Backend unavailable');expect(html).toContain('Thử lại');
  });
  it('shows actual product details, currency and SKU',()=>{
    const html=renderToStaticMarkup(createElement(AdminProductDetail,{product:{productId:'public-id',sellerId:'seller',sellerName:'Real Seller',categoryId:'category',categoryName:'Real Category',productName:'Real Product',basePrice:'150000',status:'DRAFT',listingType:'FIXED_PRICE',imageUrl:null,createdAt:'2030-01-01T00:00:00Z',description:'Real description',conditionType:'NEW',brand:'Brand',weightGrams:200,images:[],skus:[{skuCode:'REAL-SKU',variantName:'Red',price:'150000',status:'ACTIVE'}]},onClose:vi.fn()}));
    for(const value of ['Real Product','Real Seller','REAL-SKU','150.000','Real description'])expect(html).toContain(value);
  });
  it('keeps weight optional and permits adding more than fifty SKU rows',()=>{
    mock.state.data={sellers:[],maxImages:5};
    const html=renderToStaticMarkup(createElement(AdminProductForm,{product:null,categories:[],onClose:vi.fn(),onSaved:vi.fn()}));
    const weight=html.match(/Khối lượng[^<]*<input([^>]*)>/)?.[1];expect(weight).toBeDefined();expect(weight).not.toContain('required');expect(weight).toContain('value=""');
    const form={sellerId:'seller',categoryId:'category',productName:'Product',description:'Description',basePrice:'100',status:'DRAFT',listingType:'FIXED_PRICE',conditionType:'NEW',brand:'',weightGrams:null,images:[],skus:Array.from({length:51},(_,i)=>({skuCode:`SKU-${i}`,variantName:`Variant ${i}`,price:'100',status:'ACTIVE'}))};
    const media=renderToStaticMarkup(createElement(AdminProductMediaFields,{form,onChange:vi.fn(),busy:false,maxImages:5,onBusy:vi.fn()}));
    const button=media.match(/<button([^>]*)>Thêm phiên bản<\/button>/)?.[1];expect(button).toBeDefined();expect(button).not.toMatch(/\sdisabled(?:=|\s|$)/);
  });
  it('offers editing without requiring the detail VIEW permission',()=>{
    mock.permissions=['PRODUCT.LIST','PRODUCT.UPDATE'];mock.state.data={items:[{productId:'public-id',productName:'Product',basePrice:'100',status:'DRAFT',listingType:'FIXED_PRICE',createdAt:'2030-01-01T00:00:00Z'}],totalItems:1,page:1,pageSize:12,totalPages:1,map:()=>[]};
    const html=renderToStaticMarkup(createElement(AdminProductsPage));expect(html).toContain('href="/admin/products?id=public-id"');expect(html).not.toContain('>Sửa</button>');expect(html).not.toContain('>Chi tiết</button>');
  });
  it('shows only the product row actions allowed by permissions',()=>{
    mock.state.data={items:[{productId:'public-id',productName:'Product',basePrice:'100',status:'DRAFT',listingType:'FIXED_PRICE',createdAt:'2030-01-01T00:00:00Z'}],totalItems:1,page:1,pageSize:12,totalPages:1,map:()=>[]};
    mock.permissions=['PRODUCT.LIST','PRODUCT.VIEW','PRODUCT.DELETE'];
    let html=renderToStaticMarkup(createElement(AdminProductsPage));
    expect(html).toContain('href="/admin/products?id=public-id&amp;view=1"');
    expect(html).toContain('aria-label="Xóa Product"');
    expect(html).not.toContain('aria-label="Sửa Product"');
    mock.permissions=['PRODUCT.LIST'];html=renderToStaticMarkup(createElement(AdminProductsPage));
    expect(html).not.toContain('aria-label="Xóa Product"');
    expect(html).not.toContain('href="/admin/products?id=public-id');
  });
  it('renders product details without edit controls when opened through the view action',()=>{
    mock.permissions=['PRODUCT.VIEW','PRODUCT.UPDATE'];
    mock.state.data={productId:'public-id',sellerId:'seller',sellerName:'Real Seller',categoryId:'category',categoryName:'Real Category',productName:'Real Product',basePrice:'150000',status:'DRAFT',listingType:'FIXED_PRICE',createdAt:'2030-01-01T00:00:00Z',description:'Real description',conditionType:'NEW',brand:'Brand',weightGrams:200,images:[],skus:[]};
    const html=renderToStaticMarkup(createElement(AdminProductProfilePage,{productId:'public-id',viewOnly:true}));
    expect(html).toContain('Hồ sơ sản phẩm');expect(html).toContain('Real description');expect(html).not.toContain('<dialog');expect(html).not.toContain('Lưu sản phẩm');
  });
  it('reuses the full product form inline without opening a second dialog',()=>{
    mock.state.data={sellers:[],maxImages:5};
    const html=renderToStaticMarkup(createElement(AdminProductForm,{inline:true,product:null,categories:[],onClose:vi.fn(),onSaved:vi.fn()}));
    expect(html).toContain('<form');expect(html).toContain('Lưu sản phẩm');expect(html).not.toContain('<dialog');
  });
  it('routes reads/mutations to Admin API with abort signals and upload content type',async()=>{
    const get=vi.spyOn(apiClient,'get').mockResolvedValue({data:{data:[]}}),post=vi.spyOn(apiClient,'post').mockResolvedValue({data:{data:{imageUrl:'https://example.org/p.png'}}}),remove=vi.spyOn(apiClient,'delete').mockResolvedValue({data:{}});
    const signal=new AbortController().signal;await adminCatalogService.categories(signal);expect(get).toHaveBeenCalledWith('/admin/catalog/categories',{signal});
    await adminCatalogService.products({q:'camera',status:'ALL',categoryId:'',listingType:'',sort:'name',page:1},signal);expect(get).toHaveBeenLastCalledWith('/admin/catalog/products',{signal,params:expect.objectContaining({q:'camera',sort:'name',pageSize:12,categoryId:undefined})});
    await adminCatalogService.saveCategory(null,{categoryName:'New',description:'',parentCategoryId:null,sortOrder:0,status:'ACTIVE'});expect(post).toHaveBeenCalledWith('/admin/catalog/categories',expect.objectContaining({categoryName:'New'}));
    await adminCatalogService.remove('products','uuid');expect(remove).toHaveBeenCalledWith('/admin/catalog/products/uuid');
    await adminCatalogService.category('uuid',signal,true);expect(get).toHaveBeenLastCalledWith('/admin/catalog/categories/uuid/edit',{signal});
    await adminCatalogService.product('uuid',signal,true);expect(get).toHaveBeenLastCalledWith('/admin/catalog/products/uuid/edit',{signal});
  });
});
