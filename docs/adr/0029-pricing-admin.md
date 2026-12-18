# ADR 0029: Pricing admin — drafts by copy, preview, rollback

Date: 19 Dec 2026 · Status: accepted · Task: T-145

## Context

Rate lists are versioned with maker-checker activation (T-025, T-171), but there was no way to
change a price from the screen, compare it with the live list, or go back to an earlier list.
Activation also accepted a future start date while retiring the live list at once, which would
have left no live prices until that date.

## Decision

- A new list is always a copy of an existing one (`clone_rule_set`); only one draft per country
  at a time. Draft rows are edited one by one (`update_draft_rate`, bounds in
  `packages/domain/src/pricing-change.ts`). Whoever edits a draft becomes its maker, so another
  admin must activate it.
- **Rollback** = copy a retired list into a new draft and have a second admin activate it. History
  is never rewritten; every step is audited.
- `preview_rule_set` shows sample prices (each tier, service and 0.5/1/2/5 kg) against the live
  list; changes of 20% or more are flagged for the approver.
- Activation takes effect now; a future start date is refused (`FUTURE_START_NOT_SUPPORTED`).
- Booked parcels keep their frozen price (unchanged).
