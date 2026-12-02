import { useState, type ReactNode } from "react"
import { useAuth } from "../../context/AuthContext"
import { isPortalRole } from "../../types/auth"
import { BuyerLayout } from "./BuyerLayout"
import { BuyerPortalShell as SharedBuyerPortalShell } from "../shared/BuyerPortalShell"

export interface BuyerPortalShellProps { children: ReactNode }

export function BuyerPortalShell({ children }: BuyerPortalShellProps) {
  const { session, logout } = useAuth()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState("")
  const roles = session?.user.roles.filter(isPortalRole) ?? []
  const account = session && <div className="flex flex-wrap items-center gap-3 text-xs">
    <div className="hidden sm:block"><strong className="block max-w-48 truncate">{session.user.name}</strong><span className="mt-1 block text-[10px] text-brand">{roles.includes("BUYER") ? "Người mua" : "Tài khoản NEXUS"}</span></div>
    <button type="button" disabled={busy} onClick={async () => { setBusy(true); setError(""); try { await logout() } catch (reason) { setError(reason instanceof Error ? reason.message : "Không thể đăng xuất.") } finally { setBusy(false) } }} className="cursor-pointer rounded-md border border-line px-3 py-2 text-slate-600 hover:bg-slate-50 disabled:opacity-50">{busy ? "Đang đăng xuất…" : "Đăng xuất"}</button>
  </div>
  if (roles.includes("BUYER")) return <SharedBuyerPortalShell role="BUYER">{children}</SharedBuyerPortalShell>
  return <BuyerLayout account={account || undefined}>{error && <p role="alert" className="p-4 text-center text-sm text-red-700">{error}</p>}{children}</BuyerLayout>
}
