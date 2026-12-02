import { apiClient } from '../../../api/api-client';
import type {
  CreatedSellerProduct,
  CreateSellerProductInput,
  SellerProductPageData,
  SellerProductOptions,
  SellerProductDetailData,
  UpdateSellerProductInput,
} from '../types/seller-product-types';

interface Envelope<T> { data: T }

export const sellerProductService = {
  async uploadImage(file: File, signal?: AbortSignal) {
    return (await apiClient.post<Envelope<{ imageUrl: string; publicId: string }>>('/seller/products/images', file, {
      signal, timeout: 30000, headers: { 'Content-Type': file.type },
    })).data.data;
  },
  async options(signal?: AbortSignal) {
    return (await apiClient.get<Envelope<SellerProductOptions>>('/seller/products/options', { signal })).data.data;
  },
  async list(params: { page: number; q: string; status: string }, signal?: AbortSignal) {
    return (await apiClient.get<Envelope<SellerProductPageData>>('/seller/products', { params, signal })).data.data;
  },
  async getDetail(productId: string, signal?: AbortSignal) {
    return (await apiClient.get<Envelope<SellerProductDetailData>>(`/seller/products/${encodeURIComponent(productId)}`, { signal })).data.data;
  },
  async create(input: CreateSellerProductInput, requestKey: string) {
    return (await apiClient.post<Envelope<CreatedSellerProduct>>('/seller/products', input, {
      headers: { 'Idempotency-Key': requestKey },
    })).data.data;
  },
  async update(productId: string, input: UpdateSellerProductInput) {
    return (await apiClient.put<Envelope<SellerProductDetailData>>(`/seller/products/${encodeURIComponent(productId)}`, input)).data.data;
  },
  async updateStatus(productId: string, status: 'ACTIVE' | 'INACTIVE' | 'DRAFT') {
    return (await apiClient.patch<Envelope<{ productId: string; status: string }>>(`/seller/products/${encodeURIComponent(productId)}/status`, { status })).data.data;
  },
  async delete(productId: string) {
    return (await apiClient.delete<Envelope<{ productId: string; deleted: boolean }>>(`/seller/products/${encodeURIComponent(productId)}`)).data.data;
  },
};

