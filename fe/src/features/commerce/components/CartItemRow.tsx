import { useState } from "react"
import { Icon } from "../../../components/common/primitives"
import { formatCurrency } from "../../../utils/currency"
import { useCart } from "../hooks/use-cart"
import { useCartActions } from "../hooks/use-cart-actions"
import type { CartItem } from "../types/cart-types"

export interface CartItemRowProps {
  item: CartItem
  selected: boolean
  onSelectionChange: (skuId: string, selected: boolean) => void
}

export function CartItemRow({ item, selected, onSelectionChange }: CartItemRowProps) {
  const { draftQuantities, pendingItemIds, status, isRefreshing, isUpdating, isValidating } = useCart()
  const { setQuantity, removeItem } = useCartActions()
  const [failedImage, setFailedImage] = useState<string | null>(null)
  const [removing, setRemoving] = useState(false)
  const quantity = draftQuantities[item.cartItemId] ?? item.quantity
  const pending = pendingItemIds.includes(item.cartItemId)
  const unavailable = item.availability !== "AVAILABLE" || item.maxQuantity === 0
  const canSelect = !unavailable && quantity <= item.maxQuantity
  const locked = removing || status !== "ready" || isRefreshing || isUpdating || isValidating
  const stockIssue = unavailable || quantity > item.maxQuantity
  const control = "grid h-9 w-9 shrink-0 cursor-pointer place-items-center text-slate-600 transition hover:bg-brand-soft hover:text-brand focus-visible:outline-2 focus-visible:outline-brand disabled:cursor-not-allowed disabled:opacity-35"

  return <article aria-label={item.name} aria-busy={pending || removing} className={`rounded-2xl border bg-white p-4 shadow-panel transition-colors ${selected ? "border-emerald-200" : "border-slate-200"}`}>
    <div className="flex min-w-0 items-center gap-3 sm:gap-4">
      <input
        type="checkbox"
        aria-label={`Chọn sản phẩm ${item.name}`}
        checked={selected}
        disabled={!canSelect || locked}
        onChange={event => onSelectionChange(item.skuId, event.target.checked)}
        className="h-[17px] w-[17px] shrink-0 cursor-pointer accent-brand disabled:cursor-not-allowed"
      />
      <div className="grid size-16 shrink-0 place-items-center overflow-hidden rounded-xl border border-slate-100 bg-slate-50 text-slate-400 sm:size-20">
        {item.imageUrl && failedImage !== item.imageUrl ? <img src={item.imageUrl} alt={item.name} loading="lazy" onError={() => setFailedImage(item.imageUrl)} className="h-full w-full object-contain p-1.5" /> : <span role="img" aria-label={`Chưa có ảnh ${item.name}`}><Icon name="box" size={28} /></span>}
      </div>
      <div className="min-w-0 flex-1 space-y-1">
        {item.brand && <p className="text-[11px] font-semibold tracking-wide uppercase break-words text-brand">{item.brand}</p>}
        <h2 className="text-base leading-snug font-semibold break-words text-navy">{item.name}</h2>
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-slate-500">
          {item.variantLabel && <span className="rounded-md bg-slate-100 px-2 py-0.5 break-words text-slate-600">{item.variantLabel}</span>}
          {item.sellerName && <span className="min-w-0 break-words">{item.sellerName}</span>}
        </div>
      </div>
      <button type="button" aria-label={`Xóa ${item.name}`} title="Xóa khỏi giỏ hàng" disabled={locked} onClick={async () => { setRemoving(true); await removeItem(item.cartItemId); setRemoving(false) }} className="grid size-9 shrink-0 cursor-pointer place-items-center self-start rounded-lg border border-rose-100 bg-rose-50 text-rose-700 transition-colors hover:border-rose-200 hover:bg-rose-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-rose-600 disabled:cursor-not-allowed disabled:opacity-40">
        {removing ? <span className="size-4 animate-spin rounded-full border-2 border-current border-t-transparent motion-reduce:animate-none" /> : (
          <svg aria-hidden="true" className="size-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
            <path d="M3 6h18M9 6V3h6v3M5 6l1 15h12l1-15M10 10v7M14 10v7" />
          </svg>
        )}
      </button>
    </div>
    {stockIssue && <p className="mt-3 rounded-lg bg-red-50 px-3 py-2 text-xs text-red-700">{item.unavailableReason || (unavailable ? "Hiện không khả dụng" : `Chỉ còn tối đa ${item.maxQuantity} sản phẩm`)}</p>}
    <div className="mt-4 grid overflow-hidden rounded-xl border border-slate-200 sm:grid-cols-2">
      <div className="flex min-w-0 items-center justify-between gap-2 px-3 py-2.5 sm:flex-col sm:items-start sm:justify-start sm:gap-1.5 sm:px-4">
        <span className="shrink-0 text-xs font-medium text-slate-600">Đơn giá</span>
        <p className="text-right text-sm font-semibold break-words tabular-nums text-navy sm:flex sm:min-h-9 sm:items-center sm:text-left">{formatCurrency(item.unitPrice)}</p>
      </div>
      <div className="flex items-center justify-between gap-2 border-t border-slate-100 px-3 py-2.5 sm:flex-col sm:items-end sm:justify-start sm:gap-1.5 sm:border-t-0 sm:border-l sm:px-4">
        <label htmlFor={`quantity-${item.cartItemId}`} className="text-xs font-medium text-slate-600">Số lượng<span className="sr-only"> {item.name}</span></label>
        <div className="flex w-28 shrink-0 items-center rounded-lg border border-slate-200 bg-slate-50">
          <button type="button" className={control} aria-label={`Giảm số lượng ${item.name}`} disabled={locked || unavailable || quantity <= 1} onClick={() => setQuantity(item.cartItemId, quantity - 1)}>−</button>
          <input id={`quantity-${item.cartItemId}`} aria-label={`Số lượng ${item.name}`} type="number" min={1} max={item.maxQuantity} step={1} value={quantity} disabled={locked || unavailable} onChange={event => { const next = event.target.valueAsNumber; if (Number.isSafeInteger(next) && next >= 1 && next <= item.maxQuantity) setQuantity(item.cartItemId, next) }} className="h-9 w-9 min-w-0 border-x border-slate-200 bg-white text-center text-sm font-semibold tabular-nums text-navy outline-brand [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none disabled:opacity-50" />
          <button type="button" className={control} aria-label={`Tăng số lượng ${item.name}`} disabled={locked || unavailable || quantity >= item.maxQuantity} onClick={() => setQuantity(item.cartItemId, quantity + 1)}>+</button>
        </div>
      </div>
      <div className="flex min-w-0 items-center justify-between gap-2 border-t border-emerald-100 bg-emerald-50/70 px-3 py-2.5 text-right sm:col-span-2 sm:px-4">
        <span className="shrink-0 text-xs font-medium text-emerald-800">Thành tiền</span>
        <p className="text-base font-bold break-words tabular-nums text-brand">
          {formatCurrency((BigInt(item.unitPrice) * BigInt(quantity)).toString())}
          {pending && <span className="block text-xs font-normal text-slate-500">Đang lưu…</span>}
        </p>
      </div>
    </div>
  </article>
}
