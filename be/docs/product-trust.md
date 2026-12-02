# Product reviews and verification records

The Buyer product detail page reads reviews and verification records from the Product Trust API.
These endpoints return persisted records; the API does not manufacture sample reviews or certificates.

## Reviews

- Public reads return a paginated list, average rating and count.
- Reviewer names are masked in public responses.
- Creating a review requires a Buyer with `PRODUCT.REVIEW.CREATE` and a completed order containing the product.
- A Buyer can create at most one review for the same order/product pair. Ratings are integers from 1 to 5; text is optional and limited to 2,000 characters.
- The Checkout module exposes the completed-purchase check to Product Trust; Product Trust does not query Commerce-owned order tables.
- New reviews are public immediately, as approved for this feature.

## Verification records

- Public reads include the issuing organization, certificate number, finding, inspection time and HTTPS document URL.
- Only `ADMIN`, `SUPPORT` or `SUPPORT_STAFF` actors with `PRODUCT.VERIFICATION.MANAGE` can create or update records.
- Documents remain in an external HTTPS location; this API does not upload or proxy files.
- Support/Admin UI for record management is not included; use an authorized API client until a dedicated UI is approved.

## Auction lookup

`GET /buyer/auctions?productId=<uuid-or-numeric-id>` filters visible auctions by exact product identity. Discovery includes scheduled and active auctions, ordered newest first; ended auctions remain available through a buyer's auction history and authorized detail/history endpoints. Auction list items include `product_id`, allowing the product detail page to connect the right auction without matching on names.

Buyer auction details use `ws(s)://<host>/api/v1/buyer/auctions/stream`. After connecting with the application's same-origin `Origin`, send a JSON message shaped as `{"type":"subscribe","auctionId":"<auction-id>","accessToken":"<access-token>"}`. The server verifies the token, Buyer role, `AUCTION.VIEW` permission and access to the auction before joining the room. `auction:update` messages contain a viewer-specific authoritative auction detail snapshot, including current bid count, outbid state and end time. The current room broadcaster is process-local; deployments with multiple backend processes need shared fan-out for cross-process delivery.

## Deployment

Apply `migrations/002_product_trust.sql` after `001_checkout.sql` before deploying the new endpoints. Grant `PRODUCT.REVIEW.CREATE` to Buyer principals and `PRODUCT.VERIFICATION.MANAGE` to Admin/Support principals through the configured IAM permission store. The migration is not run automatically by the application.
