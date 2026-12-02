import type { RequestMeta } from '../user/types/auth.js';

export interface CartRow { cartId: string; revision: string; expired: boolean; currency: string }
export interface CartSku {
  skuId: string; productId: string; name: string; brand: string; sellerName: string;
  imageUrl: string | null; variantLabel: string; unitPrice: string; maxQuantity: number; active: boolean;
}
export interface CartLine extends CartSku { cartItemId: string; quantity: number }
export interface CartSnapshot {
  cartId: string; revision: number; currency: 'VND'; itemCount: number; totalQuantity: number;
  items: (Omit<CartLine, 'active'> & { availability: 'AVAILABLE' | 'OUT_OF_STOCK' | 'UNAVAILABLE'; unavailableReason: string | null; lineTotal: string })[];
  subtotal: string; tax: string | null; discount: string | null; shippingFee: string | null;
  totalAmount: string; checkoutAllowed: boolean;
}
export interface CartTx {
  lockUser(userId: string): Promise<void>;
  expirationDays(): Promise<number>;
  activeCart(userId: string): Promise<CartRow | null>;
  create(userId: string, days: number): Promise<CartRow>;
  expire(cartId: string): Promise<void>;
  touch(cartId: string, days: number): Promise<CartRow>;
  lines(userId: string, cartId: string): Promise<CartLine[]>;
  sku(skuId: string): Promise<CartSku | null>;
  item(userId: string, cartId: string, itemId: string): Promise<{ skuId: string; quantity: number } | null>;
  upsert(cartId: string, skuId: string, quantity: number, price: string): Promise<void>;
  remove(cartId: string, itemId: string): Promise<void>;
  event(userId: string, cartId: string, event: string, meta: RequestMeta): Promise<void>;
}
export interface CartStore { transaction<T>(work: (tx: CartTx) => Promise<T>): Promise<T> }
