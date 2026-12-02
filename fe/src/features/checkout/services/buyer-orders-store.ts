import type { Order } from '../types/checkout-types';

const BUYER_ORDERS_STORAGE_KEY = 'nexus.buyer.orders';

function isOrder(value: unknown): value is Order {
  if (typeof value !== 'object' || value === null) return false;
  const order = value as Partial<Order>;
  return typeof order.orderId === 'string'
    && typeof order.orderCode === 'string'
    && typeof order.status === 'string'
    && typeof order.paymentStatus === 'string'
    && typeof order.paymentId === 'string'
    && typeof order.paymentMethod === 'string'
    && typeof order.shippingMethod === 'string'
    && typeof order.createdAt === 'string'
    && typeof order.subtotal === 'number'
    && typeof order.shippingFee === 'number'
    && typeof order.totalAmount === 'number';
}

export function getBuyerOrders(): Order[] {
  const rawOrders = window.localStorage.getItem(BUYER_ORDERS_STORAGE_KEY);
  if (rawOrders === null) return [];

  const parsed: unknown = JSON.parse(rawOrders);
  if (!Array.isArray(parsed) || !parsed.every(isOrder)) {
    throw new Error('Dữ liệu đơn hàng đã lưu không hợp lệ.');
  }
  return parsed;
}

export function saveBuyerOrders(newOrders: Order[]): void {
  const existingOrders = getBuyerOrders();
  const mergedOrders = [...newOrders, ...existingOrders.filter(
    existing => !newOrders.some(order => order.orderId === existing.orderId),
  )];
  window.localStorage.setItem(BUYER_ORDERS_STORAGE_KEY, JSON.stringify(mergedOrders));
}
