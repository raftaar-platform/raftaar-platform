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

## Founder decision, 24 Dec 2026

- Fulfilment fees **are taken from the seller's COD payout** (T-309), **and an advance is taken
  at the start** before a seller's stock is accepted. The advance amount is still to be set;
  proposal: one month of the bins the seller books (Rs 200 each) plus Rs 1,000 towards
  receiving and packaging, kept as a prepaid balance that later fees draw from first.
  Building this changes money handling, so the Product Specification Pack is updated in the
  same pull request.

Advance amount approved by the founder on 24 Dec 2026 as proposed. Built in T-309:
`record_fulfilment_advance` (finance, bank/wallet reference, Dr COMPANY_BANK / Cr
SELLER_PREPAID), bins only when the advance covers them, and `post_fulfilment_fees` after the
month ends (Dr SELLER_PREPAID then SELLER_PAYABLE / Cr FULFILMENT_REVENUE, once per
seller-month). Screens: `/admin/fulfilment` (finance), advance shown on `/seller/fulfilment`.

## Still open

- Sales tax on fulfilment services (tax adviser).
- Branded packaging pre-payment, insurance for stock held, and the locked high-value cage.
