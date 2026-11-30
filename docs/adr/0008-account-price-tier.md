# ADR 0008: Two price tiers, walk-in and seller account

Status: Accepted (founder decision, 30 Nov 2026)

## Context

TCS and Leopards charge walk-in customers more than sellers with a COD (corporate) account.
Our PK v1 rate card had one price for everyone, at the walk-in level. The founder asked that
sellers who open a COD account get a lower parcel price.

## Decision

- Every rate row has a tier: `walk_in` or `account`.
- Account rates are about 35% below walk-in (table in `docs/pricing/launch-rates.md`).
  COD fee (1%, minimum Rs 50), insurance and tax rules are the same for both tiers.
- The tier comes from the database, never from the screen: owners and staff of a seller
  whose status is `active` get account rates; everyone else gets walk-in.
- A quote uses one tier only. If a tier has no matching rate, the quote fails clearly; it
  never falls back to the other tier.
- Both tiers live in the same rule set, so they are reviewed and activated together by two
  admins, and a booked parcel keeps the tier and price it was booked with.

## Consequences

- Approving a seller lowers their prices from the next quote; suspending one raises them.
- Admins can change either tier through a new rule-set version (maker-checker).
- The TypeScript mirror (`packages/domain/src/pricing.ts`) filters by tier the same way and
  is tested against both tables.
