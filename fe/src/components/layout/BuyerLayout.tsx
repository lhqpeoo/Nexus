import type { ReactNode } from "react"
import { Icon } from "../common/primitives"
import { NotificationBell } from "../common/NotificationBell"
import { HeaderChatButton } from "../../features/chat/components/HeaderChatButton"
import { CartBadge } from "../../features/commerce/components/CartBadge"
import { useRoutePath } from "../ui/RouterShim"

export interface BuyerLayoutProps { children: ReactNode; account?: ReactNode; homeHref?: string }

export function BuyerLayout({ children, account, homeHref = "/buyer" }: BuyerLayoutProps) {
  const currentPath = useRoutePath()
  const cartActive = currentPath.includes("cart") || currentPath.includes("checkout")
  return <div data-ui="buyer-shell" className="flex min-h-screen min-w-0 flex-col bg-[#f7f9fc] text-navy">
    <header className="sticky top-0 z-30 border-t-4 border-brand-dark border-b border-[#dfe5ee] bg-white">
      <div className="mx-auto flex max-w-[1440px] flex-wrap items-center justify-between gap-4 px-4 py-4 sm:px-6 lg:px-8">
        <a href={homeHref} aria-label="NEXUS — Trang chủ" className="flex items-center gap-2"><strong className="text-[23px] font-extrabold tracking-tight">NEXUS</strong><span className="flex gap-0.5"><i className="h-1.5 w-1.5 rounded-full bg-brand" /><i className="h-1.5 w-1.5 rounded-full bg-red-500" /></span><span className="hidden text-[8px] font-extrabold tracking-wider text-brand sm:block">MARKETPLACE & AUCTION</span></a>
        <div className="flex flex-wrap items-center gap-4"><a href="/cart" aria-label="Mở giỏ hàng" className="relative grid h-10 w-10 place-items-center rounded-lg bg-brand-soft text-brand focus-visible:outline-2 focus-visible:outline-brand"><Icon name="cart" size={21} /><CartBadge /></a><HeaderChatButton /><NotificationBell />{account ?? <a href="/login" className="rounded-lg border border-line px-3 py-2 text-xs font-semibold text-brand">Đăng nhập</a>}</div>
      </div>
      <nav aria-label="Điều hướng người mua" className="mx-auto flex max-w-[1440px] gap-6 px-4 text-xs font-medium sm:px-6 lg:px-8"><a href={homeHref} aria-current={!cartActive ? "page" : undefined} className={`py-3.5 hover:text-brand ${!cartActive ? "border-b-2 border-brand text-brand" : "text-slate-600"}`}>Trang chủ</a><a href="/cart" className={`py-3.5 hover:text-brand ${cartActive ? "border-b-2 border-brand text-brand" : "text-slate-600"}`} aria-current={cartActive ? "page" : undefined}>Giỏ hàng</a></nav>
    </header>
    <main className="flex-1">{children}</main>
    <footer>
      <div className="bg-gradient-to-r from-[#0d5f45] to-[#16835d] text-white"><div className="mx-auto grid max-w-[1440px] gap-6 px-6 py-8 md:grid-cols-3 lg:px-8">{[
        { icon: "shield" as const, title: "Giao dịch an toàn", text: "Thông tin thanh toán được bảo mật qua Stripe." },
        { icon: "activity" as const, title: "Thông tin minh bạch", text: "Kiểm tra giá và tình trạng sản phẩm trước khi đặt hàng." },
        { icon: "truck" as const, title: "Theo dõi đơn hàng rõ ràng", text: "Cập nhật tiến độ giao vận và trạng thái đơn hàng." },
      ].map(item => <div key={item.icon} className="flex items-center gap-3"><span className="text-emerald-200"><Icon name={item.icon} size={25} /></span><div><strong className="text-xs">{item.title}</strong><p className="mt-1 text-[11px] leading-relaxed text-emerald-100">{item.text}</p></div></div>)}</div></div>
      <div className="border-t border-line bg-white px-6 py-6 text-center text-[11px] text-slate-500"><strong className="text-navy">NEXUS</strong> · Không gian mua sắm và đấu giá</div>
    </footer>
  </div>
}
