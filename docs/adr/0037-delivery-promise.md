# ADR 0037: Delivery promise — late delivery refunds the fee automatically

Status: Accepted (founder decision, 24 Dec 2026)

## Context

The founder started Raftaar after couriers delivered late and never refunded. Pakistani
couriers publish delivery times (for example next working day for overnight services) but a
refund, where offered, is limited to premium time-slot services. International carriers offer
money-back guarantees mostly on request. Making the refund **automatic** for every seller parcel
is a clear difference.

## Decision

- **Promise**: working days (Monday to Saturday) from the local pickup day — same city 1,
  between cities 3, partner network 4, on-demand same day (`delivery_promise_days`, editable).
- **Refund**: delivered more than one working day after the promise → the full delivery fee
  (not COD fee or tax) is credited to the seller at delivery: Dr COMPENSATION_EXPENSE /
  Cr SELLER_PAYABLE, idempotent per parcel, so it is paid in the next COD payout.
- **Not refunded** when a failed attempt had a buyer or address reason (unreachable, refused,
  rescheduled, cash not ready, address not found) or the parcel was put on hold.
- **Shown**: tracking shows the promised date and when the fee was refunded; the rates page
  states the promise and the rule. Rules mirror `packages/domain/src/delivery-promise.ts`.
- Customer (non-seller) parcels are not covered yet: they pay at pickup and have no payout.
- No change to the parcel state machine or proof-of-delivery rules.
