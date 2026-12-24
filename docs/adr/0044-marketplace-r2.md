# ADR 0044: Marketplace and city warehouses (Release 2)

Status: **Proposed** (24 Dec 2026). Product spec: [docs/product/marketplace-r2.md](../product/marketplace-r2.md).
Numbering: 0042 is left for the community-carrier ADR (T-300) and 0043 is the second-country ADR
(T-305), both in open pull requests.

## Context

Release 1 already has: sellers and KYC, the reserved catalogue tables (`products`, `buyers`,
`buyer_scores`, T-026), seller fulfilment (`fulfilment_skus`, `fulfilment_bins`,
`fulfilment_stock`, `fulfilment_orders` with reservations, `fulfilment_moves`, ADR 0036), booking
(`book_parcel`), the parcel state machine, COD collection, the double-entry ledger
(`private.post_journal`: `COMPANY_BANK`, `RIDER_CASH`, `SELLER_PAYABLE`, `SELLER_PREPAID`,
`DELIVERY_REVENUE`, `FULFILMENT_REVENUE`, `CUSTOMER_CREDIT` …), payouts and delivery ratings.

## Decision

Build the marketplace **on top of fulfilment**, not beside it. A marketplace order is a buyer-facing
wrapper that creates one fulfilment order and one parcel. Stock, picking, packing, delivery and
COD keep their existing rules.

### Data model (new tables, all with RLS)

| Table                     | Key columns                                                                                                                                                                       | Notes                                                                                               |
| ------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------- |
| `products` (reserved)     | seller_id, sku, name, unit, attributes, unit_price_minor                                                                                                                          | Reuse the T-026 table as the seller's catalogue; add `name_ur`, `category_id`, `description`.       |
| `product_variants`        | product_id, sku, attributes (size, colour), price_minor, fulfilment_sku_id                                                                                                        | Each sellable variant maps to exactly one `fulfilment_skus` row (the stock unit).                   |
| `categories`              | slug, name_en, name_ur, parent_id, banned                                                                                                                                         | Admin-managed; `banned` blocks listing.                                                             |
| `listings`                | variant_id, node_id (hub), status (draft, review, live, paused, removed), price_minor, compare_at_minor, return_days, photos                                                      | One listing per variant per hub. Buyer city sees listings whose hub serves that city.               |
| `marketplace_orders`      | public_ref, buyer_id (reserved `buyers`), seller_id, node_id, status, payment (cod, prepaid), items_minor, delivery_minor, total_minor, parcel_id, fulfilment_order_id, placed_at | Status: pending_payment, placed, packed, shipped, completed, cancelled, return_requested, returned. |
| `marketplace_order_items` | order_id, listing_id, variant_id, qty, unit_price_minor                                                                                                                           | Prices copied at order time.                                                                        |
| `stock_reservations`      | —                                                                                                                                                                                 | **Not a new table**: reuse fulfilment order reservations (open orders reserve units, ADR 0036).     |
| `product_reviews`         | order_item_id, buyer_id, stars, text, status                                                                                                                                      | One per delivered item; moderated like delivery ratings.                                            |
| `return_requests`         | order_id, reason, requested_at, decision, decided_by, parcel_id (return)                                                                                                          | Within `return_days` of DELIVERED.                                                                  |

Available stock for a listing = `fulfilment_stock` on hand at that hub minus units reserved by open
fulfilment orders. `place_marketplace_order` locks the stock rows, checks availability, creates the
fulfilment order (which reserves), books the parcel with `book_parcel` and links both, all in one
transaction. Overselling is impossible for the same reason it is in fulfilment today.

### Money (no rule changes in slice 1–3)

- **COD orders**: the parcel's COD amount is the order total. Collection, rider cash, deposits and
  `SELLER_PAYABLE` work exactly as for any COD parcel today. Delivery fees are charged as for any
  parcel. Fulfilment fees post monthly from COD as built in T-309.
- **Commission**: needs a new revenue account (`MARKETPLACE_REVENUE`) and a journal at
  DELIVERED (Dr `SELLER_PAYABLE` / Cr `MARKETPLACE_REVENUE`). **This is a money-handling change:
  it requires a founder decision on the rate and a Product Specification Pack update in the same
  pull request (CLAUDE.md).** Until then, slices run with commission 0 (fees only).
- **Prepaid orders**: buyer money received into `COMPANY_BANK` against a new liability
  (`BUYER_PREPAID`) until DELIVERED, then moved to `SELLER_PAYABLE`; refunds reverse it. **Also a
  money change — founder decision + spec update before building.** v1 can launch COD-only.
- **Returns and refunds**: COD returns before delivery are RTO (no money moved). Refunds after a
  delivered COD order need a buyer refund path (bank/wallet or `CUSTOMER_CREDIT`) — **money
  change, founder decision.**

### Trust and safety

Reuse buyer phone OTP, COD risk limits and `buyer_scores`; listing moderation for a seller's first
20 listings; banned categories; complaints routed to the existing complaints module.

## Phased slices (suggested task IDs)

| Slice | Task  | What                                                                                                                         | Money change? |
| ----- | ----- | ---------------------------------------------------------------------------------------------------------------------------- | ------------- |
| 1     | T-304 | This spec and ADR                                                                                                            | No            |
| 2     | T-560 | Catalogue: categories, products (Urdu/English), variants mapped to fulfilment SKUs, seller listing screens, admin moderation | No            |
| 3     | T-561 | Buyer browse/search by city, product page with delivery day and fee                                                          | No            |
| 4     | T-562 | Cart + COD checkout: `place_marketplace_order` → fulfilment order + `book_parcel`; order page; cancel before pick            | No            |
| 5     | T-563 | Product reviews and seller ratings                                                                                           | No            |
| 6     | T-564 | Commission at DELIVERED (`MARKETPLACE_REVENUE`) and seller statement lines                                                   | **Yes**       |
| 7     | T-565 | Prepaid payments (`BUYER_PREPAID`) and refunds                                                                               | **Yes**       |
| 8     | T-566 | Returns within window (pickup or counter drop), restock via fulfilment                                                       | Yes (refunds) |
| 9     | T-567 | City warehouse space rules and inter-hub stock transfer loads                                                                | No            |

## Consequences

- No second stock system: hub staff keep one screen, and stock audit stays in `fulfilment_moves`.
- Marketplace orders are ordinary parcels to riders, hubs and finance.
- One seller per order in v1 keeps one parcel per order; multi-seller carts later split into
  several parcels.
- Money slices (6–8) are gated on founder decisions; the rest can ship COD-only with fees.
