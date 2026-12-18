# ADR 0028: Rider wallet unlock and manual lock with a two-person rule

Date: 18 Dec 2026 · Status: accepted (founder decisions, 16 Dec 2026) · Task: T-142 (FL-18)

## Context

BR-02 locks a rider holding PKR 30,000 or more: no COD parcels until the cash is deposited.
When the bank or hub is closed the rider could not work, and finance had no way to stop a rider
during an investigation.

## Decision

- **Temporary unlock:** the hub manager of the rider's hub (or finance/admin) asks with a reason;
  a different finance or admin person approves. The unlock lasts until midnight Pakistan time,
  the rider may hold up to PKR 40,000 while it lasts, and a rider can have at most 2 approved
  unlocks in 7 days. At PKR 40,000 the lock comes back. Requests expire at midnight.
- **Manual lock:** finance or admin lock a rider at once with a reason (locking is safe, so no
  second person is needed); it ends any unlock. Releasing it needs one person to ask and a
  different person to confirm.
- `private.rider_cash_status` applies both, so every place that refuses COD work to a LOCKED
  rider follows them. Rules mirrored in `packages/domain/src/wallet-override.ts` with tests.
- Freelance riders' level-based cash limits (T-053) are unchanged; a manual lock applies to them
  too, a temporary unlock does not raise their level limit.

No ledger change: overrides only decide who may take COD work.
