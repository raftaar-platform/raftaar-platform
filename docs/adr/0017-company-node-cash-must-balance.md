# ADR 0017: Company-run outlets and hubs cannot close the day short

- Status: Accepted (founder decision, 7 Dec 2026). Amends ADR 0016, decision 3, for company-run
  nodes only.
- Context: ADR 0016 let any node close a short day with a reason, parking the shortage in
  suspense. For partner nodes the shortage is recovered from commission. Company-run nodes have
  no commission, so the shortage had no owner. The founder decided that all cash taken in a day
  (counter fees and COD handed in by riders, which goes back to sellers in full) must be
  submitted in full, and the day does not close without it. This matches the cash-in-hand
  discipline courier networks apply to counters and riders.

## Decision

1. At a company-run outlet or hub, `close_cash_day` refuses a count lower than the book amount
   with `CASH_SHORT_DAY_STAYS_OPEN` (the hint gives the amount short). Nothing is written. The
   responsible staff make up the difference and count again; the day then closes balanced.
2. Partner nodes are unchanged: a short close is allowed with a reason and recovered from the
   partner's commission (ADR 0016).
3. Cash over the book amount still closes as `OVER` and goes to suspense for finance to review.
4. Finance and admins see every past business day on which a node moved cash but never closed
   (`unclosed_cash_days`), so an open day is followed up the next morning.

## Consequences

- No company-node shortage reaches suspense, so the open gap in ADR 0016 (who absorbs it) is closed.
- A genuine dispute (for example a counterfeit note) is handled outside the system by the
  supervisor; the staff member makes up the cash first and any refund is a separate HR decision.
- Not done yet: blocking new cash at a node whose previous day is still open. If open days
  become common, that is the next control.
- Extended by ADR 0018: the same rule now applies to partner nodes, and riders with old COD get no new run.
