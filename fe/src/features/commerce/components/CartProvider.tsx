import { useEffect, useRef, useState, type ReactNode } from "react"
import { toast } from "sonner"
import { useAuth } from "../../../context/AuthContext"
import { clearCartItems } from "../../checkout/services/cart-store"
import { CartController } from "../hooks/cart-controller"
import { CartContext, useCart } from "../hooks/use-cart"
import { createCartService } from "../services/cart-service"
import type { CartApi } from "../types/cart-types"

export interface CartProviderProps {
  children: ReactNode
}

function CartToastListener() {
  const { error, notice } = useCart()
  const previousError = useRef("")
  const previousNotice = useRef("")

  useEffect(() => {
    if (error && error !== previousError.current) toast.error(error)
    previousError.current = error
  }, [error])

  useEffect(() => {
    if (notice && notice !== previousNotice.current) {
      if (notice.includes("hết hàng") || notice.includes("không còn khả dụng")) toast.warning(notice)
      else toast.success(notice)
    }
    previousNotice.current = notice
  }, [notice])

  return null
}

export function CartSession({
  children,
  authenticated,
  api,
}: CartProviderProps & { authenticated: boolean; api?: CartApi }) {
  const [controller] = useState(() => new CartController(api ?? createCartService()))
  useEffect(() => {
    if (authenticated) void controller.start()
    const resetOnLogout = () => {
      controller.reset()
      try {
        clearCartItems()
      } catch (cause) {
        console.error("Could not clear the legacy cart cache during logout:", cause)
      }
    }
    window.addEventListener("nexus:logout", resetOnLogout)
    return () => {
      window.removeEventListener("nexus:logout", resetOnLogout)
      controller.stop()
    }
  }, [controller, authenticated])
  return <CartContext.Provider value={controller}><CartToastListener />{children}</CartContext.Provider>
}

/** Changing account or logging out remounts the cart scope and drops its server data. */
export function CartProvider({ children }: CartProviderProps) {
  const { session, loading, error } = useAuth()
  useEffect(() => {
    try {
      clearCartItems()
    } catch (cause) {
      console.error("Could not clear the legacy cart cache after an account change:", cause)
    }
  }, [session?.user.id])
  return (
    <CartSession
      key={session?.user.id ?? "guest"}
      authenticated={!!session?.user.roles.includes("BUYER") && !loading && !error}
    >
      {children}
    </CartSession>
  )
}
