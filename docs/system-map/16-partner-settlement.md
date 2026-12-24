# 16 Partner settlement: daily cash close, bank deposit, commission

- **Tasks / PRs:** T-143 (#113 cash close and deposit, #114 commission, #115 payouts), T-144 (company node cash rule)
- **Decisions:** ADR 0016 (monthly payout, full cash to bank daily, shortage from commission,
  onboarding fee over 12 months), ADR 0017, ADR 0018 and ADR 0019 (Rs 100,000 partner deposit; freelance rider limit by level; no node closes short; old rider COD blocks a new run; open cash days hold partner pay), ADR 0015 (rates)
- **Who:** counter agent / hub staff (close and deposit), finance (shortage, payouts)
- **Status:** steps 1 to 4 live in the database; step 5 screens: `/cash` (close day, bank deposit) live; finance settlement page next

## What it does

Every outlet and hub sends all the cash it collects to the company bank every day and closes the
day by counting the cash. No outlet or hub, company-run or partner, can close the day short: the
full cash must be in first (ADR 0017, 0018). A rider holding COD from an earlier day gets no new
run, and a partner's monthly payment waits while any of its cash days is unsettled. Commission is earned per parcel and paid monthly.

## Screens

| Route                                                                   | File                                                                                 | Who                                  |
| ----------------------------------------------------------------------- | ------------------------------------------------------------------------------------ | ------------------------------------ |
| `/cash`: close day and bank deposit (linked from `/counter` and `/hub`) | `apps/web/app/cash/page.tsx`, `components/cash/CashDesk.tsx`, `lib/hub/cash-desk.ts` | Counter and hub staff, own node only |
| Finance "Partner settlement"                                            | planned (step 5b)                                                                    | Finance                              |

## Database

| Function / table                                                                                                                                         | Migration                                       | Notes                                             |
| -------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------- | ------------------------------------------------- |
| Ledger types PARTNER_PAYABLE, COMMISSION_EXPENSE, SUSPENSE, DEFERRED_INCOME, PARTNER_FEE_INCOME                                                          | `20261207135009_settlement_accounts.sql`        | PARTNER_PAYABLE is per node                       |
| `cash_closes`, `bank_deposits` (append-only)                                                                                                             | `20261207135013_cash_close_and_deposit.sql`     | RLS: node staff or finance                        |
| `node_cash_position`                                                                                                                                     | same                                            | Expected cash, today's close and deposits         |
| `close_cash_day`                                                                                                                                         | same                                            | Once per node per day                             |
| `record_bank_deposit`                                                                                                                                    | same                                            | Unique slip number                                |
| `partner_rates`, `partner_commissions`, `partner_earnings`, accrual triggers                                                                             | `20261207152329_partner_commission_accrual.sql` | Partner nodes only; once per node + parcel + kind |
| `partner_payouts`, `recover_cash_short`, `create_partner_statement`, `approve_partner_payout`, `mark_partner_payout_paid`, `partner_settlement_overview` | `20261207163759_partner_payouts.sql`            | Maker-checker with three people                   |

## Flow (one day at an outlet)

```mermaid
flowchart TD
  A[Cash comes in: walk-in fees, home-pickup fees, rider COD deposits] --> B[(NODE_CASH for this node)]
  B --> C[Next working day: staff deposits all cash at the bank]
  C --> D[record_bank_deposit with slip number<br/>Dr COMPANY_BANK / Cr NODE_CASH]
  B --> E[End of day: staff counts cash<br/>node_cash_position shows what to expect]
  E --> F{Counted vs expected}
  F -- equal --> G[close_cash_day: BALANCED]
  F -- short --> X[Refused: CASH_SHORT_DAY_STAYS_OPEN<br/>full cash in first, count again]
  X --> E
  H[Old SHORT_PENDING from before ADR 0018]
  F -- over --> I[Dr NODE_CASH / Cr SUSPENSE<br/>OVER, investigated]
  H --> J[Finance: recover_cash_short<br/>Dr PARTNER_PAYABLE / Cr SUSPENSE]
  B -. day not closed .-> U[unclosed_cash_days: finance follows up next morning]
  OF[Outlet pays onboarding fee Rs 50k / 25k] --> OD[record_onboarding_fee<br/>Dr COMPANY_BANK / Cr DEFERRED_INCOME]
  OD --> OR[1st of each month: 1/12 to PARTNER_FEE_INCOME<br/>release_onboarding_fees]
  W[Partner pays Rs 100,000 security deposit] --> Y[record_security_deposit<br/>Dr COMPANY_BANK / Cr SECURITY_DEPOSIT]
  Y --> L
  R[Rider returns with COD] --> S{Old COD or over Rs 30,000?}
  S -- yes --> T[dispatch_for_delivery refused<br/>record_cash_deposit first]
  S -- no --> V[New run allowed]
  T --> A
  K[Each parcel / COD handover / hub scan] --> L[Commission accrues automatically<br/>Dr COMMISSION_EXPENSE / Cr PARTNER_PAYABLE]
  L --> M[Month over: create_partner_statement (maker) -> approve (2nd person) -> mark paid with bank ref (3rd person) by the 5th]
```

## When things go wrong

| Situation                                            | What happens                                                                               |
| ---------------------------------------------------- | ------------------------------------------------------------------------------------------ |
| Double tap on Close day                              | Same close returned; one close per node per day                                            |
| Double tap on deposit                                | Same slip + node + amount returns the first deposit                                        |
| Same slip used at another node or for another amount | `SLIP_ALREADY_USED`                                                                        |
| Deposit more than the cash held                      | `MORE_THAN_CASH_HELD`                                                                      |
| Back-dated deposit older than 7 days                 | `BAD_DATE`                                                                                 |
| Someone from another node                            | `NOT_STAFF_AT_THIS_NODE`                                                                   |
| No internet at the counter                           | Close and deposit wait until online; the cash stays in the drawer and is counted next time |

## KPIs

Days closed per node vs days open; nodes with cash not deposited for more than one working day;
total in suspense; shortage per node per month; commission per node (step 2).

## Tests

`supabase/tests/cash_close.test.sql`, `partner_commission.test.sql`, `partner_payouts.test.sql`, `courier_cash_standards.test.sql`, `security_deposits.test.sql`, `onboarding_fee.test.sql`; domain `freelance-limits.test.ts`.

## Where to change what

Rules → ADR 0016 first (founder decision), then `close_cash_day` / `record_bank_deposit`.
