# ADR 0031: Carrier contracts (phase 1: record the cost)

Status: Accepted (founder decision, 21 Dec 2026)

## Context

Intercity legs ride with local transport (bus companies such as terminal-to-terminal coach
services, and owner-driven trucks and vans), not courier companies. Every partner unloads at
our own hub, which sits near the bus terminal; riders collect from there. The founder named
three deal types: a hold rented by the month, space paid per carton, and a price agreed per
trip (typical for empty trucks).

## Decision

- `carrier_contracts` holds one deal per carrier: MONTHLY_HOLD (rent, needs a route),
  PER_BOX (rate per crate), PER_TRIP (amount set on each manifest).
- Maker-checker: a second admin or finance person approves a draft before it can be used.
- Origin hub staff attach an ACTIVE contract to a draft manifest; the choice locks with the
  manifest.
- `carrier_cost_report(month)` totals what we owe each carrier: rent pro-rated by active
  days, crates × rate for locked manifests in the PKT month, and per-trip amounts.
- The parcel state machine is unchanged: carriers never deliver to customers.

## Not yet (needs a founder decision on money)

- Posting carrier payables to the ledger and paying carriers.
- An online load board where truck owners bid for loads.
- Bilty (waybill) numbers on manifests and tracking.
