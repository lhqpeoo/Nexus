import { useAuth } from "../../../context/AuthContext"
import { CheckoutPage } from "../../checkout/components/CheckoutPage"
import { CartPage } from "./CartPage"

/** Keeps the checkout route's existing access gate while using the real order flow. */
export function CartCheckoutReview() {
  const auth = useAuth()
  const access = auth.loading ? "loading" : auth.error ? "error" : !auth.session ? "guest" : auth.session.user.roles.includes("BUYER") ? "allowed" : "forbidden"
  if (access !== "allowed") return <CartPage access={access} />
  return <CheckoutPage />
}
