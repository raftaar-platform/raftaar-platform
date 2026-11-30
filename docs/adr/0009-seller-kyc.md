# ADR 0009: Seller KYC and risk tiers

Status: Accepted (FL-02). Tier COD limits decided 30 Nov 2026: the founder asked to follow the
competitors and the market standard.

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

## COD limit per parcel

| Tier | COD limit per parcel | Meant for                              |
| ---- | -------------------- | -------------------------------------- |
| A    | Rs 30,000            | Established seller with a clean record |
| B    | Rs 20,000            | Standard seller                        |
| C    | Rs 10,000            | New seller or higher risk              |

Why these numbers:

- A rider may carry at most Rs 30,000 in cash until it is deposited (ADR 0007), so no single
  parcel can be worth more. The database enforces this ceiling with a check constraint.
- Leopards does not accept a COD order above Rs 30,000; Pakistan Post collects at most
  Rs 50,000 at the door; TCS starts new COD sellers at Rs 25,000 to 50,000 and raises the limit
  against a deposit. Our tier A matches the Leopards ceiling, and new sellers start lower.
- Orders above a seller's limit are split or prepaid. Admins move sellers between tiers.

The booking RPC (T-054) applies these limits.
