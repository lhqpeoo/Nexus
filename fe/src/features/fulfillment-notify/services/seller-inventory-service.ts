import { apiClient } from '../../../api/api-client';
import type { AdjustInventoryInput, InventoryItem, InventoryOptions, InventoryOverview, InventoryPage, InventoryQuery, MovementPage } from '../types/seller-inventory-types';
interface Envelope<T> { data: T }
const base = '/seller/inventory';
export const sellerInventoryService = {
  async overview(signal?: AbortSignal) { return (await apiClient.get<Envelope<InventoryOverview>>(`${base}/overview`, { signal })).data.data; },
  async list(params: InventoryQuery, signal?: AbortSignal) { return (await apiClient.get<Envelope<InventoryPage>>(base, { params, signal })).data.data; },
  async options(signal?: AbortSignal) { return (await apiClient.get<Envelope<InventoryOptions>>(`${base}/options`, { signal })).data.data; },
  async detail(id: string, signal?: AbortSignal) { return (await apiClient.get<Envelope<InventoryItem>>(`${base}/${encodeURIComponent(id)}`, { signal })).data.data; },
  async movements(id: string, page: number, signal?: AbortSignal) {
    return (await apiClient.get<Envelope<MovementPage>>(`${base}/${encodeURIComponent(id)}/movements`, { params: { page }, signal })).data.data;
  },
  async adjust(id: string, input: AdjustInventoryInput, key: string, signal?: AbortSignal) {
    return (await apiClient.post<Envelope<InventoryItem>>(`${base}/${encodeURIComponent(id)}/adjustments`, input, { headers: { 'Idempotency-Key': key }, signal })).data.data;
  },
};
