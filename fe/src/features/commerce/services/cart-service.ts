import { ApiError, request } from "../../../api/client"
import type { CartApi } from "../types/cart-types"
import { mapCart } from "./cart-mapper"

export function validateQuantity(quantity: number): void {
  if (!Number.isSafeInteger(quantity) || quantity < 1) {
    throw new ApiError(
      400,
      "INVALID_QUANTITY",
      "Số lượng phải là số nguyên lớn hơn 0.",
    )
  }
}

function validateId(value: string): void {
  if (!value.trim())
    throw new ApiError(
      400,
      "INVALID_ID",
      "Mã sản phẩm hoặc dòng giỏ hàng không hợp lệ.",
    )
}

export const isCartMockEnabled = (): boolean =>
  import.meta.env.VITE_USE_MOCK_API === "true" ||
  (import.meta.env.DEV && import.meta.env.VITE_ENABLE_DEMO === "true")

/** One service instance per signed-in cart scope. Never creates a guest cart. */
export function createCartService(): CartApi {
  let mock: Promise<CartApi> | undefined
  const requestTimeoutMs = 20_000
  const mockApi = () =>
    (mock ??= import("../../../mocks/cart").then((module) =>
      module.createMockCartApi(),
    ))
  const call = async (path: string, init: RequestInit, signal?: AbortSignal) => {
    const requestSignal = AbortSignal.any([
      AbortSignal.timeout(requestTimeoutMs),
      ...(signal ? [signal] : []),
    ])
    const response = await request<unknown>(path, { ...init, signal: requestSignal }, true)
    const payload = response && typeof response === 'object' && 'data' in response
      ? (response as { data: unknown }).data : response
    return mapCart(payload)
  }

  return {
    async validate(signal) {
      if (isCartMockEnabled()) return mapCart(await (await mockApi()).get(signal))
      return call('/cart/validate', { method: 'POST', body: '{}' }, signal)
    },
    async get(signal) {
      if (isCartMockEnabled())
        return mapCart(await (await mockApi()).get(signal))
      return call("/cart", {}, signal)
    },
    async add(skuId, quantity, signal) {
      validateId(skuId)
      validateQuantity(quantity)
      if (isCartMockEnabled())
        return mapCart(await (await mockApi()).add(skuId, quantity, signal))
      return call(
        "/cart/items",
        { method: "POST", body: JSON.stringify({ skuId, quantity }) },
        signal,
      )
    },
    async update(cartItemId, quantity, signal) {
      validateId(cartItemId)
      validateQuantity(quantity)
      if (isCartMockEnabled())
        return mapCart(
          await (await mockApi()).update(cartItemId, quantity, signal),
        )
      return call(
        `/cart/items/${encodeURIComponent(cartItemId)}`,
        {
          method: "PUT",
          body: JSON.stringify({ quantity }),
        },
        signal,
      )
    },
    async remove(cartItemId, signal) {
      validateId(cartItemId)
      if (isCartMockEnabled())
        return mapCart(await (await mockApi()).remove(cartItemId, signal))
      return call(
        `/cart/items/${encodeURIComponent(cartItemId)}`,
        { method: "DELETE" },
        signal,
      )
    },
  }
}
