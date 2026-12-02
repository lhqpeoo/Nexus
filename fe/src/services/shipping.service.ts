import { request } from '../api/client';
import type { ApiEnvelope } from '../features/checkout/types/checkout-types';

export type CarrierCode = 'GHN' | 'GHTK';
export type ShipmentStatus = 'READY_FOR_PICKUP' | 'PICKING' | 'PICKED_UP' | 'IN_TRANSIT' | 'DELIVERED' | 'FAILED' | 'RETURNED' | 'CANCELLED';

export interface ShippingRecipient {
  recipientName: string;
  phone: string;
  addressLine: string;
  district?: string;
  province?: string;
}

export interface ShippingProduct {
  productName: string;
  skuCode: string;
  quantity: number;
  orderItemId?: string;
  imageUrl?: string | null;
}

export interface ShipmentHistory {
  historyId: string;
  eventKey: string;
  status: ShipmentStatus;
  description: string;
  location: string | null;
  occurredAt: string;
}

export interface Shipment {
  shipmentId: string;
  shipmentCode: string;
  orderId: string;
  orderCode: string;
  carrierCode: CarrierCode;
  serviceType: string;
  trackingNumber: string;
  shippingFee: number;
  status: ShipmentStatus;
  estimatedDeliveryAt: string;
  shippedAt: string | null;
  deliveredAt: string | null;
  recipient: ShippingRecipient;
  products: ShippingProduct[];
  failureReason: string | null;
  createdAt: string;
  updatedAt: string;
  history: ShipmentHistory[];
}

export interface EligibleShippingOrder {
  orderId: string;
  orderCode: string;
  status: string;
  shippingMethod: CarrierCode;
  shippingFee: number;
  subtotal: number;
  itemsCount: number;
  recipient: ShippingRecipient;
  products?: { orderItemId: string; productName: string; imageUrl: string | null }[];
}

export interface ShippingQuote {
  carrierCode: CarrierCode;
  serviceType: string;
  shippingFee: number;
  estimatedDaysMin: number;
  estimatedDaysMax: number;
  feeSource: 'ORDER_CHECKOUT';
}

const basePath = '/seller/shipping';

export const shippingService = {
  async listShipments(signal?: AbortSignal): Promise<Shipment[]> {
    const response = await request<ApiEnvelope<Shipment[]>>(`${basePath}/shipments`, { signal }, true);
    return response.data;
  },

  async listEligibleOrders(signal?: AbortSignal): Promise<EligibleShippingOrder[]> {
    const response = await request<ApiEnvelope<EligibleShippingOrder[]>>(`${basePath}/orders/eligible`, { signal }, true);
    return response.data;
  },

  async getShipment(shipmentId: string, signal?: AbortSignal): Promise<Shipment> {
    const response = await request<ApiEnvelope<Shipment>>(`${basePath}/shipments/${encodeURIComponent(shipmentId)}`, { signal }, true);
    return response.data;
  },

  async quote(orderId: string, signal?: AbortSignal): Promise<ShippingQuote[]> {
    const response = await request<ApiEnvelope<ShippingQuote[]>>(`${basePath}/quotes`, {
      method: 'POST', body: JSON.stringify({ orderId }), signal,
    }, true);
    return response.data;
  },

  async createShipment(orderId: string, carrierCode: CarrierCode, idempotencyKey: string, signal?: AbortSignal): Promise<Shipment> {
    const response = await request<ApiEnvelope<Shipment>>(`${basePath}/shipments`, {
      method: 'POST', headers: { 'Idempotency-Key': idempotencyKey }, signal,
      body: JSON.stringify({ orderId, carrierCode }),
    }, true);
    return response.data;
  },

  async updateStatus(shipmentId: string, status: ShipmentStatus, eventKey: string, note?: string, signal?: AbortSignal, ghnStatus?: string): Promise<Shipment> {
    const response = await request<ApiEnvelope<Shipment>>(`${basePath}/shipments/${encodeURIComponent(shipmentId)}/status`, {
      method: 'PATCH', body: JSON.stringify({ status, eventKey, note, ghnStatus, failureReason: status === 'FAILED' ? note : undefined }), signal,
    }, true);
    return response.data;
  },

  async updateGhnOrderStatus(orderId: string, status: ShipmentStatus, ghnStatus: string, signal?: AbortSignal): Promise<void> {
    await request<ApiEnvelope<unknown>>(`/shipping/orders/${encodeURIComponent(orderId)}/status`, {
      method: 'PATCH', body: JSON.stringify({ status, ghnStatus }), signal,
    }, true);
  },

};
