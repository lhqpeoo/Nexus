# Buyer shopping assistant

The Buyer chat window has separate **Nhắn người bán** and **Trợ lý AI** tabs. Product/order/auction chat entry points open the matching Seller conversation with its context. Buyer–Seller messages, unread badges, realtime updates and Seller FAQ use the existing Chat APIs; AI uses its own endpoint and conversation state. AI never forwards questions to Sellers. Only authenticated users with the BUYER role can call the assistant API.

## Configuration

Set these server-only values in `nexus-be/.env`, then restart BE:

```dotenv
GEMINI_API_KEY=
GEMINI_MODEL=gemini-3.1-flash-lite
```

Use a model available to the project's Gemini API key. Never place the key in a `VITE_` variable, browser bundle, log, screenshot, commit, or chat. The checked-in `.env.example` contains empty placeholders only.

## Endpoints

- `GET /api/v1/buyer/ai/status` → `{ available: boolean }`; does not expose the key or model configuration.
- `POST /api/v1/buyer/ai/messages` → `{ answer, products, auctions, actions }`.
- Body: `{ message: string, history: [{ role: 'user' | 'assistant', text: string }], context?: { productIds: string[], auctionIds: string[] } }`. Maximum message 1200 characters; history at most 6 entries of 600 characters each; context at most 4 UUIDs per entity type.
- Same Origin and `X-Nexus-Request: 1` are required for POST, with the standard authenticated bearer session.
- Rate limit: 10 messages/minute per authenticated user; one concurrent generation per user.

The backend first asks Gemini to extract public catalog search terms and VND budget filters, then reads **the existing CatalogService** (active, in-stock public products only). A second Gemini call receives only these product cards and a bounded usage guide. Product IDs are checked against the retrieved catalog; the model cannot invent card URLs/prices or invoke order/payment/chat mutations. Each provider call has a 25-second timeout. Client disconnect aborts pending generation. Quota/auth/provider/timeout/JSON failures map to short errors without exposing upstream response bodies.

Only question/history text and public product/auction fields are sent to Gemini. Context IDs from FE are untrusted: product detail and Buyer-authorized auction detail are read again, with only public fields passed to the model. The assistant has no access to orders, recipient/address/payment records or Seller private settings. It cannot place orders, bid, pay, cancel/refund or send messages to Sellers.

## Cart and navigation actions

AI outputs proposals only. Closed action types are `OPEN_PAGE` (PRODUCTS/CART/ORDERS/AUCTIONS), `OPEN_PRODUCT`, `OPEN_AUCTION`, and `ADD_TO_CART`. Entity IDs must belong to verified response cards; add quantities are integers 1–99 and auction-only products are rejected. Arbitrary URLs, SKU IDs and executable commands are never accepted from the model.

FE provides fixed navigation shortcuts and action buttons. Before adding a cart item it fetches the current product detail, requires a valid active SKU (explicit variant selection if more than one), shows quantity/price/stock and waits for **Xác nhận thêm vào giỏ**. It then calls the existing authenticated CartController/API; success is shown only after that API succeeds. Cart badge/state use the shared cart scope. Opening Orders navigates to the existing page without sharing its private data with Gemini. These actions do not create orders or charge money.

Conversation state stays in FE memory, survives closing the window/tab switches, and resets on logout/account/portal change. No DB migration or persisted AI chat history is added. Gemini responses are displayed as plain text; product links are constructed by the application. Prices and availability must be checked again on the product/checkout page.

## Current limits

- Only the latest 6 history entries (600 characters each) are sent with a question. Reloading the page clears the conversation.
- Catalog retrieval uses up to 3 keyword searches and at most 12 unique candidate products; at most 4 cards are shown. It is not a full-catalog ranking or a guarantee of the cheapest/best product.
- Comparisons use public name/category/brand/condition/list price/availability. Auction suggestions include the current public price/status at query time. Detailed product descriptions, technical specifications and reviews are not loaded for AI; auctions are not subscribed to realtime updates inside the assistant.
- Readiness checks time out after 10 seconds. They check server configuration, not provider quota/key validity; generation failures are shown when sending a message.
- Each question normally makes 2 Gemini calls (search planning and answer generation). The application rate limit is 10 questions/minute per Buyer per BE process, with one active reply per Buyer; provider limits are separate. Multi-instance deployment would require a shared rate-limit store.
- No web browsing, image/file understanding, personal order lookup, payment confirmation, autonomous cart writes or human chat handoff is provided. Guide text must be maintained when site workflows change.

## Manual test

1. Start FE/BE, log in as Buyer, open Chat from the floating button or header, then select Trợ lý AI. Switch back to Nhắn người bán to check existing messages, unread counts and realtime connection.
2. Ask `Tìm đồng hồ dưới 5 triệu`; check suggested cards against the product detail/catalog and try a product link.
3. Ask `Thanh toán VietQR thế nào?` or `Làm sao tham gia đấu giá?`; there should be no order/payment action and no invented fees/policy.
4. Follow up with a different budget; verify context stays within the current conversation.
5. Close/reopen Trợ lý AI; messages should remain. Start a new conversation; messages/draft clear.
6. Test Dừng/Thử lại, missing key, invalid key, quota/timeout, and account switching. Missing configuration disables sending and does not simulate a successful AI reply.
7. Check 390px and desktop layouts, long messages and missing product images. Seller/Admin-only accounts cannot access the assistant API.
8. Ask to add a suggested item (including a follow-up such as `Thêm 2 mẫu đó vào giỏ`). Verify no cart write happens until confirmation. Check variants, out-of-stock, already-in-cart quantity, duplicate clicks, API failure and real success/badge update.
9. Ask to open products/cart/orders/auctions; click the proposed fixed link. Ask for a specific auction and verify its public detail link. No automatic bid/order/payment mutation should happen.

Automated tests use injected Gemini responses and catalog/auth fixtures; they do not make paid calls or mutate the shared DB.

References: [Gemini API keys](https://ai.google.dev/gemini-api/docs/api-key), [generateContent](https://ai.google.dev/api/generate-content), [model information](https://ai.google.dev/gemini-api/docs/models).
