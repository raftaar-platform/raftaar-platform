# ADR 0045: Dukaan OS data model and offline sync

Status: Proposed (T-402 slice 1, 24 Dec 2026). Spec: `docs/product/dukaan-os-mvp.md`.

## Context

Dukaan OS is shop software for kiryana, wholesale and garment shops: items, stock, bills, udhaar
and cash book, in Urdu, on one shared Android phone with unreliable internet. It must keep
working offline for hours and sync without losing or doubling a bill. We already have an
offline outbox for riders (T-062, ADR 0006; `apps/web/lib/shared/outbox.ts` and
`outbox-store.ts`) and a fulfilment stock model for hub stock (`fulfilment_skus`,
`fulfilment_stock`, `fulfilment_moves`, ADR 0036). Dukaan OS is the shop's own book-keeping:
it holds no Raftaar money and changes no parcel rules.

## Decision

### Data model (Postgres, owner-scoped with RLS)

- `shops` (id, owner profile, name, city, phone, plan) and `shop_members` (shop, profile, role
  owner/staff, PIN hash). Every table below has `shop_id`; RLS lets only that shop's members read
  or write, and only the owner sees cost prices and profit (column grants or a view).
- `shop_items` (name_ur, name_en, unit, pieces_per_carton, barcode, buy_price, sell_price,
  low_stock_level, online flag) and `shop_item_variants` (size, colour, own barcode and price).
- `shop_stock_moves` — **append-only** (insert only, like `reward_points` and `fulfilment_moves`):
  item/variant, quantity (+/−), reason (opening, purchase, sale, sale_return, adjustment,
  online_reserve, online_release), source document id. Current stock = sum of moves, cached in
  `shop_stock` and updated by trigger.
- `shop_parties` (customer or supplier, name, phone) and `shop_party_entries` — append-only
  udhaar ledger lines (credit sale, payment received, purchase on credit, payment made); balance
  = sum.
- `shop_bills` / `shop_bill_lines` (number per shop, payment mode cash / wallet / udhaar,
  discount, totals in paisa as integers) and `shop_purchases` / `shop_purchase_lines`.
- `shop_cash_entries` (opening, sale, receipt, expense, supplier payment, close with counted
  amount and difference).
- Amounts are integer paisa, as elsewhere in the platform. None of these tables touch
  `private.post_journal` or the money ledger: they record the shop's own money, not Raftaar's.

### Offline sync

- **Client-generated ids.** Every row and every event gets a UUID on the phone. Bill numbers are
  allocated per device in blocks (e.g. device prefix + counter) so offline bills never collide;
  the server keeps the printed number as is.
- **Event outbox, not row sync.** The phone stores changes as events (`bill_created`,
  `bill_returned`, `stock_adjusted`, `purchase_recorded`, `party_entry`, `cash_entry`,
  `item_upserted`) in IndexedDB, reusing the outbox pattern and `client_event_id` idempotency of
  ADR 0006. One RPC (`shop_sync(events jsonb)`) applies them in order, returns
  `APPLIED / REJECTED / CONFLICT` per event, and ignores repeats.
- **Append-only means few conflicts.** Stock, udhaar and cash are sums of events, so two phones
  selling offline just add moves; nothing is overwritten. Negative stock after sync is allowed
  and flagged for a count, not rejected (a sale that happened cannot be undone by the server).
- **Last-writer-wins only for item details** (names, prices, low-stock level), by server receive
  time, with the previous value kept in a history table so the owner can see what changed.
- **Pull.** After pushing, the phone pulls changes since its last cursor (per-shop sequence
  number) for items, stock totals and party balances. Full bill history stays on the server;
  the phone keeps the last 90 days for offline lookup.
- **Rules in the domain package.** Totals, discounts, carton/piece conversion, udhaar balance and
  daily cash difference are pure functions in `packages/domain` with tests, used by both the
  phone and the sync RPC, so offline and server totals always match.

### Links to Raftaar (no rule changes)

- "Send by Raftaar" calls the existing booking path with data from the bill; the parcel keeps
  its own state machine, COD and payout rules.
- Online stock (T-403): `online_reserve` / `online_release` moves are written when a marketplace
  order reserves or releases stock (ADR 0044), so shop stock and online stock are one number.

## Consequences

- Shops can bill all day offline; sync is idempotent and safe to retry.
- Stock can briefly go negative across devices; we show it and ask for a count rather than block
  a sale.
- Append-only tables grow; we archive bills older than the retention period agreed with the
  founder (default: keep 6 years, matching normal business record practice; to confirm).
- FBR POS integration (T-574) would need fiscal invoice numbers issued online; that is a later
  decision and may require Tier-1 shops to be online at sale time.

## Alternatives considered

- **Row-level sync with a generic engine** (e.g. CRDT or a sync service): more moving parts and a
  new dependency; our data is naturally append-only, so an event outbox is enough.
- **Native Android app**: better printer and barcode access, but a second codebase and Play
  Store releases. The PWA uses Web Bluetooth/print-share for thermal printers first; revisit if
  printer support is not good enough in usability tests.
- **Reusing fulfilment tables for shop stock**: fulfilment stock is Raftaar-held stock in hubs
  with fees attached; mixing it with a shop's own stock would blur who owns what. Kept separate,
  linked only through marketplace reservations.
