# ADR 0046: Walking couriers

Status: Accepted for slice 1 (T-577, 24 Dec 2026). Later slices are planned here and need their
own review, and a founder decision where noted, before they are built.

## Context

The founder's vision for the local marketplace (T-568, 24 Dec 2026): every local shopkeeper can
list products, and people who live near the bazaar can earn by carrying small orders to nearby
buyers **on foot**. Many short local deliveries (a few hundred metres to 2–3 km) do not need a
motorbike rider. A walker network adds cheap, low-emission capacity in dense bazaars and gives
residents (students, women working near home, retired people) a flexible way to earn in hours
they choose.

Patterns reused: rider and community carrier applications (T-126, ADR 0042), rider proof of
delivery, local on-demand delivery (ADR 0030) and pure geo rules in `packages/domain/src/dispatch.ts`.

## Decision (slice 1, built)

- New role `walker` in `app_role`, added in its own migration (a new enum value cannot be used in
  the transaction that adds it).
- `/apply/walker` (Urdu first, English), linked from `/join`: email code sign-in, then name,
  mobile, city, area or bazaar, an **optional** home pin from the phone (rounded to 3 decimals,
  about 100 m, never shown in the admin queue), walking radius (500 m, 1, 1.5, 2 or 3 km), work
  days (ISO weekdays) and hours in Pakistan time (end 24 = midnight), and the **last 4 CNIC
  digits** only, checked in person at the hub as for riders.
- `walker_applications`: one row per person; row security on with no policy, so it is reached
  only through `apply_as_walker` (also re-apply after a rejection), `my_walker_application`,
  `walker_review_queue` and `review_walker` (admins only, never their own application, a reason of
  5+ characters to reject). All writes are audit-logged.
- Approval grants `walker` at the city's delivery hub or outlet (`private.delivery_node_for_city`);
  a city without one is refused (`AREA_NOT_SERVED`).
- Job eligibility rule (`walkerJobFit` in `packages/domain/src/walker.ts`, tested): pickup **and**
  drop both inside the walker's radius from home; walk between them at most 3 km (straight line x
  1.25); parcel at most 5 kg; only during the walker's own hours. The database will check the
  same limits when job offers arrive.
- The page tells applicants that earnings per delivery will be announced before the first jobs;
  no amount is promised.
- No payout, no change to the parcel state machine, money handling or proof-of-delivery rules.

## Planned (not built)

1. **Job offers from local orders** (after T-568 local shops and T-562 checkout): when a
   marketplace order's pickup (the shop) and drop (the buyer) both fit an available walker, offer
   it to the nearest fitting walkers first (same wave idea as ADR 0030), first accept wins in one
   conditional update. Orders that fit no walker go to riders as today.
2. **Proof of delivery**: reuse rider POD unchanged (delivery code or photo per the current rules).
   Walkers never collect COD in the first release unless the founder decides otherwise, so a
   walker job is prepaid or COD is collected by the shop/rider flow.
3. **Earnings** — **money change**: per-delivery fee for walkers, how it is funded (buyer fee,
   shop fee or Raftaar margin) and payout through the existing rider wallet and payout rules.
   Needs a founder decision and a Product Specification Pack update before any code.
4. **Safety and quality**: daylight-only default hours for new walkers, ratings (T-535 pattern),
   limits on open jobs per walker, and an incident button.

## Consequences

- Walkers can sign up and be vetted now, so the network is ready when local shop orders start.
- Nothing about money or parcel states changes in this slice; later slices are explicit about
  what needs a founder decision.
