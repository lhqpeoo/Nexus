import { apiClient } from '../../../api/api-client';
import type { SellerOrderDetail, SellerOrderFilters, SellerOrderPage } from '../types/seller-order-types';
interface Envelope<T> { data: T }
export const sellerOrderService = {
  async list(filters: SellerOrderFilters,page: number,signal?: AbortSignal) {
    const params = Object.fromEntries(Object.entries({...filters,page,pageSize:10}).filter(([,value])=>value!==''));
    return (await apiClient.get<Envelope<SellerOrderPage>>('/seller/orders',{params,signal})).data.data;
  },
  async detail(id: string,signal?: AbortSignal) {
    return (await apiClient.get<Envelope<SellerOrderDetail>>(`/seller/orders/${encodeURIComponent(id)}`,{signal})).data.data;
  },
  async cancel(id: string,version: string,reason: string) {
    return (await apiClient.post<Envelope<{orderId:string;status:string}>>(`/seller/orders/${encodeURIComponent(id)}/cancel`,{version,reason})).data.data;
  },
  async dispatch(id: string,version: string,note: string,key: string) {
    return (await apiClient.post<Envelope<{orderId:string;status:string}>>(`/seller/orders/${encodeURIComponent(id)}/dispatch`,{version,note},{headers:{'Idempotency-Key':key}})).data.data;
  },
};
