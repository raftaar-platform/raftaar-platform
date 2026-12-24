# 20 Pilot operations: training, pilot sellers, go-live, daily review

- **Tasks / PRs:** T-200 (#185), T-201 (#186), T-202 (#187, #189), T-203 (#188)
- **Decisions:** runbooks `staff-training.md`, `pilot-seller-onboarding.md`, `pilot-go-live.md`, `pilot-daily-review.md`
- **Who:** admin, hub manager (trainer), founder, pilot sellers, all staff
- **Status:** Live

## What it does

Gets the paid pilot started safely: every staff member passes a hands-on check on Urdu SOP
cards, 10–20 pilot sellers are tracked from invite to live booking, a go-live gate must be green
before the two corridors open, and a daily review proves two weeks of good KPIs.

## Screens

| Route                 | File                                       | Who                   |
| --------------------- | ------------------------------------------ | --------------------- |
| `/staff/sop`          | `apps/web/app/staff/sop/page.tsx`          | all signed-in staff   |
| `/admin/training`     | `apps/web/app/admin/training/page.tsx`     | admin, hub manager    |
| `/admin/pilot`        | `apps/web/app/admin/pilot/page.tsx`        | admin                 |
| `/admin/go-live`      | `apps/web/app/admin/go-live/page.tsx`      | admin                 |
| `/admin/pilot-review` | `apps/web/app/admin/pilot-review/page.tsx` | admin (finance reads) |

## Database

| Function / table                                                           | Migration              | Notes                                  |
| -------------------------------------------------------------------------- | ---------------------- | -------------------------------------- |
| `staff_training`, `record_training_check`, `training_status`               | `*_staff_training.sql` | trainer cannot sign own check; audited |
| `pilot_sellers`, `add_pilot_seller`, `remove_pilot_seller`, `pilot_funnel` | `*_pilot_sellers.sql`  | stage follows the seller's email       |
| `go_live_readiness`, `pilot_daily_updates`                                 | `*_go_live.sql`        | read-only                              |
| `daily_reviews`, `record_daily_review`                                     | `*_daily_reviews.sql`  | saves a `kpi_summary` snapshot         |

## Flow

```mermaid
flowchart TD
  T[Print SOP cards /staff/sop] --> C[Trainer watches hands-on check]
  C --> R{Passed?}
  R -- not yet --> T
  R -- yes --> TR[/admin/training: everyone ready/]
  I[Add pilot seller /admin/pilot] --> W[WhatsApp invite in Urdu]
  W --> K[Sign up, profile, NTN/STRN, KYC]
  K --> AP[Approve on /admin/kyc]
  AP --> CSV[Open orders via bulk CSV]
  CSV --> LIVE[Booking live: booked in last 7 days]
  TR --> G{/admin/go-live gate green?}
  LIVE --> G
  G -- no --> FIX[Fix contracts, rate card, finance users, riders, alerts]
  FIX --> G
  G -- yes --> GO[Go live ISB <-> RWP; WhatsApp summary daily in week 1]
  GO --> DR[Daily review /admin/pilot-review]
  DR --> GATE{14 days: T+1 >= 98%, RTO < 10%, variance < 0.1%}
  GATE -- yes --> T205[T-205 founder go/no-go for scale]
```

## States

Pilot seller stage: invited → signed_up → profile → (changes_requested) → kyc_submitted →
approved → booked → live. Day result: idle (no deliveries), pass, fail.

## When things go wrong

| Situation                                            | What happens                                                      |
| ---------------------------------------------------- | ----------------------------------------------------------------- |
| Trainee fails a check                                | Recorded "Not yet" with a note; retrain; the latest result counts |
| Seller signs up with another email                   | Stays "invited": remove and re-add with the right email           |
| Seal broken, cash short 2 days, critical alert > 2 h | Stop rule: pause new bookings, keep delivering                    |
| A day misses a target                                | Gate shows the day failed; the 14-day window must be clean again  |

## KPIs

Staff ready, pilot sellers live (target ≥ 10), corridors with deliveries (target 2), T+1 payouts,
RTO, cash variance (gate in `packages/domain/src/pilot-gate.ts`).

## Tests

`staff_training.test.sql`, `pilot_sellers.test.sql`, `go_live.test.sql`, `daily_reviews.test.sql`,
`apps/web/lib/admin/pilot.test.ts`, `packages/domain/src/pilot-gate.test.ts`.

## Where to change what

SOP text: `apps/web/lib/staff/sop-cards.ts`. Gate thresholds: `pilot-gate.ts` (founder decision).
WhatsApp texts: `apps/web/lib/admin/pilot.ts`.
