/** Monetary values are whole VND decimal strings; IDs remain opaque strings. */
export type CartMoney = string
export type CartAvailability = "AVAILABLE" | "OUT_OF_STOCK" | "UNAVAILABLE"

export interface CartItem {
  cartItemId: string
  skuId: string
  productId: string
  name: string
  brand: string
  sellerName: string
  imageUrl: string | null
  variantLabel: string
  quantity: number
  maxQuantity: number
  availability: CartAvailability
  unavailableReason: string | null
  unitPrice: CartMoney
  lineTotal: CartMoney
}

export interface Cart {
  cartId: string
  revision: number
  currency: "VND"
  /** Distinct lines, supplied by the server. */
  itemCount: number
  /** Total units, supplied by the server; used by the header badge. */
  totalQuantity: number
  items: CartItem[]
  subtotal: CartMoney
  tax: CartMoney | null
  discount: CartMoney | null
  shippingFee: CartMoney | null
  totalAmount: CartMoney
  checkoutAllowed: boolean
}

export interface CartApi {
  validate?(signal?: AbortSignal): Promise<Cart>
  get(signal?: AbortSignal): Promise<Cart>
  add(skuId: string, quantity: number, signal?: AbortSignal): Promise<Cart>
  update(
    cartItemId: string,
    quantity: number,
    signal?: AbortSignal,
  ): Promise<Cart>
  remove(cartItemId: string, signal?: AbortSignal): Promise<Cart>
}

export interface CartState {
  cart: Cart | null
  status: "idle" | "loading" | "ready" | "error"
  error: string
  errorCode: string
  notice: string
  draftQuantities: Readonly<Record<string, number>>
  pendingItemIds: readonly string[]
  removingItemIds: readonly string[]
  pendingSkuIds: readonly string[]
  isMutating: boolean
  isRefreshing: boolean
  isUpdating: boolean
  isValidating: boolean
}
