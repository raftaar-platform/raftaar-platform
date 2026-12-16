# 12 Complaints and incidents

- **Tasks / PRs:** T-119 (complaints), control layer
- **Who:** Seller, admin
- **Status:** Live (incidents: database only)

## What it does

A seller opens a complaint about a parcel; both sides add notes; admin reviews and resolves it
with an outcome. Staff can also report an incident (damage, loss) against a parcel.

## Screens

| Route                | File                                       | Who    |
| -------------------- | ------------------------------------------ | ------ |
| `/seller/complaints` | `app/seller/complaints/{page,actions}.ts*` | Seller |
| `/admin/complaints`  | `app/admin/complaints/{page,actions}.ts*`  | Admin  |

## Database

| Function / table                                                         | Migration                                                | Notes                            |
| ------------------------------------------------------------------------ | -------------------------------------------------------- | -------------------------------- |
| `open_dispute`, `add_dispute_note`, `resolve_dispute`, `report_incident` | `20261129172344_control_disputes_notifications_sync.sql` | Own parcels only; admin resolves |
| `review_dispute`                                                         | `20261202115931_complaints_ref_review.sql`               | OPEN → UNDER_REVIEW              |

## Flow

```mermaid
flowchart TD
  A[Seller opens complaint<br/>open_dispute] --> B[OPEN]
  B --> C[admin review_dispute] --> D[UNDER_REVIEW]
  B -.-> N[add_dispute_note<br/>either side]
  D -.-> N
  D --> E[resolve_dispute<br/>outcome + note]
  E --> F[RESOLVED]
```

## When things go wrong

| Situation          | What happens                                           |
| ------------------ | ------------------------------------------------------ |
| Double tap         | One open complaint per parcel and reason               |
| Wrong person tries | Seller sees only own complaints; resolve is admin only |

## KPIs

Complaints per 1,000 parcels; time to resolve; outcomes by type.

## Tests

`supabase/tests/complaints.test.sql`.

## Evidence, compensation and appeal (T-141, ADR 0027)

Sellers complain within 7 days of delivery or return and can attach photos. `/admin/complaints/<id>`
is the evidence pack. Compensated or partial decisions carry an amount (up to the parcel's value;
over Rs 5,000 a second person approves) that goes into the seller's next payout. One appeal within
7 days, decided by someone else, final.
