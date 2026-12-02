# Seller Orders integration

## Ownership and contract

`/api/v1/seller/orders` uses the authenticated Seller identity. Caller-supplied seller identifiers are rejected. Order identifiers returned by these endpoints are UUIDs; checkout's existing internal identifiers and responses remain unchanged. Money is returned as decimal strings. Dates are ISO UTC; date filters use UTC calendar days, inclusive of both selected dates.

- `GET /seller/orders`: `ORDER.LIST`; optional `q` (order code), `status`, `paymentStatus`, `from`, `to`, `page`, `pageSize` (maximum 50). Newest first. Returns `{items,totalItems,totalPages,page,pageSize}` in the standard envelope.
- `GET /seller/orders/:orderId`: `ORDER.VIEW`; returns product/price snapshots, shipping-address snapshot, order history, payment summary, shipments and server-authorized action capabilities. A foreign or absent order returns the same 404.
- `POST /seller/orders/:orderId/cancel`: `ORDER.VIEW` and `ORDER.CANCEL`; strict `{version,reason}` body. Reason: 5–350 characters. Version comes from the detail response.
- `POST /seller/orders/:orderId/dispatch`: `ORDER.VIEW` and `PRODUCT.UPDATE`, matching the existing warehouse route. Strict `{version,note}` body and UUID `Idempotency-Key`. Delegates to `OrderStockService.dispatch`; does not implement another inventory mutation path.

All routes require `SELLER`. Mutations retain the application's Origin/custom-header CSRF checks. No unrestricted order-status update endpoint is exposed.

## Checkout compatibility (ORDER-09)

Checkout continues to create one order per Seller and owns original prices, totals, address snapshots, payment callbacks and initial statuses. Online orders start `PENDING_PAYMENT`; successful callbacks produce `PAID`. COD checkout produces `PROCESSING` with a pending COD payment. Seller Orders reads these records without changing checkout code, repricing items or reading the Buyer's current address as the historical shipping address.

## Actions and lifecycle

Direct cancellation permits only `PENDING_PAYMENT`, `PAYMENT_FAILED`, or unpaid COD `PROCESSING` orders. It rejects any successful payment, non-cancelled shipment, or committed stock. Paid cancellation requires a separate refund workflow and is intentionally unavailable as a direct action. Refund processing is not implemented by this feature.

Cancellation locks the owned order, checks its version and state, calls `StockReservationService.release` using the same database transaction, cancels pending payments, and persists the reason/timestamp, status history, audit, `OrderCancelled` event and outbox. Any failure rolls back all changes. Repeating cancellation of an already cancelled owned order does not release stock twice.

Seller Orders no longer displays a separate dispatch button (`canDispatch: false`). Creating a shipment leaves total stock unchanged; Shipping automatically commits confirmed holds and changes the order to `SHIPPING` when the shipment becomes `PICKED_UP`. Delivered shipments become `COMPLETED`. Old dispatch APIs remain for compatibility, and already committed orders are never deducted twice at pickup. Order and shipment statuses remain separately visible, including failed/returned/cancelled shipments. The FE refreshes on focus/every 30 seconds while no confirmation or mutation is pending; manual refresh is available.

History is read from persisted snapshots and status-history rows; finished/cancelled orders are never deleted. SKU/product archival does not remove order items from the view.

## Verification

`tests/seller-order.test.ts` covers authorization, filters, stale versions, cancellation guards and delegation. Opt-in `NEXUS_SELLER_ORDER_SQL_TEST=1` runs actual checkout → Seller ownership → COD release/rollback and online payment → warehouse dispatch → shipment delivery against a database whose `SYSTEM_ENV` must be `DEV`. Fixtures run inside an outer transaction and are rolled back; no shared test IDs or existing rows are deleted.

`../fe/tests/seller-orders.test.ts` covers snapshot presentation, authorized actions, loading/empty/error states, confirmation locking, shipment presentation and API wiring.
