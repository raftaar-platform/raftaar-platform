# ADR 0023: Returns to seller (RTO) within the existing state machine

Date: 15 Dec 2026 · Status: accepted · Task: T-136 (FL-17)

## Context

Parcels that cannot be delivered (3 failed attempts, refused, bad address, seller request,
damaged packing) must go back to the seller. The parcel state machine already allows
`IN_HUB | DEST_HUB | ATTEMPT_FAILED | ON_HOLD → RTO_INITIATED → RTO_DELIVERED`. CLAUDE.md does
not allow the state machine, money or POD rules to change without a spec update and a founder
decision.

## Decision

- Hub staff start a return with a reason from a fixed list (`start_return`). The reason is kept
  on the `rto_started` parcel event, and the seller is notified by the existing
  `parcel_returning` notice.
- A seller's returns at a hub are put in one **return batch** (`RT-<HUB>-000001`) and handed
  over together. The receiver's name is recorded and every parcel moves to `RTO_DELIVERED`.
- **SLA:** 48 hours from the start of the return to the handover (`packages/domain/src/rto.ts`).
  The hub screen shows hours left, amber in the last 12 hours and red when late.
- **No money change:** return charges and any COD effect follow the existing rules. Nothing new
  is posted.

## Not covered (needs a founder decision)

An intercity return (the parcel is at the destination city's hub) cannot travel back in a crate,
because crates take `IN_HUB` parcels only and `RTO_INITIATED` cannot go back to `IN_HUB`. Until
the state machine gets a return-transit step, the destination hub hands the batch over to the
seller's person, or the bus partner, by name. This is listed as a follow-up.
