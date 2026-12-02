import { useEffect, useState, type ReactNode } from "react"
import { BuyerLayout } from "../components/layout/BuyerLayout"
import { CartPage } from "../features/commerce/components/CartPage"
import { CartSession } from "../features/commerce/components/CartProvider"
import { createMockCartApi } from "./cart"
import { BuyerHeader, BuyerFooter } from "./chrome"
import { CartBadge } from "../features/commerce/components/CartBadge"
import type { MockSession } from "./types"
import type { Role } from "../types/presentation"

export interface DemoBuyerPortalProps {
  children: ReactNode
  active: string
  onNavigate: (page: string) => void
  user: MockSession
  onRoleChange: (role: Role) => void
  onLogout: () => void
}

export function DemoBuyerPortal({ children, active, onNavigate, user, onLogout, onRoleChange }: DemoBuyerPortalProps) {
  const [api] = useState(() => createMockCartApi())
  useEffect(() => {
    const sync = () => {
      const path = window.location.hash.slice(1).split("?")[0]
      if (path === "/cart" || path === "/buyer/cart") onNavigate("Giỏ hàng")
      else if (path === "/buyer/products") onNavigate("Sản phẩm")
      else if (path === "/buyer") onNavigate("Trang chủ")
    }
    sync()
    window.addEventListener("hashchange", sync)
    return () => window.removeEventListener("hashchange", sync)
  }, [onNavigate])
  return <CartSession authenticated api={api}>{active === "Giỏ hàng" ? <BuyerLayout account={<div className="flex items-center gap-3 text-xs"><span className="hidden sm:block">{user.name}</span><button type="button" onClick={onLogout} className="cursor-pointer rounded-md border border-line px-3 py-2 text-slate-600">Đăng xuất</button></div>}><CartPage continueHref="#/buyer/products" /></BuyerLayout> : <div data-ui="buyer-shell" className="min-h-screen min-w-[1180px] bg-[#f7f9fc] text-[#111b2e]"><BuyerHeader active={active} setActive={page => { onNavigate(page); if (page === "Giỏ hàng") window.location.hash = "/cart" }} setRole={onRoleChange} user={user} cartBadge={<CartBadge />} /><main data-ui="buyer-main" className="min-h-[600px]">{children}</main><BuyerFooter onNavigate={onNavigate} /></div>}</CartSession>
}
