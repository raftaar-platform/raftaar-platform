# Marketplace and city warehouses (Release 2, T-304)

Status: **Draft for founder review** (24 Dec 2026). Nothing here is built yet. The data model and
money flow are in [ADR 0044](../adr/0044-marketplace-r2.md).

## Why

Small sellers cannot keep stock in other cities, so delivery is slow and returns are high. Buyers
in small towns get fewer choices. We already run city hubs, seller fulfilment (bins, stock, pick
and pack, [ADR 0036](../adr/0036-seller-fulfilment.md)), booking, tracking, COD, payouts and
ratings. A marketplace lets buyers order **stock already sitting in a hub in their city**. Most
orders then deliver the same or next day, and we earn commission, fulfilment and delivery fees on
the same order. Market context, competitors and unit economics:
[docs/research/r2-r4-verticals.md](../research/r2-r4-verticals.md) §3 (PR #253).

## Who it is for

| Role                        | What they need                                                                          |
| --------------------------- | --------------------------------------------------------------------------------------- |
| Buyer (Urdu-first, phone)   | Find a product in their city, see the price with delivery, pay COD or prepaid, track it |
| Seller (already on Raftaar) | List stock already held at a hub, set prices, see orders and payouts                    |
| Hub staff                   | Pick and pack marketplace orders with the existing fulfilment screen                    |
| Finance                     | Commission and fees settle through the existing ledger and payouts                      |
| Admin / trust and safety    | Approve sellers and listings, remove bad listings, handle complaints                    |

## Scope of Release 2

### Buyer

1. **Choose city** (from the live cities list; remembered on the phone). Browse only shows
   listings with stock at a hub that delivers to that city.
2. **Browse and search** by category and name, in Urdu and English (names stored in both; search
   matches either, plus roman Urdu). Filters: category, price, "delivers today".
3. **Product page**: photos, price, delivery fee and the expected day (same rule as T-545),
   seller name and rating, return policy.
4. **Cart** for one seller at a time in v1 (one order = one parcel; multi-seller carts later).
5. **Checkout**: phone (OTP), name, address with the T-533 address check. Payment **COD** or
   **prepaid** (wallet/bank transfer with reference; card later). Max COD per order follows the
   existing COD risk rules.
6. **Order confirmation and tracking** through the existing `/track` page and messages.
7. **Returns**: request within the seller's return window from the order page; the rider collects
   on the next run or the buyer drops at a counter. Refused-at-door follows RTO as today.
8. **Rate** the product and the delivery (delivery rating already exists, T-535).

### Seller

1. **List from stock**: pick a fulfilment SKU held at a hub, add title (Urdu + English),
   description, photos, category, price, compare-at price and return window (0, 3 or 7 days).
2. **Stock shown = available units** (on hand minus reserved) at that hub. No overselling.
3. **Orders** list with status, and the parcel AWB once booked.
4. **Statement**: sales, commission, fulfilment fees, delivery fees and net payout on the
   existing payouts page.

### Hub

Marketplace orders arrive as ordinary **fulfilment orders** (ADR 0036). Staff pick, pack and attach
the parcel as today; nothing new to learn.

### Admin

Seller marketplace approval (KYC already done), listing moderation queue (first 20 listings per
seller reviewed), banned-category list, complaint handling through the existing complaints flow.

## How an order flows

```
Buyer checkout
  → marketplace order (PENDING_PAYMENT for prepaid, PLACED for COD)
  → stock reserved at the hub (existing fulfilment reservation)
  → fulfilment order created for the seller at that hub
  → parcel booked with the existing book_parcel (seller = listing seller, COD = order total
    for COD orders, 0 for prepaid)
  → hub picks, packs, attaches AWB (existing)
  → delivery, POD, COD collection (existing state machine, unchanged)
  → DELIVERED: order COMPLETED; return window starts
  → payout to seller on the normal cycle, less commission and fees
```

Cancellation before pick releases the reservation. Returns restock with the existing
`receive_fulfilment_stock(..., p_is_return => true)`.

## City warehouses

Phase 1 uses **space inside existing hubs** (no new rent). A city qualifies for its own
warehouse space when it has (proposal, founder to confirm): 300+ marketplace orders a month from
that city for 2 months, and 20+ sellers wanting stock there. Inter-hub stock transfer (seller
sends stock from Lahore to the Rahim Yar Khan hub) reuses linehaul crates as a "stock transfer"
load type — a later slice.

## Urdu-first UX rules

- Urdu is the default for buyers in pilot cities; every screen in both languages, Nastaliq with
  the T-539 line heights, 44 px targets (48 px for hub screens), checked at 360 px.
- Prices in Rs with Urdu labels; numbers, AWBs and phone numbers stay left to right.
- Product photos compressed on upload; pages usable on slow 3G before images load.
- Checkout in at most 4 steps; phone OTP instead of passwords for buyers.

## KPIs (targets proposed, founder to confirm)

| KPI                                 | Target after 3 months |
| ----------------------------------- | --------------------- |
| Orders delivered same/next day      | 85%                   |
| Return + refusal rate (marketplace) | under 10%             |
| Browse → order conversion           | 2%                    |
| Repeat buyers within 60 days        | 30%                   |
| Listings with stock at hub          | 95% of live listings  |
| Contribution per order              | Rs 165 (research §3)  |

## Out of scope for Release 2

Multi-seller cart, card payments, seller ads, inter-city delivery of marketplace orders from a
hub in another city (shown as "ships in 2–4 days" later), Dukaan OS live stock sync (T-403), B2B
pricing (T-405).

## Decisions needed from the founder

1. Commission rate (research assumes 5% of order value) and whether it varies by category.
2. Prepaid methods for v1 (bank transfer + wallet reference, as counters do today?).
3. Return window options and who pays return delivery (proposal: buyer for change-of-mind,
   seller for wrong or damaged items).
4. City-warehouse thresholds above.
5. Any money change in ADR 0044 §Money (commission account, buyer refunds) needs a Product
   Specification Pack update before it is built.
