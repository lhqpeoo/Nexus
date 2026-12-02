import { apiClient } from '../../../api/api-client';
import type { AuctionCheckoutInput, AuctionCheckoutOptions } from '../types/auction-checkout-types';
import type { CheckoutResult } from '../types/checkout-types';
interface Envelope<T> { data: T }
export const auctionCheckoutService = {
  async options(id: string, signal?: AbortSignal, addressId?: string) {
    return (await apiClient.get<Envelope<AuctionCheckoutOptions>>(`/orders/auction/${encodeURIComponent(id)}/options`, {
      signal,
      params: addressId ? { addressId } : undefined,
    })).data.data;
  },
  async create(id: string, input: AuctionCheckoutInput, key: string, signal?: AbortSignal) { return (await apiClient.post<Envelope<CheckoutResult>>(`/orders/auction/${encodeURIComponent(id)}`, input, { headers: { 'Idempotency-Key': key }, signal })).data.data; },
};
