import { apiClient,ApiError } from '../../../api/api-client';
import type { AdminCategory,AdminProductDetail,CategoryInput,ProductInput,CatalogPage,ProductFilters,CatalogOptions,ProductCategoryOption } from '../types/admin-catalog-types';
const root='/admin/catalog';
export const adminCatalogService={
  async categories(signal?:AbortSignal){return (await apiClient.get<{data:AdminCategory[]}>(`${root}/categories`,{signal})).data.data;},
  async productCategories(signal?:AbortSignal){return (await apiClient.get<{data:ProductCategoryOption[]}>(`${root}/products/categories`,{signal})).data.data;},
  async category(id:string,signal?:AbortSignal,edit=false){return (await apiClient.get<{data:AdminCategory}>(`${root}/categories/${id}${edit?'/edit':''}`,{signal})).data.data;},
  async products(filters:ProductFilters,signal?:AbortSignal){
    return (await apiClient.get<{data:CatalogPage}>(`${root}/products`,{signal,params:{...filters,pageSize:12,categoryId:filters.categoryId||undefined,listingType:filters.listingType||undefined}})).data.data;
  },
  async product(id:string,signal?:AbortSignal,edit=false){return (await apiClient.get<{data:AdminProductDetail}>(`${root}/products/${id}${edit?'/edit':''}`,{signal})).data.data;},
  async options(signal?:AbortSignal){return (await apiClient.get<{data:CatalogOptions}>(`${root}/products/options`,{signal})).data.data;},
  async saveCategory(id:string|null,input:CategoryInput){return id?apiClient.put(`${root}/categories/${id}`,input):apiClient.post(`${root}/categories`,input);},
  async saveProduct(id:string|null,input:ProductInput){return id?apiClient.put(`${root}/products/${id}`,input):apiClient.post(`${root}/products`,input);},
  async remove(kind:'products'|'categories',id:string){return apiClient.delete(`${root}/${kind}/${id}`);},
  async upload(file:File){return (await apiClient.post<{data:{imageUrl:string}}>(`${root}/products/images`,file,{headers:{'Content-Type':file.type}})).data.data;},
};
export function catalogError(error:unknown){
  if(error instanceof ApiError&&error.errors?.length)return error.errors.map(e=>`${e.field}: ${e.message}`).join(' · ');
  return error instanceof Error?error.message:'Không thể xử lý yêu cầu. Vui lòng thử lại.';
}
