# Admin order aftercare and internal receipts

SRS 3.4.3 requires exceptional order handling, idempotent refunds, and an invoice or receipt for completed orders delivered through notifications. The agreed initial policy is full refunds with manual transfer evidence. Actual gateway execution remains for the payment integration team.

## Refund workflow

- Admin needs `ORDER.VIEW` and `ORDER.REFUND`. Support can read with `ORDER.VIEW`.
- `GET /api/v1/admin/orders/:orderUuid/aftercare` returns eligibility, refund history, linked dispute records, and receipt summary.
- `POST /api/v1/admin/orders/:orderUuid/refunds` accepts `{ reason, evidenceUrl, goodsReturned }`.
- `POST .../refunds/:refundUuid/decision` accepts `{ decision: "APPROVE" | "REJECT", note }`.
- `POST .../refunds/:refundUuid/complete` accepts `{ transactionReference, evidenceUrl, confirmed: true }` after an operator has transferred money outside the app.
- Every POST requires an `Idempotency-Key` UUID. Reuse the same key and payload when the network result is unknown. Changed payload with the same key is rejected.

A request requires exactly one successful payment and refunds its full captured amount. Pending/approved/completed or failed refunds block another request. Active shipping labels or shipments must be resolved first. A dispatched/completed order requires return confirmation and HTTPS evidence. Requesting a refund sets `REFUND_PENDING` and blocks dispatch; rejection restores the saved previous status. Completion sets the payment and order to `REFUNDED`, records `MANUAL:<transactionReference>`, and releases uncommitted holds once. Returned physical stock is checked and entered by Seller through inventory, not silently restocked by the refund operation.

Refunds, immutable histories, dispute actions, audit entries, outbox events and Buyer in-app notifications commit atomically. Seller notifications consume the existing refund events. Duplicate manual references are rejected case-insensitively. No money is transferred by this implementation.

## Gateway handoff

Do not make `/complete` call a payment provider directly. Add a separate asynchronous provider operation with a stable provider idempotency key, persist its pending result before calling out, and reconcile signed callbacks before changing financial states. Reuse order locking, payment/amount checks, stock release and history/audit rules. Do not use the manual confirmation payload as proof of a provider refund. Reconcile legacy refunds lacking metadata rather than retrying them automatically. Partial refunds and multiple captured payments need separate allocation rules.

## Receipts

Every 15 seconds, a server worker processes up to 10 completed orders without invoices, including historical completed orders. Row locks with `SKIP LOCKED` prevent duplicate generation across server instances. Invoice creation, document hash and Buyer notification delivery commit in one transaction.

`GET /api/v1/receipts/:receiptUuid` is authenticated. Only its Buyer/Seller or Admin/Support with `ORDER.VIEW` can read it. `/receipts/:receiptUuid` on FE displays the internal receipt and supports browser print/save PDF. Buyer notifications include a clickable link. No email or tax invoice provider is used.

The receipt uses order/item snapshots, not current product names/prices. It stores a SHA-256 hash over the document fields and fails read with `RECEIPT_CHANGED` if source snapshots change. It is a document-integrity check, not a legally signed invoice. Historical invoices without hashes are explicitly marked unverified. Refunds remain separate financial history and do not rewrite the original receipt.

## Verification

Run `npm run typecheck`, `npm run build`, and `npx vitest run tests/order-aftercare.test.ts tests/admin-orders.test.ts` for input/permission tests. To enable SQL integration, use `NODE_ENV=development` and `NEXUS_ADMIN_ORDER_SQL_TEST=1` against the project's DEV database. Fixtures run inside an outer transaction which is always rolled back. No real refunds, emails or external provider calls occur.

Manual UI checks

1. Admin → Orders → eligible paid order → Aftercare. Record reason/evidence, approve or reject. Do this only on explicitly designated test orders.
2. While pending, verify Seller cannot dispatch. On rejection, verify the prior order status returns.
3. To test manual completion, use a designated test transaction/reference and evidence; never confirm a real customer's refund unless money has actually been returned. Confirming twice must not double-release stock.
4. Open a completed order's receipt, verify saved items and totals, then use print/save PDF. Open its link from the Buyer's notification inbox.
5. A different Buyer must receive 404 for that receipt; Support must be unable to mutate refunds.
