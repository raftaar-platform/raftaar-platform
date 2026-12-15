# ADR 0024: Counter collection with a collection code

Date: 16 Dec 2026 · Status: accepted (founder decision, 16 Dec 2026) · Task: T-138 (FL-28)

## Context

Some buyers collect their parcel at an outlet or hub instead of a door delivery. The state
machine had no edge from `DEST_HUB` to `DELIVERED`, and proof of delivery assumed a rider with
GPS at the door. CLAUDE.md requires a spec update and a founder decision before the state
machine, money handling or POD rules change.

## Decision

The founder approved (16 Dec 2026) and chose "Email + buyer link" for sending the code.

- New edge `DEST_HUB → DELIVERED`, allowed only with the new POD method `COUNTER_OTP`.
  `COUNTER_OTP` is allowed only from `DEST_HUB`, and `DEST_HUB → DELIVERED` needs it.
- `ready_for_collection` issues a 6-digit code valid for 7 days, kept in
  `private.collection_codes` (staff cannot read it). The code goes to the buyer's email
  (template `collection_code`) and shows on the buyer link.
- `collect_at_counter` needs the code, the receiver's name and a handover photo in
  `pod-photos`. GPS is not required at the counter. Five wrong codes lock the code until a new
  one is sent.
- COD collected at the counter is posted to the hub's `NODE_CASH`, not `RIDER_CASH`.
- Door delivery is unchanged: it still needs a photo, GPS and an email OTP or hub call.

## Consequences

The parity test now also reads edges added by later migrations
(`insert into public.parcel_transitions ...`). Hub cash close (T-139) must include counter COD.
