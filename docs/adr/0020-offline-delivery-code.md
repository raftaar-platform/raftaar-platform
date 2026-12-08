# ADR 0020: Delivery without signal: code at dispatch, checked on the server

- Status: Accepted (founder decision, 8 Dec 2026). Revises BR-01 (proof of delivery) for the case
  of no mobile signal at the door. **The Product Specification Pack needs the matching BR-01
  update (code timing and offline check); this ADR is the source until then.**
- Context: T-064. Riders lose signal in basements, markets and outer areas. Until now the buyer's
  code was requested at the door, which needs internet, so a rider without signal could not
  deliver with proof.

## Options considered

1. **Check on the server after sync (chosen).** The rider types the code the buyer says; the phone
   keeps it with the photo and GPS and sends them when signal returns. The server checks the code.
   Nothing that could reveal the code is ever on the phone.
2. Check on the phone with a stored hash. Instant feedback, but a 6-digit code can be recovered
   from its hash by trying all one million codes, so a technical rider could learn it. Rejected.
3. Internet required (as before). Safe but stops deliveries in weak-signal areas. Rejected.

## Decision

1. When the hub hands a parcel to a rider (`dispatch_for_delivery`), the buyer is emailed the
   delivery code (`delivery_code` template). It is valid until 12 noon the next day, Pakistan time,
   and stored only as a keyed hash, as before. One code per run; asking again at the door
   (`request_delivery_otp`) still works online and replaces it.
2. Offline delivery: the rider app saves the code, the photo and GPS. When signal returns, the photo
   is uploaded and a `deliver` event goes through the outbox (`apply_my_sync_events`).
3. The server (`private.deliver_offline`) applies the same proof rules as `rider_deliver` (photo in
   the parcel's folder, GPS within 100 m, code, 5-try lock), checking the code against the time of
   delivery (not more than 48 hours ago, not in the future).
4. Right code: DELIVERED with proof EMAIL_OTP, exactly as online.
   Wrong code: the parcel stays out for delivery, the try counts toward the lock, and the hub
   board lists it under **needs a call**. The hub calls the buyer (`record_hub_call`); the rider
   finishes with the existing HUB_CALL proof.

The online `rider_deliver` is unchanged. Parcel states and transitions are unchanged.

## Consequences

- A rider without signal can still deliver; nothing is marked delivered until the server has checked the code.
- A buyer whose email is missing still needs the hub call (no change).
- Risk accepted: between the delivery and the sync the parcel shows as out for delivery.
