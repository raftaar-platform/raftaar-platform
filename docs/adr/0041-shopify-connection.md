# ADR 0041: Shopify connection

Status: Accepted (T-303 Shopify, slice 1, 24 Dec 2026). Founder: sellers in every city also sell
on Shopify, so Shopify is supported alongside the API and the WooCommerce plugin — not instead
of them; nothing in Raftaar depends on Shopify.

## Why an app at all

Since 1 January 2026 Shopify no longer lets merchants create "custom apps" in their admin that
hand out an access token. A store can only grant access through an app made in Shopify's Dev
Dashboard, using Shopify's authorization code grant. So Raftaar has one app (made by the
founder in the Dev Dashboard; its client id and secret are GitHub secrets copied to the Worker
at deploy), and each seller approves it for their store once.

## Decision

- `/seller/shopify` → `/api/shopify/install` (signed-in shop owner, store name checked) →
  Shopify approval → `/api/shopify/callback`: state cookie (httpOnly, 10 minutes) and Shopify's
  HMAC are checked, the code is exchanged server to server, and the token is saved for that
  seller (`shopify_connections`; the token column is not granted to any app role; only the
  owner's own server request reads it back via `shopify_token`). One store, one seller.
- Scopes: `read_orders`, `read_merchant_managed_fulfillment_orders`,
  `write_merchant_managed_fulfillment_orders` (to read orders and send tracking back).
- `/api/shopify/webhooks`: HMAC-checked; `app/uninstalled` and `shop/redact` delete the
  connection; customer privacy topics need no action (no Shopify customer data is stored).
- Next slice: list unfulfilled orders, "Book with Raftaar" per order (the normal seller booking
  rules), and create the Shopify fulfillment with our tracking number and link.

## Slice 2: book from Shopify orders

`/seller/shopify` lists the store's open, unfulfilled orders (Admin GraphQL `orders`, newest 25,
read on each visit, nothing copied into our database). "Book with Raftaar" re-reads that order
on the server, books it through the normal `book_parcel` (same prices, limits and checks; the
idempotency key `shopify-<order id>` makes a double press book once), then creates the Shopify
fulfillment with our tracking number and link (`notifyCustomer: true`). COD is collected only
for orders paid with Shopify's cash-on-delivery method, for the amount still owed. Weight comes
from the order (500 g if missing); the city must match one of our cities by name.

## Slice 3 (T-544): install from Shopify and expiring tokens

- **Install from Shopify.** Shopify opens our app URL (`/seller/shopify`) with a signed link
  (`shop`, `timestamp`, `hmac`). The page hands it to `/api/shopify/install`, which checks the
  signature and that the timestamp is within a day, then goes straight into OAuth: the merchant
  never types a shop name (App Store rule 2.3.1). If they are not signed in to Raftaar, the shop
  is kept for 30 minutes in an httpOnly cookie signed with the app secret, and after sign-in
  (or seller sign-up) `/seller/shopify` shows "Finish connecting". Opening the app from Shopify
  when that store is already connected just shows the page. The typed store name stays as a
  fallback for direct connections.
- **Expiring offline tokens.** The code exchange sends `expiring=1`; Shopify returns a 1-hour
  access token and a 90-day refresh token that rotates on every refresh. Both expiry times and
  the refresh token are stored next to the access token, in columns no app role can select.
  Before each call to the store (`freshShopifyToken`) we refresh 5 minutes early with
  `grant_type=refresh_token`; `save_shopify_tokens` stores the new pair only if the token it
  replaces is still current, so two refreshes at once cannot overwrite a newer pair. Stores
  connected before T-544 are migrated once with Shopify's token exchange
  (`subject_token_type` = offline access token, `expiring=1`); if that call fails the old token
  keeps working and we try again next time.
