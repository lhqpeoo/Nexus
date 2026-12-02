import { ApiError } from '../../../api/client';
import { vietnamDateTime } from '../../../utils/date-time';
import type { EligibleShippingOrder, ShipmentStatus } from '../../../services/shipping.service';

export const labels: Record<ShipmentStatus, string> = {
  READY_FOR_PICKUP: 'Chờ lấy',
  PICKING: 'Đang vận chuyển',
  PICKED_UP: 'Đang vận chuyển',
  IN_TRANSIT: 'Đang vận chuyển',
  DELIVERED: 'Giao thành công',
  FAILED: 'Chờ xác nhận giao lại',
  RETURNED: 'Hoàn hàng',
  CANCELLED: 'Khác (Đã hủy)',
};

export const actionLabels: Partial<Record<ShipmentStatus, string>> = {
  IN_TRANSIT: 'Đang vận chuyển',
  DELIVERED: 'Giao thành công',
  FAILED: 'Chờ xác nhận giao lại',
  RETURNED: 'Hoàn hàng',
  CANCELLED: 'Khác (Hủy vận đơn)',
};

export const transitions: Record<ShipmentStatus, ShipmentStatus[]> = {
  READY_FOR_PICKUP: ['PICKING', 'PICKED_UP', 'CANCELLED'],
  PICKING: ['PICKED_UP'],
  PICKED_UP: ['IN_TRANSIT', 'DELIVERED', 'FAILED'],
  IN_TRANSIT: ['DELIVERED', 'FAILED'],
  DELIVERED: [],
  FAILED: ['IN_TRANSIT', 'RETURNED'],
  RETURNED: [],
  CANCELLED: [],
};

export type GhnStagingStatus =
  | 'IN_TRANSIT'
  | 'DELIVERED'
  | 'FAILED_DELIVERY'
  | 'RETURNED'
  | 'CANCELLED';

export interface GhnSimulationAction {
  status: ShipmentStatus;
  ghnStatus: GhnStagingStatus;
  label: string;
}

export const sellerStatusActions: GhnSimulationAction[] = [
  { status: 'IN_TRANSIT', ghnStatus: 'IN_TRANSIT', label: 'Đang vận chuyển' },
  { status: 'DELIVERED', ghnStatus: 'DELIVERED', label: 'Giao thành công' },
  { status: 'FAILED', ghnStatus: 'FAILED_DELIVERY', label: 'Chờ xác nhận giao lại' },
  { status: 'RETURNED', ghnStatus: 'RETURNED', label: 'Hoàn hàng' },
  { status: 'CANCELLED', ghnStatus: 'CANCELLED', label: 'Khác (Hủy vận đơn)' },
];

export function isMockGhnTrackingNumber(trackingNumber: string): boolean {
  return /^NX-MVP-[A-F0-9]{12}$/i.test(trackingNumber) ||
    /^GHN-[A-F0-9]{8}$/i.test(trackingNumber);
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

export function canonicalShipmentStatus(status: string): ShipmentStatus | null {
  const normalized = status.trim().toUpperCase();
  if (Object.prototype.hasOwnProperty.call(labels, normalized)) return normalized as ShipmentStatus;
  if (['SHIPPING', 'DELIVERING', 'TRANSIT', 'PICKED_UP'].includes(normalized)) return 'IN_TRANSIT';
  if (normalized === 'DONE') return 'DELIVERED';
  return ghnStatusToShipmentStatus[normalized.toLowerCase()] ?? null;
}

export type PendingOperation =
  | { kind: 'create'; order: EligibleShippingOrder; idempotencyKey: string }
  | { kind: 'status'; shipmentId: string; status: ShipmentStatus; eventKey: string; note?: string; ghnStatus?: GhnStagingStatus };

export const money = (amount: number) => `${amount.toLocaleString('vi-VN')} ₫`;
export const dateTime = vietnamDateTime;

export function errorMessage(error: unknown) {
  if (error instanceof ApiError) return error.message;
  return error instanceof Error ? error.message : 'Đã xảy ra lỗi, vui lòng thử lại.';
}

export function normalizeSearchText(value: string) {
  return value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLocaleLowerCase().trim();
}

export function isDefinitiveShippingError(error: unknown): boolean {
  // Timeouts, throttling and server errors may have committed. Retry those with the same key.
  return error instanceof ApiError && error.status >= 400 && error.status < 500
    && ![408, 425, 429].includes(error.status);
}
