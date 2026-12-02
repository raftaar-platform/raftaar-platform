# ADR 0012: Walk-in bookings and payment at the counter

- Status: Accepted (founder decisions, 2 Dec 2026)
- Context: T-060 / FL-27. Customers without a seller account bring parcels to an outlet and pay
  there. This touches money handling, so CLAUDE.md requires a founder decision.

## Decisions

1. **Prepaid only for walk-ins.** A walk-in customer cannot send a COD parcel. COD stays for
   registered sellers (who have KYC and a payout account).
2. **The fee is income once.** At the counter: Dr `NODE_CASH` (cash) or `COMPANY_BANK` (wallet),
   Cr `DELIVERY_REVENUE` (fee) and `TAX_PAYABLE` (tax). When that parcel is delivered, the
   delivery posting adds nothing for the fee (`parcels.prepaid_at_counter`).
3. **Payment methods now:** cash, and JazzCash / Easypaisa sent to the company wallet, with the
   wallet transaction ID typed by the agent (each ID can be used once). Raast QR comes later,
   once the company has a merchant account.

## How it works

- One "Walk-in customers (counter)" account per country holds walk-in parcels; the sender's name
  and mobile are stored on the parcel.
- Walk-in rates (`pricing tier walk_in`). The counter takes the parcel at once, so it moves
  BOOKED → CONFIRMED → PICKED using existing edges (state machine unchanged).
- Receipt number per payment; receipts can be reprinted only at the same outlet.
- No buyer confirmation link for counter parcels (the sender is present and has paid).

## Consequences

- Daily cash-up: each outlet's cash is `NODE_CASH`; wallet payments must be matched against the
  company wallet statement by transaction ID (manual until Raast/API).
