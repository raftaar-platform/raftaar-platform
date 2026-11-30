# ADR 0009: Seller KYC and risk tiers

Status: Accepted for the flow (FL-02). **Tier COD limits are proposed and need the founder's
approval** before booking (T-054) starts enforcing them.

## Decision

- A seller account is created by its owner and starts as `pending` / KYC `draft`. Nothing can
  be booked until an admin approves (`private.seller_can_book`).
- The owner gives the shop profile (name, city, pickup address, +92 phone), the CNIC number,
  photos of both sides of the CNIC, and one payout account (Raast or bank IBAN, JazzCash or
  Easypaisa), then submits. Details are locked while in review.
- CNIC numbers are never stored in full: last 4 plus an HMAC-SHA256 with a random pepper kept in
  Supabase Vault. Payout account numbers are kept in Vault; only the last 4 are in tables.
- Files go to the private `seller-kyc` bucket under `<seller id>/<kind>/`. Only that seller's
  owner and admins can read them; admins open them with short-lived signed links.
- An admin approves (choosing tier A, B or C), asks for changes, or rejects. Changes and
  rejection need a reason. Every decision is in the audit log with the admin's id and the
  seller receives an email in their language.
- Risks from FL-02: a CNIC already on another account is not saved and is flagged; a phone or
  CNIC that matches a rejected seller is flagged; a payout account change after approval pauses
  payouts until an admin re-approves; reviews waiting more than 24 hours email the admins.

## Proposed COD limits per parcel (need founder approval)

| Tier | COD limit per parcel | Meant for                              |
| ---- | -------------------- | -------------------------------------- |
| A    | Rs 50,000            | Established seller with a clean record |
| B    | Rs 25,000            | Standard seller                        |
| C    | Rs 10,000            | New seller or higher risk              |

Admins can change these values in `seller_risk_tiers`; the booking RPC (T-054) will apply them.
