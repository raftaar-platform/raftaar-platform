# ADR 0025: Bank and Raast matching for cash deposits

Date: 16 Dec 2026 · Status: accepted · Task: T-139 (FL-19)

## Context

Hubs and outlets close the day and record bank deposits (ADR 0016-0018). A deposit posts
`NODE_CASH → COMPANY_BANK` when recorded, on the word of the staff member and a slip number.
Nothing proved the money reached the bank.

## Decision

- Every new deposit from the cash screen needs a slip (or Raast receipt) photo, stored privately
  in `deposit-slips/<node>/`. The database refuses a slip path that is not an upload in that
  node's folder.
- Finance pastes bank or Raast statement rows at `/admin/bank`. Repeated rows are skipped.
- A row is matched automatically only when its reference contains the slip number, the amount
  and currency are equal, the bank date is 0-7 days after the deposit, and exactly one deposit
  fits. Anything else is matched by hand with a note; amounts must still agree. Each match is
  audited and each line or deposit can be matched once.
- Finance sees deposits not seen in the bank (late after 3 days), open bank lines, open cash
  shorts and nodes holding cash with no close for yesterday.

No ledger rule changes: matching only records evidence. What to do with a deposit that never
arrives in the bank is a finance decision (investigation, short, write-off) and is not automated.
