# ADR 0040: WooCommerce plugin

Status: Accepted (T-303, first part, 24 Dec 2026). Code: `integrations/woocommerce/raftaar-express`.

## Decision

- A small WordPress plugin, no dependencies, built only on the public API v1 (ADR 0039): sellers
  paste their API key and webhook secret; nothing else of ours runs on their site.
- Booking is a deliberate order action ("Book with Raftaar Express"), not automatic, so a
  seller checks the address first; the order id is the idempotency key, so a double press books
  once. COD is collected only for orders paid by cash on delivery.
- Webhooks are checked (HMAC-SHA256 of `t.body`, at most 5 minutes old, constant-time compare)
  before they touch an order; repeats are ignored by delivery id. Delivered orders are completed.
- Helpers are pure PHP and tested in CI (`.github/workflows/integrations.yml`).
- Next: publish the ZIP for sellers to download from `/seller/api`; then a Shopify app.
