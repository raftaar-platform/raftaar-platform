# ADR 0015: Rider pay, outlet commission and hub fee

- Status: Accepted (founder approved, 7 Dec 2026). Numbers may be tuned later; code reads them
  from `packages/domain/src/partner-terms.ts` (to become an admin setting).
- Context: riders, outlet (counter) partners and hub partners can now apply online (T-125 to
  T-128). Founder direction: rider pay like foodpanda; permanent riders after 3 months get a
  basic salary plus commission; outlet and franchise terms in line with TCS, Leopards and M&P.

## Market research (secondary sources, Dec 2026; couriers do not publish franchise terms)

- foodpanda Pakistan: per-order pay by distance; about Rs 60–120 per delivery; full-time riders
  up to about Rs 10,000 a week; new riders about Rs 35–40k a month.
- Minimum wage: Punjab Rs 40,000 a month (26 days, notified Sep 2025); Sindh Rs 43,000 (2026-27).
- TCS: reported 8–15% commission per shipment for express-centre partners plus Rs 20–50 per COD
  collection; other sources say TCS mostly runs company-owned centres.
- Leopards: franchise processing fee reported Rs 50,000 (major cities) / Rs 25,000 (others).
- M&P: initial royalty, then a percentage of gross turnover.

## Decision

| Who                                       | Terms                                                                                                                                                                                                    |
| ----------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Freelance rider                           | Rs 80 per completed pickup or delivery up to 3 km, + Rs 12 per extra km; Rs 30 for a failed attempt; weekly payout                                                                                       |
| Permanent rider (after 3-month probation) | Basic = provincial minimum wage (Punjab Rs 40,000, Sindh Rs 43,000) + Rs 20 per completed parcel; EOBI / social security registration by HR                                                              |
| Outlet / counter partner                  | 12% of the delivery fee (before tax) on parcels booked at the outlet; Rs 20 per COD parcel handed over or collected; one-time onboarding fee Rs 50,000 (major city) / Rs 25,000 (smaller city or tehsil) |
| Hub partner                               | Rs 15 per parcel received and dispatched; review after 3 months                                                                                                                                          |

## Consequences

- Join pages show these terms. Outlet and hub partners apply online (T-127/T-128); approval only
  creates the node and the staff login. The onboarding fee is collected offline for now and is not
  posted to the ledger until settlement (T-143).
- Ledger posting of partner earnings comes with settlement
  (T-143) and must follow the existing double-entry rules.
- Verify against a real franchise agreement when one is available; update this ADR if changed.
