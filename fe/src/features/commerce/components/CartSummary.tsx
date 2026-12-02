import { Icon } from "../../../components/common/primitives"
import { getCurrentRoutePath, navigateToPath } from "../../../components/ui/RouterShim"
import { formatCurrency } from "../../../utils/currency"
import { useCart } from "../hooks/use-cart"

export interface CartSummaryProps { selectedSkuIds: string[] }

export function CartSummary({ selectedSkuIds }: CartSummaryProps) {
  const { cart, draftQuantities, removingItemIds, canCheckout, isMutating, isRefreshing, isValidating, updateCart } = useCart()
  const visibleItems = cart?.items.filter(item => !removingItemIds.includes(item.cartItemId)) ?? []
  const selectedItems = visibleItems.filter(item => selectedSkuIds.includes(item.skuId))
  const canPaySelected = selectedItems.length > 0
    && selectedItems.length <= 30
    && selectedItems.every(item => item.availability === "AVAILABLE" && (draftQuantities[item.cartItemId] ?? item.quantity) <= item.maxQuantity)
  const subtotal = selectedItems.reduce((sum, item) => sum + BigInt(item.unitPrice) * BigInt(draftQuantities[item.cartItemId] ?? item.quantity), 0n).toString()
  return <aside aria-labelledby="cart-summary-title" className="overflow-hidden rounded-2xl border border-[#dfe8e3] bg-white shadow-panel lg:sticky lg:top-36">
    <div className="border-b border-slate-100 px-5 py-4 text-navy">
      <h2 id="cart-summary-title" className="text-base font-semibold">Tóm tắt đơn hàng</h2>
    </div>
    <div className="space-y-4 p-5">
      <dl className="space-y-3">
        <div className="flex justify-between gap-3 text-sm">
          <dt className="text-slate-600">Sản phẩm đã chọn:</dt>
          <dd className="font-semibold text-navy">{selectedItems.length}</dd>
        </div>
        <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1 rounded-xl bg-emerald-50 px-3.5 py-3">
          <dt className="text-sm font-medium text-navy">Tạm tính</dt>
          <dd className="text-2xl font-bold tracking-tight break-words tabular-nums text-brand">{formatCurrency(subtotal)}</dd>
        </div>
      </dl>
      <p className="text-xs leading-relaxed text-slate-500">Phí vận chuyển, thuế và giảm giá được tính khi thanh toán.</p>
      {!selectedItems.length && <p role="status" className="text-xs text-slate-500">Chọn ít nhất một sản phẩm còn hàng để thanh toán.</p>}
      {selectedItems.length > 30 && <p role="alert" className="text-xs text-red-700">Mỗi lần thanh toán tối đa 30 sản phẩm.</p>}
      <button
        type="button"
        disabled={!canCheckout || !canPaySelected || isValidating}
        onClick={async () => {
          const sourceRoute = getCurrentRoutePath()
          if (canCheckout && canPaySelected && await updateCart() && getCurrentRoutePath() === sourceRoute) {
            navigateToPath(`/buyer/checkout?skus=${encodeURIComponent(selectedSkuIds.join(","))}`)
          }
        }}
        className="flex min-h-12 w-full cursor-pointer items-center justify-center gap-2 rounded-lg bg-brand px-4 py-3 text-sm font-semibold text-white transition hover:bg-brand-dark focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand disabled:cursor-not-allowed disabled:opacity-45"
      >
        {isValidating ? "Đang kiểm tra giỏ hàng…" : isMutating || isRefreshing ? "Đang cập nhật giỏ hàng…" : "Tiến hành thanh toán"}
        <Icon name="arrow" size={16} />
      </button>
    </div>
  </aside>
}
