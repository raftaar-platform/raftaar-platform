# ADR 0034: Carrier payables and payments

Status: Accepted (founder decision 22 Dec 2026)

## Context

Bus companies and truck/van owners carry our sealed crates hub to hub (ADR 0031). The founder
decided: carriers are paid from the company bank account; bus companies by the terms they were
onboarded on (monthly hold rent, per crate, per trip); truck owners once they have delivered the
load to our hub.

## Decision

- **When we owe**: per-crate and per-trip charges are booked when the manifest is ARRIVED at our
  hub (unloaded and counted), never at departure. Monthly hold rent is booked on the 1st for the
  month before, pro-rated by active days (cron `carrier-rent`).
- **Ledger**: accrual Dr LINEHAUL_EXPENSE / Cr CARRIER_PAYABLE; payment Dr CARRIER_PAYABLE /
  Cr COMPANY_BANK. One line per manifest (or contract-month), idempotent.
- **Holds**: a load whose crates had an open shortage or seal exception on arrival is booked but
  held; an admin or finance person releases it once resolved (audited). Deducting a shortage
  from the carrier is a later decision.
- **Payments**: finance records amount, method and transaction reference; a second admin/finance
  person approves before it posts. A payment can never exceed what is owed less held loads and
  payments already waiting.
- Screen: `/admin/carriers` "Payables and payments".

## Recommendations recorded for the founder

- Truck owners: pay within 24-48 hours of arrival so the load board (T-306) stays attractive.
- Bus companies: one statement and payment a week (per crate / per trip) and on the 1st (rent).
- Withholding tax on payments to transporters (Income Tax Ordinance s.153 / s.234 for goods
  vehicles) needs the tax adviser's view before we pay large amounts; not deducted yet.
