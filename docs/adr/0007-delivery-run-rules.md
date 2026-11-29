# ADR 0007: Delivery run rules, alerts and city warehouses

- Status: Accepted in part (founder answers, 30 Nov 2026). Items marked _to design_ need a short design note before code.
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

1. **COD cash cap (decided).** A rider gets no more COD parcels once the COD cash in hand reaches **Rs 30,000**, until it is deposited and cleared. This is the existing cash limit (warning at Rs 25,000, lock at Rs 30,000), so no rule change is needed. Prepaid parcels carry no cash and do not count.
2. **Hub manager override (decided in principle).** A hub manager may raise one rider's limit for that day, only if the rider's score is **80 or above**. Every override is logged with who, when and why. _To confirm:_ the size of the raise (proposal: +Rs 5,000 or +Rs 10,000, so at most Rs 40,000).
3. **Rider score (decided: 80+ is a good record).** A score from 0 to 100 built from facts the system already records: on-time deliveries, failed attempts with valid reasons, cash deposited on time, proof-of-delivery quality and complaints. The score decides who may receive an override.
4. **Delivery order is set by the system (decided).** The run is sorted nearest-first from the hub. The rider sees only the next stop unlocked; the following parcel unlocks after the current one is delivered or marked as a failed attempt with a reason. The rider cannot pick and choose. **Exception:** if the customer asks for a later visit, the rider taps "Customer asked to come later", picks a reason and calls from the app; the parcel moves to the end of the run and the call is logged as proof.
5. **Customer heads-up.** About **15 minutes** before the rider is expected, the customer gets an email ("your parcel is about to arrive, keep your delivery code ready"). SMS and WhatsApp come after the pilot.
6. **Seller heads-up.** At the same moment the seller gets an email: "the rider is on the way to your customer", so the seller can call the customer to confirm or arrange the payment.
7. **In-app calling and chat (to design).** The founder wants calls and chat inside the Raftaar app, like WhatsApp, so the company keeps proof. Free option: a call button that opens the phone dialler and logs who called whom and when (proof that a call was tried, not of the conversation). In-app internet calls (WebRTC) are free but work only when both people have the app open, which customers usually will not. Calls with recorded proof to any phone need a paid telephony provider; to be costed before deciding. In-app chat between rider, hub and seller can be built on the existing database at no extra cost.
8. **Rider pay (to design).** Basic salary plus commission per delivery. The existing `riderEarning()` commission rule stays; the basic-salary part, targets and deductions need a short design and founder approval (money rule).
9. **City warehouses (fulfilment).** Later, sellers can keep stock in a Raftaar warehouse in each city; orders are picked and packed there and enter the same delivery flow at "in hub". This uses the reserved R2 tables, so existing booking, dispatch and COD work is reused, not replaced.

## Founder answers (30 Nov 2026)

1. Limit: Rs 30,000 COD cash until cleared (not a parcel count). Already built.
2. Customer asks for later: yes, with a reason, a call button and call proof.
3. Good record = score 80 or above.
4. Prepaid parcels: not counted (no cash).

## Still open

- Size of the hub-manager raise (proposal: +Rs 5,000 or +Rs 10,000).
- Rider pay structure (basic + commission) and the calling option, after costing.

## Plan

Recorded as tasks in the task sheet (T-082 to T-090) under Phase 2, after the delivery basics. Each gets a spec update, domain rules with tests, then screens.
