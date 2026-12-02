# VietQR checkout

Apply `migrations/004_vietqr.sql` before deploying this feature. It adds the VietQR payment fields and backfills `payments.user_id` from each order's Buyer for existing payments. Set these backend-only environment values to the account that receives transfers:

- `VIETQR_BANK_ID`: VietQR bank identifier (for example, the bank BIN).
- `VIETQR_BANK_NAME`: display name shown to the Buyer.
- `VIETQR_ACCOUNT_NO`: beneficiary account number.
- `VIETQR_ACCOUNT_NAME`: beneficiary account name.
- `VIETQR_TEMPLATE`: retained for deployment compatibility; the backend continues to generate the offline plain VietQR image.
- `SEPAY_API_TOKEN`: optional SePay User API token. When configured, `GET /api/v1/payments/check-status/{orderId}` checks recent incoming SePay transactions and confirms an exact checkout reference with an incoming amount at least equal to the persisted checkout total. The token must remain backend-only.
- `SEPAY_WEBHOOK_API_KEY`: optional dedicated secret for authenticating SePay webhook requests. If unset, `SEPAY_API_TOKEN` is used for webhook authentication.
- `PAYMENT_CALLBACK_SECRET`: random secret of at least 32 characters, shared with the webhook sender.

The QR endpoint returns the EMVCo/NAPAS VietQR payload in `qrCode` and an SVG data URL in `qrUrl`; both are generated offline by the official `vietqr` Node.js library. The image is embedded in the response rather than loaded from `img.vietqr.io`. Creating the QR does not itself confirm a transfer. A bank statement integration/provider must post `POST /api/v1/payments/webhook` with the exact JSON shape below and send `x-nexus-signature` as the hex HMAC-SHA256 of the unmodified request body, using `PAYMENT_CALLBACK_SECRET`.

```json
{
  "eventId": "provider-unique-event-id",
  "transferContent": "NEXUS123",
  "amount": 125000,
  "providerReference": "provider-transaction-id"
}
```

The signed generic webhook at `POST /api/v1/payments/webhook` records bodies in `payment_logs`, then confirms only when the signature, checkout-bound transfer content, and exact combined order amount match. SePay should post its standard `transferType`, `transferAmount`, `content`, `referenceCode`, and `id` payload to `POST /api/v1/payments/vietqr/webhook` with `Authorization: Bearer <SEPAY_WEBHOOK_API_KEY>` (or the configured `SEPAY_API_TOKEN`). The SePay handler ignores outgoing transfers and applies an incoming transfer only when its `NEXUS` reference matches the checkout and its amount is at least the persisted checkout total. Callback records make duplicate SePay transaction IDs idempotent.

A VietQR checkout may retain separate seller orders, but their persisted totals are paid through one payment reference and one QR. A verified webhook applies the payment result to every seller order in that checkout and publishes a paid event to active streams. Do not mark transfers paid based only on the QR landing page or an unverified Buyer request.

`POST /api/v1/payments/create-qr` accepts `{ "orderIds": ["123", "124"] }` with all seller-order IDs returned by a single checkout. The backend verifies ownership and common checkout idempotency, then returns one QR with `amount` equal to the sum of persisted `total_amount` values and sets a short-lived HttpOnly cookie scoped to the matching stream endpoint. A single `orderId` remains supported for legacy callers. While the payment page is open, the Buyer frontend opens one `EventSource` to `GET /api/v1/payments/vietqr/{orderId}/stream`. The stream immediately reports already-paid orders, sends 15-second heartbeat comments, and closes after `paid`. In development, when `SEPAY_API_TOKEN` is configured, the server performs a background SePay check while the stream remains open; the manual status button remains as a network fallback.

The backend uses `VIETQR_BANK_ID`, `VIETQR_ACCOUNT_NO`, and `VIETQR_ACCOUNT_NAME` to create the QR. For example, `VIETQR_BANK_ID=MB` is resolved by the library to MB's bank BIN. The SDK builds the transfer payload and SVG image locally; it does not require VietQR API credentials or make a QR-generation network request.

`POST /api/v1/payments/mock-success` is available only when backend `NODE_ENV=development`; it still requires the authenticated Buyer to own a pending VietQR order and updates the whole checkout group. Frontend development mode exposes the corresponding test button. It must not be used as evidence of a real transfer. After confirmation, only the purchased cart lines are removed; unselected lines remain.
