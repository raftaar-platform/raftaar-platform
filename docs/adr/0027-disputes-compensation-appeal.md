# ADR 0027: Complaint window, compensation through the ledger, and one appeal

Date: 16 Dec 2026 · Status: accepted (founder decisions, 16 Dec 2026) · Task: T-141 (FL-21)

## Context

Complaints (disputes) existed with a payout hold (T-024, T-110), but a decision in the seller's
favour moved no money, sellers could complain at any time, evidence was text only and there
was no appeal. Compensation changes money handling, so it needed a founder decision.

## Decision (founder, 16 Dec 2026)

- **Window:** a seller can open a complaint up to 7 days after delivery or return. Staff and
  admins are not limited. Parcels still moving can always be complained about.
- **Evidence:** photos go to the private bucket `dispute-evidence/<complaint>/`; a note can only
  point to an upload in that complaint's folder. Reviewers get an evidence pack: parcel values,
  proof of delivery (method, photo, GPS, receiver), the full event timeline, messages and photos.
- **Compensation is automatic:** for "compensated" or "partial" the resolver enters an amount.
  The total for one complaint cannot exceed the parcel's value (the larger of COD, declared
  value and delivery fee). Up to Rs 5,000 it is posted at once; above that a second admin or
  finance person approves. Posting: Dr `COMPENSATION_EXPENSE`, Cr `SELLER_PAYABLE`. Posted
  compensation is added to the seller's next payout (the 06:00 queue, ADR 0026) and released
  again if that payout is cancelled.
- **Appeal:** the seller may appeal once, within 7 days of the decision. The appeal holds the
  parcel's payout like an open complaint. Someone other than the first resolver decides, may add
  compensation (still within the cap), and that decision is final.

## Consequences

Compensation already posted is not reversed automatically if an appeal lowers the outcome;
finance handles any recovery by hand. `my_cod_summary` "ready" does not yet show compensation
waiting for a payout; the payout itself includes it.
