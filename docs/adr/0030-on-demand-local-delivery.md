# ADR 0030: On-demand local delivery (phase 1)

Date: 19 Dec 2026 · Status: accepted (founder decisions, 19 Dec 2026) · Task: T-148 (FL-29)

## Context

Shops want a rider now to take a parcel straight to a buyer in the same city, like Bykea or
inDrive courier, which charge by distance. Our next-day rate starts at Rs 135 before tax.
Fuel rose sharply in 2026 and courier rates went up about 17% in March.

## Decision (founder, 19 Dec 2026)

- **Price before tax:** Rs 150 for the first 3 km, then Rs 30 for every started km, up to 15 km.
  Road distance is the straight line x 1.3. Provincial sales tax is added from `tax_rules`.
- **Rider share:** 80% of the fee; Raftaar keeps 20%.
- **Offers:** the 3 nearest free riders within 5 km of the shop (online in the last 2 minutes, not
  cash-locked, no job in hand, vehicle can carry the weight) get the job for 45 seconds; then the
  next 3. The first to accept gets it. The search stops after 10 minutes.
- **Proof:** the shop gets a 4-digit code to give the buyer; the rider needs it, and must be within
  500 m of the drop point, to finish. Riders cannot read the code.
- **Money:** on delivery one journal: SELLER_PAYABLE + (fee + tax), DELIVERY_REVENUE - 20%,
  RIDER_EARNINGS - 80%, TAX_PAYABLE - tax. The charge comes off the seller's next payout.
- **No cash on delivery in phase 1:** the buyer pays the shop. COD on these jobs needs its own cash
  rules (rider cash FIFO and payout timing) and a founder decision before it is switched on.

Rules in `packages/domain/src/local-delivery.ts`, SQL in `local_jobs` migration, tests in
`supabase/tests/local_jobs.test.sql`.
