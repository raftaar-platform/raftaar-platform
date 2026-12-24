# ADR 0036: Seller fulfilment at main hubs

Status: Accepted (price card approved by the founder, 23 Dec 2026)

## Context

Sellers want to keep stock with us so we pick, pack and ship (research and price card:
`docs/research/t307-seller-fulfilment.md`).

## Decision

- **Bins**: hub staff add shelf bins or pallet places per hub and give each empty bin to one
  seller. Each assignment is a dated hold; storage is charged from holds.
- **Products**: sellers list their own SKUs (code + name).
- **Receiving**: hub staff count units into the seller's bin against a delivery note; returned
  items are restocked the same way as RETURN. Every change is a stock move (audit trail).
- **Counts**: only the hub manager corrects a bin count, with a written reason (audited).
- **Orders**: a seller orders from stock at one hub; open orders reserve units, so two orders
  cannot promise the same stock. Staff pick the whole order or nothing (smaller bins first),
  then pack and attach the seller's booked parcel by tracking number (BOOKED or CONFIRMED,
  same seller, once).
- **Charges**: `fulfilment_month` returns raw counts; `packages/domain` `fulfilmentStatement`
  prices them with the approved card (receiving Rs 5/unit min Rs 200; storage Rs 200/bin or
  Rs 3,000/pallet a month, 30 days free from the first bin; pick and pack Rs 30 + Rs 5 per extra
  item; plain packaging Rs 15/25/60/100; returns Rs 30). Sellers see it on `/seller/fulfilment`.
- Screens: `/seller/fulfilment`, `/hub/fulfilment`.

## Not decided here (needs the Product Specification Pack update and a founder decision)

- Taking fulfilment fees from the seller's COD payout (money handling). Until then the
  statement is shown, not posted to the ledger.
- Branded packaging pre-payment, insurance for stock held, and the locked high-value cage.
