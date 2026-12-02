import { useEffect, useRef, useState } from 'react'
import { useCart } from '../hooks/use-cart'
import { useCartActions } from '../hooks/use-cart-actions'
import { Icon } from '../../../components/common/primitives'
import { getCurrentRoutePath, navigateToPath } from '../../../components/ui/RouterShim'
import { flyProductToCart } from './fly-product-to-cart'

export interface CartAddButtonOptions {
  compact?: boolean;
  resolveSkuId?: (signal: AbortSignal) => Promise<string>;
}

export interface CartAddButtonProps extends CartAddButtonOptions { skuId: string; productId: string; quantity: number; enabled: boolean; canBuy: boolean; permitted: boolean }
export function CartAddButton({ skuId, productId, quantity, enabled, canBuy, permitted, compact, resolveSkuId }: CartAddButtonProps) {
  const { status, pendingSkuIds, isRefreshing, error } = useCart()
  const { addItem } = useCartActions()
  const [pendingAction, setPendingAction] = useState<'cart' | 'buy' | null>(null)
  const [actionError, setActionError] = useState('')
  const actionInFlight = useRef<AbortController | null>(null)
  const addButton = useRef<HTMLButtonElement>(null)
  useEffect(() => () => actionInFlight.current?.abort(), [])
  const pending = pendingSkuIds.includes(skuId)
  if (!canBuy) return <a href={`/login?returnTo=${encodeURIComponent(getCurrentRoutePath())}`} className="inline-block rounded-lg bg-brand px-4 py-3 text-sm font-semibold text-white">Đăng nhập tài khoản Buyer để mua hàng</a>
  const unavailable = !enabled || (!skuId && !resolveSkuId) || pendingAction !== null
  const addDisabled = !permitted || unavailable || pending || status !== 'ready' || isRefreshing
  const buyDisabled = unavailable || !productId
  const runAction = async (action: 'cart' | 'buy') => {
    if ((action === 'cart' ? addDisabled : buyDisabled) || actionInFlight.current) return
    const controller = new AbortController()
    actionInFlight.current = controller
    setPendingAction(action)
    setActionError('')
    try {
      const selectedSkuId = skuId || await resolveSkuId?.(controller.signal)
      if (controller.signal.aborted || !selectedSkuId) return
      if (action === 'cart') {
        const added = await addItem(selectedSkuId, quantity)
        if (added && compact && !controller.signal.aborted) flyProductToCart(addButton.current)
      } else navigateToPath(`/buyer/checkout?buyNowSku=${encodeURIComponent(selectedSkuId)}&buyNowProductId=${encodeURIComponent(productId)}&buyNowQuantity=${quantity}`)
    } catch (error) {
      if (!controller.signal.aborted) setActionError(error instanceof Error ? error.message : 'Không thể thực hiện thao tác. Vui lòng thử lại.')
    } finally {
      actionInFlight.current = null
      if (!controller.signal.aborted) setPendingAction(null)
    }
  }
  const size = compact ? 'min-h-9 gap-1 rounded-lg px-2 py-2 text-[11px] leading-tight' : 'min-h-12 gap-2 rounded-xl px-5 py-3 text-sm'
  const button = `inline-flex cursor-pointer items-center justify-center font-bold transition disabled:cursor-not-allowed disabled:opacity-50 ${size}`
  const cartButton = <button ref={addButton} type="button" disabled={addDisabled} aria-busy={pending || pendingAction === 'cart'} onClick={() => void runAction('cart')} className={`${button} border border-brand text-brand hover:bg-emerald-50`}><Icon name="cart" size={compact ? 14 : 17} />{pending || pendingAction === 'cart' ? 'Đang thêm…' : enabled ? 'Thêm vào giỏ hàng' : 'Tạm hết hàng'}</button>
  const buyButton = <button type="button" disabled={buyDisabled} aria-busy={pendingAction === 'buy'} onClick={() => void runAction('buy')} className={`${button} bg-brand text-white hover:bg-brand-dark`}>{pendingAction === 'buy' ? 'Đang tải…' : 'Mua ngay'}</button>
  const displayedError = actionError || (!compact && error)
  return <div className="space-y-2">
    {compact ? <div className="grid grid-cols-2 gap-2">{buyButton}{cartButton}</div> : <div className="grid gap-3 sm:grid-cols-2">{cartButton}{buyButton}</div>}
    {displayedError && <p role="alert" className="text-xs text-red-700">{displayedError}</p>}
  </div>
}
