import { ApiError } from "../../../api/client"
import { validateQuantity } from "../services/cart-service"
import type { Cart, CartApi, CartState } from "../types/cart-types"

const initialState = (): CartState => ({
  cart: null,
  status: "idle",
  error: "",
  errorCode: "",
  notice: "",
  draftQuantities: {},
  pendingItemIds: [],
  removingItemIds: [],
  pendingSkuIds: [],
  isMutating: false,
  isRefreshing: false,
  isUpdating: false,
  isValidating: false,
})

/** Controlled server state scoped to one mounted, authenticated CartProvider. */
export class CartController {
  private state = initialState()
  private listeners = new Set<() => void>()
  private timers = new Map<string, ReturnType<typeof setTimeout>>()
  private pending = new Map<string, number>()
  private additions = new Map<string, Promise<boolean>>()
  private removing = new Set<string>()
  private requests = new Set<AbortController>()
  private tail: Promise<unknown> = Promise.resolve()
  private active = false
  private epoch = 0
  private updatePromise: Promise<boolean> | null = null
  private failures = 0

  constructor(private api: CartApi) {}

  getSnapshot = (): CartState => this.state
  subscribe = (listener: () => void): () => void => {
    this.listeners.add(listener)
    return () => {
      this.listeners.delete(listener)
    }
  }

  private publish(patch: Partial<CartState> = {}): void {
    const state = { ...this.state, ...patch }
    this.state = {
      ...state,
      pendingItemIds: [
        ...new Set([
          ...Object.keys(state.draftQuantities),
          ...[...this.pending.keys()]
            .filter((key) => key.startsWith("item:"))
            .map((key) => key.slice(5)),
        ]),
      ],
      removingItemIds: [...this.removing],
      pendingSkuIds: [...this.pending.keys()]
        .filter((key) => key.startsWith("sku:"))
        .map((key) => key.slice(4)),
      isMutating:
        Object.keys(state.draftQuantities).length > 0 ||
        [...this.pending.keys()].some((key) => key !== "read"),
      isRefreshing: this.pending.has("read"),
      isUpdating: this.pending.has("sync"),
      isValidating: this.pending.has("validate"),
    }
    this.listeners.forEach((listener) => listener())
  }

  start = (): Promise<boolean> => {
    if (this.active) return Promise.resolve(true)
    this.active = true
    this.epoch++
    return this.reload()
  }

  reset = (): void => {
    this.active = false
    this.epoch++
    this.timers.forEach((timer) => clearTimeout(timer))
    this.timers.clear()
    this.requests.forEach((request) => request.abort())
    this.requests.clear()
    this.pending.clear()
    this.additions.clear()
    this.removing.clear()
    this.tail = Promise.resolve()
    this.updatePromise = null
    this.failures = 0
    this.publish(initialState())
  }

  stop = (): void => this.reset()

  private report(error: unknown): void {
    this.failures++
    this.publish({
      error:
        error instanceof Error
          ? error.message
          : "Không thể cập nhật giỏ hàng. Vui lòng thử lại.",
      errorCode: error instanceof ApiError ? error.code : "CART_ERROR",
      notice: "",
      status: this.state.cart ? "ready" : "error",
    })
  }

  /** All reads and writes share a queue: responses cannot overwrite a newer mutation. */
  private enqueue(
    key: string,
    operation: (signal: AbortSignal) => Promise<Cart | null>,
    notice = "",
    onSuccess?: () => void,
  ): Promise<boolean> {
    if (!this.active) return Promise.resolve(false)
    const epoch = this.epoch
    this.pending.set(key, (this.pending.get(key) ?? 0) + 1)
    this.publish({ notice: "" })
    const task = async (): Promise<boolean> => {
      if (!this.active || epoch !== this.epoch) return false
      const request = new AbortController()
      this.requests.add(request)
      try {
        const cart = await operation(request.signal)
        if (!this.active || epoch !== this.epoch || request.signal.aborted)
          return false
        if (cart) {
          if (this.state.cart && cart.revision < this.state.cart.revision) {
            throw new ApiError(
              409,
              "STALE_CART_RESPONSE",
              "Giỏ hàng đã thay đổi. Vui lòng tải lại.",
            )
          }
          onSuccess?.()
          this.publish({
            cart,
            status: "ready",
            error: "",
            errorCode: "",
            notice,
          })
        }
        return cart !== null
      } catch (error) {
        if (this.active && epoch === this.epoch && !request.signal.aborted)
          this.report(error)
        return false
      } finally {
        this.requests.delete(request)
        if (epoch === this.epoch) {
          const count = (this.pending.get(key) ?? 1) - 1
          if (count > 0) this.pending.set(key, count)
          else this.pending.delete(key)
          this.publish()
        }
      }
    }
    const result = this.tail.then(task)
    this.tail = result
    return result
  }

  reload = (): Promise<boolean> => {
    if (!this.active) return Promise.resolve(false)
    this.publish({ status: "loading" })
    return this.enqueue("read", (signal) => this.api.get(signal))
  }

  addItem = (skuId: string, quantity = 1): Promise<boolean> => {
    if (!this.active) return Promise.resolve(false)
    const existing = this.additions.get(skuId)
    if (existing) return existing
    try {
      validateQuantity(quantity)
    } catch (error) {
      this.report(error)
      return Promise.resolve(false)
    }
    const epoch = this.epoch
    const result = this.enqueue(
      `sku:${skuId}`,
      (signal) => this.api.add(skuId, quantity, signal),
      "Đã thêm sản phẩm vào giỏ hàng.",
    )
    this.additions.set(skuId, result)
    void result.finally(() => {
      if (epoch === this.epoch) this.additions.delete(skuId)
    })
    return result
  }

  setQuantity = (cartItemId: string, quantity: number): void => {
    if (!this.active || this.state.isUpdating || this.state.isValidating || this.removing.has(cartItemId)) return
    const item = this.state.cart?.items.find(
      (line) => line.cartItemId === cartItemId,
    )
    if (!item) return
    try {
      validateQuantity(quantity)
      if (item.availability !== "AVAILABLE" || quantity > item.maxQuantity) {
        throw new ApiError(
          409,
          "INSUFFICIENT_STOCK",
          "Số lượng vượt quá tồn kho hoặc sản phẩm không còn bán.",
        )
      }
    } catch (error) {
      this.report(error)
      return
    }
    clearTimeout(this.timers.get(cartItemId))
    this.publish({
      draftQuantities: {
        ...this.state.draftQuantities,
        [cartItemId]: quantity,
      },
      notice: "",
    })
    this.timers.set(
      cartItemId,
      setTimeout(() => {
        this.timers.delete(cartItemId)
        void this.submitQuantity(cartItemId, quantity)
      }, 500),
    )
  }

  private submitQuantity(cartItemId: string, quantity: number): Promise<boolean> {
    const epoch = this.epoch
    return this.enqueue(
      `item:${cartItemId}`,
      async signal => {
        if (this.state.draftQuantities[cartItemId] !== quantity || this.removing.has(cartItemId)) return null
        return this.api.update(cartItemId, quantity, signal)
      },
      "Đã cập nhật số lượng.",
      () => {
        if (this.state.draftQuantities[cartItemId] === quantity) this.clearDraft(cartItemId)
      },
    ).then(success => {
      // A failed PATCH is ambiguous: keep authoritative money and require revalidation.
      if (!success && epoch === this.epoch && this.state.draftQuantities[cartItemId] === quantity && !this.timers.has(cartItemId)) {
        this.clearDraft(cartItemId)
        this.publish()
      }
      return success
    })
  }

  /** Flush unsent edits, wait for existing writes, then refresh authoritative totals. */
  updateCart = (): Promise<boolean> => {
    if (this.updatePromise) return this.updatePromise
    if (!this.active || this.state.status !== "ready" || this.state.isRefreshing || this.state.isValidating || !this.state.cart?.items.length) return Promise.resolve(false)
    const epoch = this.epoch
    const failures = this.failures
    const writes = this.pending.size ? [this.tail] : []
    for (const [id, timer] of this.timers) {
      clearTimeout(timer)
      this.timers.delete(id)
      const quantity = this.state.draftQuantities[id]
      if (quantity !== undefined) writes.push(this.submitQuantity(id, quantity))
    }
    const result = this.enqueue("sync", async signal => {
      await Promise.all(writes)
      if (this.failures !== failures) {
        if (!this.state.error) this.report(new Error("Có thay đổi chưa lưu được. Vui lòng kiểm tra và thử lại."))
        return null
      }
      return this.api.get(signal)
    })
    this.updatePromise = result
    void result.finally(() => {
      if (epoch === this.epoch) this.updatePromise = null
    })
    return result
  }

  private clearDraft(cartItemId: string): void {
    const drafts = { ...this.state.draftQuantities }
    delete drafts[cartItemId]
    this.state = { ...this.state, draftQuantities: drafts }
  }

  removeItem = (cartItemId: string, showNotice = true): Promise<boolean> => {
    if (!this.active || this.removing.has(cartItemId))
      return Promise.resolve(false)
    clearTimeout(this.timers.get(cartItemId))
    this.timers.delete(cartItemId)
    this.clearDraft(cartItemId)
    this.removing.add(cartItemId)
    const epoch = this.epoch
    return this.enqueue(
      `item:${cartItemId}`,
      (signal) => this.api.remove(cartItemId, signal),
      showNotice ? "Đã xóa sản phẩm khỏi giỏ hàng." : "",
    ).finally(() => {
      if (epoch === this.epoch) {
        this.removing.delete(cartItemId)
        this.publish()
      }
    })
  }

  clearCart = async (): Promise<boolean> => {
    if (!this.active || !this.state.cart) return false
    if (this.state.cart.items.length === 0) return true
    return this.removeItemsBySkuIds(this.state.cart.items.map(item => item.skuId))
  }

  removeItemsBySkuIds = async (skuIds: readonly string[]): Promise<boolean> => {
    if (!this.active || !this.state.cart || skuIds.length === 0) return false
    const selected = new Set(skuIds)
    const items = this.state.cart.items.filter(
      item => selected.has(item.skuId) && !this.removing.has(item.cartItemId),
    )
    if (items.length === 0) return this.state.cart.items.length === 0
    const results = await Promise.all(items.map(item => this.removeItem(item.cartItemId, false)))
    return results.every(Boolean) && !this.state.cart?.items.some(item => selected.has(item.skuId))
  }

  dismissNotice = (): void => {
    this.publish({ notice: "" })
  }

  validateCheckout = async (): Promise<boolean> => {
    if (!this.active || this.state.status !== 'ready' || this.state.error || this.state.isMutating || this.state.isRefreshing || !this.state.cart?.items.length) return false
    const success = await this.enqueue('validate', signal => this.api.validate ? this.api.validate(signal) : this.api.get(signal))
    if (!success || !this.state.cart?.checkoutAllowed) {
      if (success) this.publish({ notice: 'Giỏ hàng có sản phẩm hết hàng hoặc không còn khả dụng. Vui lòng kiểm tra lại.' })
      return false
    }
    const ready = !this.state.isMutating && !this.state.isRefreshing && !this.state.error
    return ready
  }
}
