import { useEffect, useRef, useState } from "react"
import { Icon } from "../../../components/common/primitives"
import { useAuth } from "../../../context/AuthContext"
import { useCart } from "../hooks/use-cart"
import { CartItemRow } from "./CartItemRow"
import { CartSummary } from "./CartSummary"

export interface CartPageProps { continueHref?: string; access?: "allowed" | "guest" | "loading" | "forbidden" | "error" }

export function CartPage({ continueHref = "/buyer/products", access = "allowed" }: CartPageProps) {
  const { cart, status, error, removingItemIds, reload, isRefreshing, isMutating } = useCart()
  const visibleItems = cart?.items.filter(item => !removingItemIds.includes(item.cartItemId)) ?? []
  const selectableItems = visibleItems.filter(item =>
    item.availability === "AVAILABLE" && item.quantity <= item.maxQuantity,
  )
  const [selectedSkuIds, setSelectedSkuIds] = useState<Set<string> | null>(null)
  const selectAllRef = useRef<HTMLInputElement>(null)
  const selectedItems = selectedSkuIds === null
    ? selectableItems
    : selectableItems.filter(item => selectedSkuIds.has(item.skuId))
  const allSelected = selectableItems.length > 0 && selectedItems.length === selectableItems.length
  const someSelected = selectedItems.length > 0 && !allSelected

  useEffect(() => {
    if (selectAllRef.current) selectAllRef.current.indeterminate = someSelected
  }, [someSelected])

  const toggleItem = (skuId: string, checked: boolean) => {
    setSelectedSkuIds(current => {
      const next = new Set(current ?? selectedItems.map(item => item.skuId))
      if (checked) next.add(skuId)
      else next.delete(skuId)
      return next
    })
  }

  const toggleAll = (checked: boolean) => {
    setSelectedSkuIds(checked ? new Set(selectableItems.map(item => item.skuId)) : new Set())
  }

  const loading = access === "loading" || (access === "allowed" && !cart && (status === "idle" || status === "loading"))
  const restricted = access !== "allowed" && access !== "loading"
  return <div className="mx-auto max-w-[1280px] px-4 pt-6 pb-16 sm:px-6 sm:pt-8">
    <nav aria-label="Đường dẫn" className="mb-5 flex items-center gap-2 text-xs text-slate-500">
      <a href="/buyer" className="hover:text-brand">Trang chủ</a>
      <Icon name="chevron" size={12} />
      <span aria-current="page" className="font-medium text-brand">Giỏ hàng</span>
    </nav>
    <div className="mb-5 flex flex-wrap items-center justify-between gap-x-6 gap-y-4 rounded-2xl border border-slate-200 bg-white p-4 shadow-panel sm:p-5">
      <div className="flex min-w-0 items-center gap-3 sm:gap-4">
        <span aria-hidden="true" className="grid size-11 shrink-0 place-items-center rounded-xl bg-emerald-50 text-brand sm:size-12"><Icon name="cart" size={23} /></span>
        <div>
          <h1 className="text-xl leading-tight font-semibold tracking-tight text-navy sm:text-2xl">Giỏ hàng của tôi</h1>
          {access === "allowed" && cart && <p className="mt-1 text-sm text-slate-500">{cart.itemCount} sản phẩm</p>}
        </div>
      </div>
      {access === "allowed" && visibleItems.length > 0 && <a href={continueHref} className="inline-flex min-h-10 items-center gap-2 rounded-lg border border-emerald-100 bg-white px-3 text-sm font-medium text-brand transition-colors hover:bg-emerald-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand">
        <span className="rotate-180"><Icon name="arrow" size={14} /></span>Tiếp tục mua sắm
      </a>}
    </div>
    {restricted ? <section className="flex min-h-72 flex-col items-center justify-center gap-4 rounded-xl border border-[#e0e8e4] bg-white p-8 text-center"><span className="rounded-full bg-brand-soft p-4 text-brand"><Icon name="cart" size={28} /></span><h2 className="text-lg font-semibold text-navy">{access === "guest" ? "Đăng nhập để xem giỏ hàng" : access === "forbidden" ? "Giỏ hàng dành cho người mua" : "Chưa kiểm tra được phiên đăng nhập"}</h2><p className="max-w-md text-sm text-slate-500">{access === "guest" ? "Đăng nhập tài khoản Buyer để xem và quản lý sản phẩm trong giỏ của bạn." : access === "forbidden" ? "Tài khoản hiện tại chưa được cấp vai trò Buyer." : "Vui lòng kiểm tra kết nối và thử lại."}</p><a href={access === "guest" ? "/login?returnTo=%2Fcart" : "/"} className="rounded-lg bg-brand px-5 py-3 text-sm font-semibold text-white">{access === "guest" ? "Đăng nhập" : "Về trang của tôi"}</a></section> : <>
      {error && <div role="alert" className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-800"><p>{error}</p><button type="button" disabled={isRefreshing || isMutating} onClick={() => void reload()} className="cursor-pointer rounded-md border border-red-200 bg-white px-4 py-2 font-semibold disabled:opacity-50">{isRefreshing ? "Đang tải…" : "Tải lại giỏ hàng"}</button></div>}

      <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_340px] lg:gap-6">
        <section aria-label="Sản phẩm trong giỏ hàng" aria-busy={loading || isRefreshing} className="min-w-0">
          {visibleItems.length > 0 && <div className="mb-3 flex min-h-14 flex-wrap items-center justify-between gap-2 rounded-xl border border-[#e0e8e4] bg-white px-4 py-2 text-sm sm:px-5">
            <label className="flex min-h-8 cursor-pointer items-center gap-3 font-semibold text-navy">
              <input
                ref={selectAllRef}
                type="checkbox"
                aria-label="Chọn tất cả sản phẩm"
                checked={allSelected}
                disabled={selectableItems.length === 0 || isMutating || isRefreshing}
                onChange={event => toggleAll(event.target.checked)}
                className="h-[17px] w-[17px] shrink-0 accent-brand"
              />
              Chọn tất cả
            </label>
            <span className="rounded-lg bg-emerald-50 px-2.5 py-1.5 text-xs font-semibold tabular-nums text-brand">Đã chọn {selectedItems.length}/{selectableItems.length}</span>
          </div>}
          {loading ? <div role="status" className="space-y-3"><span className="sr-only">Đang tải giỏ hàng…</span>{["first", "second", "third"].map(key => <div key={key} className="flex h-36 animate-pulse items-center gap-4 rounded-xl border border-[#e0e8e4] bg-white p-5 motion-reduce:animate-none"><div className="h-20 w-20 rounded-lg bg-slate-100" /><div className="flex-1 space-y-3"><div className="h-3 w-2/3 rounded bg-slate-100" /><div className="h-3 w-1/3 rounded bg-slate-100" /></div></div>)}</div> : visibleItems.length ? <div className="space-y-3">{visibleItems.map(item => <CartItemRow key={item.cartItemId} item={item} selected={selectedItems.some(selected => selected.skuId === item.skuId)} onSelectionChange={toggleItem} />)}</div> : !error && <div className="flex min-h-80 flex-col items-center justify-center gap-3 rounded-xl border border-[#e0e8e4] bg-white p-8 text-center"><span className="rounded-full bg-brand-soft p-4 text-brand"><Icon name="cart" size={30} /></span><h2 className="text-lg font-semibold text-navy">Giỏ hàng của bạn đang trống</h2><p className="text-sm text-slate-500">Khám phá sản phẩm và thêm những món bạn yêu thích vào giỏ.</p><span className="sr-only">No Data</span><a href={continueHref} className="mt-2 rounded-lg bg-brand px-5 py-3 text-sm font-semibold text-white">Khám phá sản phẩm</a></div>}
          {visibleItems.length > 0 && <p className="mt-3 px-1 text-xs text-slate-500">Số lượng được lưu tự động sau khi thay đổi.</p>}
        </section>
        <CartSummary selectedSkuIds={selectedItems.map(item => item.skuId)} />
      </div>
    </>}
  </div>
}

export function BuyerCartRoute() {
  const auth = useAuth()
  const access = auth.loading ? "loading" : auth.error ? "error" : !auth.session ? "guest" : auth.session.user.roles.includes("BUYER") ? "allowed" : "forbidden"
  return <CartPage access={access} />
}
