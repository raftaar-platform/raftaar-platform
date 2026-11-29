# ADR 0002 — Email-first notifications and proof of delivery

- Status: Accepted
- Date: 2026-11-29
- Deciders: Founders, lead developer

## Decision

Release 1 sends **no SMS and no WhatsApp**. Those start after the pilot produces income.

- Login OTPs, seller verification and parcel updates go by **email** from
  `noreply@raftaarexpress.pk` through a transactional email provider (free tier).
- Sellers must supply the buyer's email at booking. Invalid buyer emails count against
  the seller's score; this is written into the seller agreement.
- **Proof of delivery** is always photo + GPS (≤100 m accuracy) plus one of:
  1. the OTP emailed to the buyer, entered by the rider; or
  2. when the buyer has no email or the OTP does not arrive: a call placed from the rider
     app and confirmed by the hub, with the receiver's name recorded.

## Consequences

- Business rule BR-01 is revised accordingly; implemented in
  `packages/domain/src/parcel-state.ts`.
- Free email tiers cap daily volume; the provider is swapped for a paid plan before
  daily parcel volume exceeds the cap.
