# Pilot daily review and weekly releases (T-203)

## Daily review (every morning, 15 minutes)

Who: founder or admin, with the hub managers on a call.

1. Open `/admin/pilot-review`. Look at yesterday's row: T+1 payouts, RTO, cash variance.
2. Go through every open incident: owner, next step, due time. Close what is done on `/hub/incidents`.
3. Check `/admin/health` for open alerts and `/admin/go-live` for parcels stuck on the way.
4. Record the review on `/admin/pilot-review`: what you saw, and actions with an owner and a deadline. The KPI numbers are saved with it.

## Gate (done when)

Over the last 14 complete days, at least 10 days with deliveries, and every one of them met:

- T+1 seller payouts on time ≥ 98%
- RTO under 10%
- Cash variance under 0.1%

The page shows the gate as passed when this holds. Rules live in `packages/domain/src/pilot-gate.ts`.

## Weekly release

- Cut-off Monday 18:00 PKT: only merged and green pull requests go in.
- Tuesday morning: release after the daily review, never on Friday or before a holiday.
- Each release note: what changed for staff, sellers and riders (the PR "Public update" sections), and any new SOP step.
- Urgent fixes for money, proof of delivery or security go out the same day through the normal PR and CI path.
- Rollback: `deploy-and-rollback.md`.
