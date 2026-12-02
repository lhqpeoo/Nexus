# Buyer cart API integration

Authenticated Buyer cart backed by existing PostgreSQL `carts` and `cart_items`.
The implementation uses the existing active-user-cart and cart/SKU unique indexes;
no schema migration is needed. Catalog read endpoints provide real product/SKU IDs
to the merged buyer frontend. This feature does not implement catalog mutations.

## Run

Use the existing backend `.env` with PostgreSQL/JWT settings, `PORT=3001`, and
`FRONTEND_ORIGIN=http://localhost:8443`. Run `npm run dev`. In nexus-fe set
`VITE_ENABLE_DEMO=false`, `VITE_USE_MOCK_API=false`, then restart Vite on port 8443.
Use a real Buyer account with AUTH.LOGIN and the cart permissions below.

## Endpoints

| Method | Path under /api/v1 | Permission |
| --- | --- | --- |
| GET | /catalog/categories | Public active records |
| GET | /catalog/products | Public active records |
| GET | /catalog/products/{idOrSlug} | Public active records |
| GET | /cart | CART.VIEW |
| POST | /cart/items | CART.CREATE |
| PATCH | /cart/items/{itemId} | CART.UPDATE |
| DELETE | /cart/items/{itemId} | CART.REMOVE_ITEM |
| POST | /cart/validate | CHECKOUT.START |

Cart routes also require BUYER role and a live Bearer JWT/session. Mutations require
the existing exact Origin and X-Nexus-Request header. Responses use the documented
envelope; errors retain the existing code/message/traceId format. Add body is
`{ skuId: string, quantity: positive integer }`; PATCH body is absolute quantity.
Only positive bigint IDs are accepted. Unknown body fields, client prices and invalid
quantities are rejected. Foreign item PATCH returns 404; DELETE is idempotent and
never removes another user's item. There is no anonymous cart API in this scope.

GET creates a cart when needed; expired carts become EXPIRED and a fresh ACTIVE cart
is created. Activity refreshes expires_at by CART_EXPIRATION_DAYS (default 7).
Transactions take a per-user advisory lock before checking/creating the active cart.
Mutations, audit, domain event and outbox writes commit or roll back together.
updated_at is a monotonic UTC timestamp; its integer microsecond value is the response
revision. This avoids adding a revision column to the shared schema.

Prices use current active SKU prices and whole-VND BigInt arithmetic. Null tax,
discount and shippingFee mean not yet determined. The cart does not reserve stock.
Validation rereads catalog/availability and returns checkoutAllowed=false for an
empty, inactive, out-of-stock or over-quantity cart. The Buyer may select available
cart lines and checkout sends only those SKU IDs and quantities (up to 30 lines) in
one request. The checkout service re-prices and validates those items, stores pending
seller orders and payments, and records the selected GHN (30,000 VND) or GHTK
(20,000 VND) method with the shipping address snapshot. The selected shipping fee is
charged once across the seller orders, not once per seller. Unselected cart lines
remain in the cart. When a cart order is successfully paid, the payment transaction
removes its purchased SKU lines from the active cart and advances the cart revision.
Pending and failed orders do not remove items.
`GET /orders` lists the buyer's created orders. Payment gateway callbacks remain
separate from order creation.

## Verification

```powershell
npm test
npm run typecheck
npm run build
```

Opt-in PostgreSQL tests use an outer rollback transaction, validate SYSTEM_ENV=DEV,
and do not run migrations or leave account/cart/session/audit/outbox rows behind:

```powershell
$env:NODE_ENV = "development"
$env:NEXUS_CART_SQL_TEST = "1"
npm test -- --run tests/cart-postgres.test.ts
```

The SQL tests require existing active Buyer role permissions and a stocked SKU.
They cover real SQL snapshots, JWT login, catalog, GET/POST/PATCH/DELETE and checkout
validation. Unit/HTTP tests cover concurrent service adds, bigint money precision,
ownership, expiry, SKU/stock changes, CSRF, permission/DTO rejection and rollback.
