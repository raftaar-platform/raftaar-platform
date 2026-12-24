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

## Riders (T-074, second part)

- Rider codes `RD-XXXXXX` (never confused with seller codes) and a link `/apply/rider?ref=CODE`;
  the new rider applies the code on `/rider/refer` within 30 days and before the first delivery.
- **Blocked**: same person, same phone, shared CNIC, or a ring. Cap: 5 rewarded referrals per
  referrer per calendar month.
- **New rider**: Rs 500 at the 50th delivery within 60 days (parcels plus on-demand local jobs).
- **Referrer**: Rs 1,500 when the new rider reaches 100 deliveries within 30 days; held 14 days,
  then paid by a daily job only if the new rider has no cash left to hand in — otherwise flagged
  for finance on `/admin/referrals`.
- Ledger: Dr REFERRAL_EXPENSE / Cr RIDER_EARNINGS, paid in the normal rider payout.
- The research's "rating 4.5 or more" condition is not applied yet: rider ratings do not exist.
  It will be added with ratings.

## Two-person release

Paying a flagged reward needs two different finance people (research rule 4, like payouts): the
first approval is recorded and the reward keeps waiting; a second finance person pays it.
Blocking stays a one-person action. Applies to seller and rider rewards.

## Customers (design approved by the founder, 24 Dec 2026)

- Customer codes `RC-XXXXXX`; link `/send/refer?ref=CODE`. A new customer enters the code before
  their first home-pickup booking, within 30 days of signing up, and gets **Rs 50 credit at once**.
- Up to Rs 50 of credit comes off each booking's price (`customer_book_pickup`), so the price on
  the booking form, the rider's pickup note, the email and "My bookings" all show the lower amount,
  and the rider or counter collects Rs 50 less.
- When the fee is collected (`collect_customer_fee`): Dr NODE_CASH or COMPANY_BANK (cash taken) +
  Dr CUSTOMER_CREDIT (credit used) / Cr DELIVERY_REVENUE and TAX_PAYABLE as before, so revenue and
  tax are unchanged; the discount is the REFERRAL_EXPENSE posted when the credit was given
  (Dr REFERRAL_EXPENSE / Cr CUSTOMER_CREDIT, a company-level liability with a per-customer table
  `customer_credits`).
- **Referrer**: Rs 50 credit when the new customer's first booking is delivered and paid; at most
  10 a month. A cancelled unpaid booking gives its credit back.
- This changes money handling: the founder approved it on 24 Dec 2026; the Product
  Specification Pack (kept outside the repo) needs the same rule added.
