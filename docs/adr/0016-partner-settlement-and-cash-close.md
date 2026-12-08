# ADR 0016: Partner settlement, daily cash close and onboarding fee

- Status: Accepted (founder approved all four decisions, 7 Dec 2026). Implements T-143 on top of
  the terms in ADR 0015.
- Context: outlets and hubs now hold cash (walk-in fees, home-pickup fees, riders' COD) and earn
  commission. Public sources do not describe how TCS, Leopards or M&P settle with franchises day
  to day, so the design follows standard controls: daily cash close, maker-checker payouts,
  double-entry ledger (no money changes without a journal).

## Decisions

1. **Commission payout cycle: monthly.** Statement at month end; finance approves (maker-checker,
   like seller payouts) and pays by bank transfer by the 5th of the next month; the transfer
   reference is recorded.
2. **Cash: the full amount goes to the company bank every day** (by the next working day), with
   the slip number and a photo. Partners never net their commission out of cash; commission is
   paid separately (decision 1).
3. **Cash short at day close is recovered from the partner's commission.** A reason is required
   and finance approves the deduction. Cash over is recorded and investigated, not paid out.
4. **Onboarding fee is recognised over 12 months (IFRS 15).** On receipt it is a contract
   liability (deferred income); one twelfth becomes income each month.

## Ledger design (to build)

| Event                                                                      | Debit                          | Credit               |
| -------------------------------------------------------------------------- | ------------------------------ | -------------------- |
| Day close, cash short (at close)                                           | SUSPENSE                       | NODE_CASH            |
| Finance approves recovery of the shortage                                  | PARTNER_PAYABLE (that partner) | SUSPENSE             |
| Day close, cash over                                                       | NODE_CASH                      | SUSPENSE (cash over) |
| Daily bank deposit                                                         | COMPANY_BANK                   | NODE_CASH            |
| Outlet commission (12% of fee before tax, per parcel booked at the outlet) | COMMISSION_EXPENSE             | PARTNER_PAYABLE      |
| COD handover at outlet (Rs 20) / hub handling (Rs 15 per parcel)           | COMMISSION_EXPENSE             | PARTNER_PAYABLE      |
| Monthly partner payout                                                     | PARTNER_PAYABLE                | COMPANY_BANK         |
| Onboarding fee received                                                    | COMPANY_BANK                   | DEFERRED_INCOME      |
| Monthly release (1/12)                                                     | DEFERRED_INCOME                | PARTNER_FEE_INCOME   |

New ledger account types: PARTNER_PAYABLE (per partner node), COMMISSION_EXPENSE, SUSPENSE,
DEFERRED_INCOME, PARTNER_FEE_INCOME. Every journal balances (existing trigger).

## Build order (each a small PR with tests)

1. Ledger accounts + daily cash close (expected vs counted, reason, lock) + bank deposit with slip.
2. Commission accrual on events (booking at an outlet, COD handover, hub receive and dispatch).
3. Monthly partner statement + maker-checker payout.
4. Onboarding fee receipt + monthly deferred-income release job.
5. Screens (counter / hub "Close day", finance "Partner settlement") + system map page 16.

## Consequences

- Cash never sits with a partner for more than one working day; shortages are visible daily.
- Commission is earned per event, so a partner's statement can be traced parcel by parcel.
- Changing any rate or rule here needs a founder decision and an update to this ADR.

## Implementation notes

- Step 1 (#113): cash close + bank deposit.
- Step 2: commission accrues automatically for nodes created by an approved partner application.
  Outlet commission is taken on walk-in parcels when the counter payment is recorded at a partner
  `franchise_outlet` (base = fee minus tax, rounded down). Hub handling is Rs 15 at the first
  scan-in of a parcel at a partner `city_hub` (one amount per parcel covers receive and dispatch).
  The Rs 20 COD handover rate is stored but accrues only when outlets hand COD parcels to buyers
  (feature not built yet). Rates live in `partner_rates` and must equal ADR 0015 and
  `packages/domain/src/partner-terms.ts`; a test checks the database values.
- Step 3: finance recovers a pending shortage from the partner (Dr PARTNER_PAYABLE / Cr SUSPENSE).
  A monthly statement is allowed only after the month ends and pays exactly what was earned up to
  that month's end minus earlier statements, so this month's earnings are never paid early or
  twice. Three different finance people: the maker cannot approve and the approver cannot mark it
  paid. Shortages at company-run nodes are not recovered from anyone; they stay in suspense for an
  admin decision (no write-off rule yet).
- Amended by ADR 0017 (7 Dec 2026): company-run nodes can no longer close a day short; only
  partner nodes use the shortage-from-commission path.
- Amended again by ADR 0018 (7 Dec 2026): partner nodes also cannot close a day short; a partner's
  payment is held while it has an unsettled cash day.
- Step 4 (onboarding fee): finance records the fee with `record_onboarding_fee` (Rs 50,000 or
  25,000, outlet partners only). A job on the 1st of each month moves one twelfth of each fee
  from DEFERRED_INCOME to PARTNER_FEE_INCOME for every month that has ended. Month 1 is the
  month of receipt; eleven equal parts, and the last part takes the rounding remainder. The same
  rule is in `packages/domain` (`onboardingFeeSchedule`).
