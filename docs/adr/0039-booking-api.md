# ADR 0039: Public booking API v1

Status: Accepted (T-302 slice 1, 24 Dec 2026). Guide: `docs/api/v1.md`.

## Decision

- Seller API keys: `rx_live_` + 40 random letters and digits from the database's random source;
  only the SHA-256 hash is stored (the column is not readable by any app role), plus the first 12
  characters to recognise a key. Shop owners make and revoke keys; at most 5 active per shop.
- The key is the credential: `api_book_parcel` and `api_get_parcel` run with no signed-in user,
  check the key and the rate limit (60 a minute per key, fixed window), then use the same
  booking function as the seller portal (`private.book_parcel_for`, channel `api`). No booking or
  money rule changes.
- An idempotency key (the seller's order id) makes retries safe.
- Next slices: signed webhooks for state changes (slice 2), then the Shopify and WooCommerce apps
  (T-303) on top.
