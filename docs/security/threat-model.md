# Threat model

Method: STRIDE over the assets that matter most. Reviewed 1 Dec 2026 (T-102); review again at
every phase gate and whenever a new money or identity flow is added.

## Assets

| Asset                                | Why it matters                                 |
| ------------------------------------ | ---------------------------------------------- |
| COD cash and seller payouts          | Direct money loss; trust of sellers            |
| Seller identity (CNIC, bank details) | Fraud, legal exposure, privacy                 |
| Buyer details (name, phone, address) | Privacy of people who never signed up with us  |
| Parcel state and proof of delivery   | Basis for paying sellers and settling disputes |
| Staff accounts (admin, finance)      | Can approve sellers, change payouts, see money |
| Prices and the rate card             | Wrong prices lose money or customers           |

## Trust boundaries

1. Browser ↔ web app (Cloudflare Worker): public internet, HTTPS with HSTS.
2. Web app ↔ Supabase API: the user's own session; publishable key only.
3. API roles ↔ database: Row Level Security on every table; privileged writes only through
   SECURITY DEFINER functions that check the role.
4. Database ↔ outside services: outgoing email only (Brevo via `pg_net`), key in Vault.
5. CI ↔ production: GitHub secrets; deploy token scoped to the Worker.

## Threats and controls

| STRIDE                 | Threat                                                  | Control in place                                                                                                       | Gap / plan                        |
| ---------------------- | ------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------- | --------------------------------- |
| Spoofing               | Someone signs in as a seller or staff member            | Email one-time codes (no passwords); auth rate limits; staff need an authenticator app (aal2) enforced in the database | SMS/WhatsApp OTP for riders later |
| Spoofing               | Fake seller with a stolen or fake CNIC                  | CNIC photo check (real image, card shape), peppered-hash duplicate detection, admin review before booking              | Automated card recognition (opt.) |
| Tampering              | Seller changes a price or COD amount after booking      | Price computed and stored by the database (`price_quote`); no direct UPDATE on parcels for clients                     | Edit/cancel with versions (T-057) |
| Tampering              | Staff edits history to hide a mistake                   | `audit_log` and `parcel_events` are append-only (triggers refuse UPDATE/DELETE)                                        |                                   |
| Tampering              | Rate card changed by one person                         | Maker-checker: the creator cannot activate it; second admin with 2FA                                                   |                                   |
| Repudiation            | "I never approved that payout"                          | Every money and staff action audited with actor and time                                                               | Audit log viewer (T-146)          |
| Information disclosure | Seller sees another seller's parcels or buyers          | RLS on parcels by seller membership; tested in `booking.test.sql`                                                      |                                   |
| Information disclosure | Public tracking leaks buyer details                     | `track_parcel` returns status and city only; rate limited per AWB and per caller                                       |                                   |
| Information disclosure | Bank numbers or CNIC read from the database             | Full account numbers in Vault; CNIC as last 4 + hash; private bucket for photos                                        |                                   |
| Information disclosure | Secret committed to git                                 | gitleaks on full history in CI; rotation runbook                                                                       |                                   |
| Denial of service      | Booking or tracking flooded                             | Cloudflare edge; tracking rate limits; idempotent booking key                                                          | WAF rules and monitoring (T-150)  |
| Elevation of privilege | Seller calls an admin function directly through the API | Every privileged function checks the role inside the database; staff roles need 2FA                                    | ASVS L2 review (T-152)            |
| Elevation of privilege | Staff approves their own seller application             | Founder's admin account is separate from his seller account                                                            | Rule in code with T-053           |
| Elevation of privilege | Malicious dependency                                    | Pinned versions, 3-day minimum release age, install scripts blocked, `pnpm audit` gate                                 |                                   |

## Residual risks the founder accepts for now

- Branch protection is not enforced on the free GitHub plan (see `SECURITY.md`).
- No staging database: migrations are tested on a fresh database and with rollback-only SQL
  tests against production (T-103).
- No error monitoring or alerting yet (T-150).
