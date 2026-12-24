# ADR 0038: Seller referrals

Status: Accepted (amounts and rules approved by the founder, 24 Dec 2026). Research:
`docs/research/t074-referrals.md`. Sellers first; customers and riders follow.

## Decision

- Each seller has a code `RX-XXXXXX` (no 0/O/1/I) and a link `/join?ref=CODE`.
- A new seller applies a code within 30 days of joining and before their first delivered
  parcel (`/seller/refer`).
- **Blocked**: same seller or owner, same phone, same pickup address (normalised), shared CNIC
  between owners, or a ring (A → B after B → A). Cap: 10 rewarded referrals per referrer a year.
- **Newcomer**: Rs 20 credited on each of the first 10 delivered parcels (credited at delivery,
  so the booking price is unchanged).
- **Referrer**: Rs 1,000 when the newcomer's 50th parcel is delivered within 60 days of
  joining; held 14 days, then released by a daily job — unless flagged (shared payout account
  details), when finance approves or blocks with a note (`/admin/referrals`).
- Ledger: Dr REFERRAL_EXPENSE / Cr SELLER_PAYABLE, one idempotent journal per credit, paid in the
  next COD payout. Rules mirror `packages/domain/src/referral.ts`.
