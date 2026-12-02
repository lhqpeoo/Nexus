import { ApiError } from "../../../api/client"
import { normalizeVnd } from "../../../utils/currency"
import type { Cart, CartItem } from "../types/cart-types"

function record(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== "object" || Array.isArray(value))
    throw new TypeError()
  return value as Record<string, unknown>
}

function text(value: unknown, allowEmpty = false): string {
  if (typeof value !== "string" || (!allowEmpty && !value.trim()))
    throw new TypeError()
  return value
}

function integer(value: unknown, minimum = 0): number {
  if (
    typeof value !== "number" ||
    !Number.isSafeInteger(value) ||
    value < minimum
  )
    throw new TypeError()
  return value
}

function optionalMoney(value: unknown): string | null {
  return value === null ? null : normalizeVnd(value)
}

function mapItem(value: unknown): CartItem {
  const item = record(value)
  const availability = item.availability
  if (
    availability !== "AVAILABLE" &&
    availability !== "OUT_OF_STOCK" &&
    availability !== "UNAVAILABLE"
  ) {
    throw new TypeError()
  }
  const imageUrl = item.imageUrl === null ? null : text(item.imageUrl)
  // Only HTTP(S) or root-relative images from the proposed contract are accepted.
  if (
    imageUrl &&
    !/^https?:\/\//i.test(imageUrl) &&
    !/^\/(?!\/)/.test(imageUrl)
  )
    throw new TypeError()
  return {
    cartItemId: text(item.cartItemId),
    skuId: text(item.skuId),
    productId: text(item.productId),
    name: text(item.name),
    brand: text(item.brand, true),
    sellerName: text(item.sellerName),
    imageUrl,
    variantLabel: text(item.variantLabel, true),
    quantity: integer(item.quantity, 1),
    maxQuantity: integer(item.maxQuantity),
    availability,
    unavailableReason:
      item.unavailableReason === null ? null : text(item.unavailableReason),
    unitPrice: normalizeVnd(item.unitPrice),
    lineTotal: normalizeVnd(item.lineTotal),
  }
}

/** Validate API data; never derive line totals, totals, counts or checkout eligibility. */
export function mapCart(value: unknown): Cart {
  try {
    const cart = record(value)
    if (
      cart.currency !== "VND" ||
      !Array.isArray(cart.items) ||
      typeof cart.checkoutAllowed !== "boolean"
    ) {
      throw new TypeError()
    }
    const items = cart.items.map(mapItem)
    if (new Set(items.map((item) => item.cartItemId)).size !== items.length)
      throw new TypeError()
    return {
      cartId: text(cart.cartId),
      revision: integer(cart.revision),
      currency: "VND",
      itemCount: integer(cart.itemCount),
      totalQuantity: integer(cart.totalQuantity),
      items,
      subtotal: normalizeVnd(cart.subtotal),
      tax: optionalMoney(cart.tax),
      discount: optionalMoney(cart.discount),
      shippingFee: optionalMoney(cart.shippingFee),
      totalAmount: normalizeVnd(cart.totalAmount),
      checkoutAllowed: cart.checkoutAllowed,
    }
  } catch {
    throw new ApiError(
      502,
      "INVALID_CART_RESPONSE",
      "Dữ liệu giỏ hàng không hợp lệ. Vui lòng thử lại.",
    )
  }
}
