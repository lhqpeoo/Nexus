import { useCart } from "../hooks/use-cart"
import { useCartActions } from "../hooks/use-cart-actions"

export interface CartAddItemDummyProps {
  skuId: string
  quantity?: number
}

/** Integration harness for a future product card. Mount inside CartProvider. */
export function CartAddItemDummy({
  skuId,
  quantity = 1,
}: CartAddItemDummyProps) {
  const { status, pendingSkuIds, error, notice } = useCart()
  const { addItem } = useCartActions()
  const pending = pendingSkuIds.includes(skuId)
  return (
    <div className="space-y-3">
      <button
        type="button"
        disabled={pending || status !== "ready"}
        aria-busy={pending}
        className="rounded-lg bg-emerald-700 px-4 py-2 font-semibold text-white hover:bg-emerald-800 disabled:cursor-not-allowed disabled:opacity-50"
        onClick={() => {
          void addItem(skuId, quantity)
        }}
      >
        {pending ? "Đang thêm…" : "Thêm vào giỏ"}
      </button>
      {error && (
        <p role="alert" className="text-sm text-red-700">
          {error}
        </p>
      )}
      {notice && (
        <p role="status" className="text-sm text-emerald-700">
          {notice}
        </p>
      )}
    </div>
  )
}
