# ADR 0018: Courier cash discipline for riders, outlets, hubs and partners

- Status: Accepted (founder decision, 7 Dec 2026: "follow what TCS, Leopards, DHL and the
  international standards do, and apply the same to us"). Extends ADR 0017 and amends ADR 0016,
  decision 3.
- Context: market research on 7 Dec 2026.
  - India Post's 2025 franchise scheme requires COD collected from customers to be deposited the
    same day (or the next morning if delivered after hours). It gives the franchisee no credit and
    reconciles commission monthly.
  - Leopards franchisees pay a processing fee and a refundable security deposit.
  - Courier reconciliation guides (Shipsy, iCargos, Hyperroute, Voxarel) all prescribe the same
    controls: rider-to-hub reconciliation at the end of every shift, with no exceptions; no
    driver carrying more than one day's collections overnight; any shortfall settled the same
    day; and pay held while a shortage is open.
  - DHL and TCS cap COD per parcel. Our per-parcel caps by seller tier (Rs 30,000 / 20,000 /
    10,000, ADR 0009) are already in line, and are unchanged.

## Decision

1. **No node closes a day short** (company-run or partner). `close_cash_day` refuses a short
   count with `CASH_SHORT_DAY_STAYS_OPEN` and writes nothing; the full cash must be in first.
   This replaces the partner short-close path from ADR 0016. `recover_cash_short` stays only for
   shortages recorded before this rule.
2. **A rider gets no new delivery run while holding COD from an earlier business day**
   (`RIDER_COD_NOT_SETTLED`). The same applies when the rider holds more than the cash limit
   (`RIDER_CASH_LIMIT`, BR-02: Rs 30,000). The hub takes the cash with `record_cash_deposit`
   first.
3. **A partner's monthly payment is held while it has an unsettled cash day** (`OPEN_CASH_DAYS`):
   cash moved on a past day with no close on or after that day. A balanced close settles all
   earlier days, because it counts the node's whole cash balance.

## Consequences

- Cash can no longer sit unaccounted with a rider or a counter for more than a day without
  blocking that person's next run or the partner's next payment.
- The hub screen explains a refused hand-over in English and Urdu.
- Not yet decided (needs a founder number): a **refundable partner security deposit**, as Leopards
  takes, to cover a partner who leaves with cash. Today only the onboarding fee (ADR 0015) exists.
- Not yet built: holding rider pay while the rider has unsettled COD (rider payouts are not built yet).
