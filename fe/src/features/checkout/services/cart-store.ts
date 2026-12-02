import type { CartLine } from '../types/checkout-types';

const CART_KEY = 'nexus_buyer_cart';

function isCartLine(value: unknown): value is CartLine {
  if (!value || typeof value !== 'object') return false;
  const line = value as Record<string, unknown>;
  return typeof line.skuId === 'string'
    && /^\d+$/.test(line.skuId)
    && Number.isInteger(line.quantity)
    && (line.quantity as number) > 0
    && typeof line.productName === 'string'
    && typeof line.skuCode === 'string'
    && typeof line.sellerName === 'string'
    && typeof line.unitPrice === 'number'
    && Number.isFinite(line.unitPrice)
    && (line.imageUrl === null || typeof line.imageUrl === 'string');
}

export function getCartItems(): CartLine[] {
  const raw = localStorage.getItem(CART_KEY);
  if (!raw) return [];
  const parsed: unknown = JSON.parse(raw);
  if (!Array.isArray(parsed) || !parsed.every(isCartLine)) {
    throw new Error('Dữ liệu giỏ hàng không hợp lệ. Hãy xóa giỏ hàng và thêm sản phẩm lại.');
  }
  return parsed;
}

export function saveCartItems(items: CartLine[]): void {
  localStorage.setItem(CART_KEY, JSON.stringify(items));
  window.dispatchEvent(new Event('nexus:cart-changed'));
}

export function clearCartItems(): void {
  localStorage.removeItem(CART_KEY);
  window.dispatchEvent(new Event('nexus:cart-changed'));
}

export function addCartItem(item: CartLine): void {
  const current = getCartItems();
  const existing = current.find(line => line.skuId === item.skuId);
  if (existing) {
    saveCartItems(current.map(line => line.skuId === item.skuId
      ? { ...line, quantity: Math.min(99, line.quantity + item.quantity) }
      : line));
    return;
  }
  saveCartItems([...current, item]);
}
