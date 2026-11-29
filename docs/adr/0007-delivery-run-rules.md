# ADR 0007: Delivery run rules, alerts and city warehouses

- Status: Proposed (founder ideas, 30 Nov 2026). Becomes Accepted when the founder answers the open questions below.
- Decided by: Muhammad Yousuf (founder)
- Affects: dispatch, rider cash limits, notifications, R2 warehouses. Per CLAUDE.md these are rule changes, so this record and a spec update come before any code.

## Already built (kept as is)

| Founder idea                                                                                                                                   | Where it lives today                                                                                                                |
| ---------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------- |
| Full parcel journey: booked, picked, in hub, sealed carton/crate on a bus or vehicle, destination hub, out for delivery, delivered or returned | Parcel state machine (`packages/domain/src/parcel-state.ts`, `parcels_core`) and linehaul with sealed crates (`linehaul` migration) |
| Rider cannot carry unlimited cash                                                                                                              | Cash-in-hand limit by amount, warn then lock (`rider-wallet.ts`, `canTakeCodJob`)                                                   |
| Nearest rider gets the pickup                                                                                                                  | Dispatch ranking by distance, vehicle and documents (`dispatch.ts`, `pickup_dispatch_engine`)                                       |
| Customer email updates                                                                                                                         | Email outbox with Urdu and English templates (T-069, T-080)                                                                         |
| City warehouses / fulfilment                                                                                                                   | Reserved tables `warehouses`, `products`, `inventory`, `suppliers` (`reserved_r2_tables`); not switched on                          |

Nothing above is removed or rewritten. The new rules are added on top.

## New rules (proposed)

1. **COD parcel cap per rider run.** A rider may hold at most **30 COD parcels** in one delivery run. This is in addition to the existing cash amount limit; whichever is stricter applies.
2. **Hub manager override.** A hub manager may raise one rider's cap by **+5 or +10** (maximum 40) for that run, only if the rider's score is in the top band. Every override is logged with who, when and why.
3. **Rider score.** A score from 0 to 100 built from facts the system already records: on-time deliveries, failed attempts with valid reasons, cash deposited on time, proof-of-delivery quality and complaints. The score decides who may receive an override.
4. **Delivery order is set by the system.** The run is sorted nearest-first from the hub. The rider sees only the next stop unlocked; the following parcel unlocks after the current one is delivered or marked as a failed attempt with a reason. The rider cannot pick and choose.
5. **Customer heads-up.** About **15 minutes** before the rider is expected, the customer gets an email ("your parcel is about to arrive, keep your delivery code ready"). SMS and WhatsApp come after the pilot.
6. **Seller heads-up.** At the same moment the seller gets an email: "the rider is on the way to your customer", so the seller can call the customer to confirm or arrange the payment.
7. **City warehouses (fulfilment).** Later, sellers can keep stock in a Raftaar warehouse in each city; orders are picked and packed there and enter the same delivery flow at "in hub". This uses the reserved R2 tables, so existing booking, dispatch and COD work is reused, not replaced.

## Open questions for the founder

1. Is the 30-parcel cap per run (one trip from the hub) or per day?
2. Should the strict delivery order allow a hub override (for example, the customer asks for a later time), with a reason logged?
3. Which score counts as the "top band" for overrides: 80 and above?
4. Should non-COD (prepaid) parcels count towards the cap, or only COD parcels?

## Plan

Recorded as tasks in the task sheet (T-082 to T-087) under Phase 2, after the delivery basics. Each gets a spec update, domain rules with tests, then screens.
