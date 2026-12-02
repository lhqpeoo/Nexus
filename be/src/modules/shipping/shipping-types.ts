import type { CarrierCode, ShipmentStatus } from './shipping-dto.js';

export interface ShipmentHistoryRecord {
  historyId: string;
  eventKey: string;
  status: ShipmentStatus;
  description: string;
  location: string | null;
  occurredAt: string;
}

export interface ShipmentProductRecord {
  productName: string;
  skuCode: string;
  quantity: number;
  orderItemId?: string;
  imageUrl?: string | null;
}

export interface EligibleShippingProduct {
  orderItemId: string;
  productName: string;
  imageUrl: string | null;
}

export interface ShipmentRecord {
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
  recipient: {
    recipientName: string;
    phone: string;
    addressLine: string;
    district?: string;
    province?: string;
    ghnDistrictId?: number | null;
    ghnWardCode?: string | null;
  };
  products: ShipmentProductRecord[];
  failureReason: string | null;
  createdAt: string;
  updatedAt: string;
  history: ShipmentHistoryRecord[];
}

export interface EligibleOrderRecord {
  orderId: string;
  orderCode: string;
  status: string;
  shippingMethod: CarrierCode;
  shippingFee: number;
  subtotal: number;
  itemsCount: number;
  recipient: ShipmentRecord['recipient'];
  paymentMethod?: string;
  totalAmount?: number;
  totalWeightGrams?: number;
  items?: Array<{
    name: string;
    code: string;
    quantity: number;
    price: number;
    weightGrams: number;
  }>;
}

export interface ShippingQuote {
  carrierCode: CarrierCode;
  serviceType: string;
  shippingFee: number;
  estimatedDaysMin: number;
  estimatedDaysMax: number;
  feeSource: 'ORDER_CHECKOUT';
}

export const ghnStatusToShipmentStatus: Readonly<Record<string, ShipmentStatus>> = {
  pending: 'READY_FOR_PICKUP',
  created: 'READY_FOR_PICKUP',
  ready_to_pick: 'READY_FOR_PICKUP',
  picking: 'PICKING',
  picked: 'PICKED_UP',
  picked_up: 'IN_TRANSIT',
  in_transit: 'IN_TRANSIT',
  storing: 'IN_TRANSIT',
  transporting: 'IN_TRANSIT',
  sorting: 'IN_TRANSIT',
  delivering: 'IN_TRANSIT',
  delivered: 'DELIVERED',
  delivery_fail: 'FAILED',
  failed_delivery: 'FAILED',
  waiting_to_return: 'FAILED',
  waiting_return: 'FAILED',
  return: 'RETURNED',
  return_transporting: 'RETURNED',
  return_sorting: 'RETURNED',
  returning: 'RETURNED',
  returned: 'RETURNED',
  cancel: 'CANCELLED',
  exception: 'CANCELLED',
  damage: 'CANCELLED',
  lost: 'CANCELLED',
  cancelled: 'CANCELLED',
};
