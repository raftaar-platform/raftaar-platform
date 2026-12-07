# ADR 0014: Home pickup for ordinary customers (no seller account)

- Status: Accepted (founder decision, 7 Dec 2026; payment rule confirmed by the founder the same day:
  ordinary customers pay at pickup, "receiver pays" only for verified seller accounts)
- Context: "Book a pickup" sent everyone to seller sign-up. Ordinary people who just want to
  send a parcel from home should not need a seller account.

## Decision

1. **Who:** anyone. They give name, phone and email and confirm with the 6-digit email code
   (the same passwordless sign-in we already use). No password, no seller account, no KYC.
2. **Price:** walk-in tier (same as the counter, ADR 0012), quoted before booking.
3. **Payment:** the sender pays the delivery fee to the rider **at pickup** — cash, or
   JazzCash/Easypaisa with a transaction ID. "Receiver pays" is only for verified seller accounts.
4. **No COD** for ordinary customers. COD needs a seller account with KYC.
5. Bookings sit under the walk-in account, like counter parcels, with the sender's name and phone
   on the parcel and the pickup address on a pickup request (`seller_pickups`).
6. A parcel booked this way cannot be received at a hub until its fee is recorded as paid.
7. Anti-abuse: at most 3 open home-pickup bookings per person at a time. Booking keys make a
   double tap or a retry safe.

## Consequences

- No new money rules: the fee is a prepaid walk-in fee, posted like a counter payment (cash to
  the node's cash, wallet to the company bank) when the rider or hub records it.
- Delivery-time fee posting is skipped for prepaid parcels, as for the counter.
