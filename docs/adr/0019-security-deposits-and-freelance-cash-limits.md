# ADR 0019: Security deposits and freelance rider cash limits

- Status: Accepted (founder approved all four choices, 7 Dec 2026). Builds on ADR 0018.
- Context: market research on 7 Dec 2026.
  - Leopards franchisees pay a processing fee and a refundable security deposit of about
    Rs 100,000 in major cities (Exitbase / Amanah Ventures guide).
  - TCS business partners are estimated to hold Rs 300,000 to 800,000.
  - foodpanda starts new riders on a small cash-in-hand limit that rises with good record. The
    founder gave the Pakistan figures: Rs 3,000 at the start, then Rs 5,000, then higher. No
    official public source lists these steps, so the levels below are the founder's decision.

## Decisions

1. **Partner security deposit: Rs 100,000, refundable**, for outlet and hub partners alike. It is
   held as a liability (Dr COMPANY_BANK / Cr SECURITY_DEPOSIT). No commission statement is made
   until the deposit is held in full (`DEPOSIT_DUE`).
2. **Freelance rider cash limit by level** (gig and community-carrier riders). The limit covers
   cash in hand plus the COD on parcels out with him.

   | Level | Delivered COD parcels | Cash limit | Parcels at a time |
   | ----- | --------------------- | ---------- | ----------------- |
   | 1     | 0                     | Rs 3,000   | 10                |
   | 2     | 50                    | Rs 5,000   | no cap            |
   | 3     | 150                   | Rs 10,000  | no cap            |
   | 4     | 300                   | Rs 15,000  | no cap            |

   A COD shortage incident in the last 90 days holds the rider at level 1.

3. **Rider deposit: the limit becomes the deposit amount, up to Rs 50,000**, when that is higher
   than the level's limit. A deposit also lifts the level-1 parcel cap.
4. At hand-over (`dispatch_for_delivery`), each parcel that would pass the limit or the cap is
   refused on its own (`RIDER_COD_OVER_LIMIT`, `RIDER_PARCEL_CAP`), and the hub gives it to
   another rider. Employee riders keep the BR-02 cash lock (Rs 30,000) instead.

## Where it lives

- Rules: `packages/domain/src/freelance-limits.ts`. The SQL seed in
  `20261207174755_security_deposits_rider_limits.sql` is checked against it by `sql-parity.test.ts`.
- Database: `record_security_deposit` (finance, bank reference, repeat safe), `rider_cash_limits`,
  `private.rider_limits`, `private.deposit_held_minor`.

## Not yet done

- Refunding a deposit when a partner or rider leaves, after deducting anything owed. This needs a
  maker-checker refund step and a founder decision on the notice period.
- Showing the rider his level and limit in the rider app, and a finance screen for recording deposits.
