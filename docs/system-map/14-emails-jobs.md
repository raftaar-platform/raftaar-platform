# 14 Emails, outbox and jobs

- **Tasks / PRs:** T-070 (event backbone), email templates (Urdu + English)
- **Who:** System; admin sees and retries jobs
- **Status:** Live

## What it does

Every change that must notify someone writes an event in the same transaction (outbox). A job
runner picks them up every 15 seconds and sends emails through Brevo. A failed job is retried
(30 s, 1, 2, 4 … minutes, up to 1 hour); after 5 tries it is DEAD and every admin is emailed.

## Screens

| Route         | File                                | Who   |
| ------------- | ----------------------------------- | ----- |
| `/admin/jobs` | `app/admin/jobs/{page,actions}.tsx` | Admin |

## Database

| Function / table                          | Migration                            | Notes                                          |
| ----------------------------------------- | ------------------------------------ | ---------------------------------------------- |
| `notifications`, `email_templates`        | `20261129172344…`, `20261129185831…` | Templates in Urdu and English, standard footer |
| outbox, `jobs` (QUEUED/RUNNING/DONE/DEAD) | `20261203134932_event_backbone.sql`  | Retry with back-off, dead-letter               |
| `admin_jobs_overview`, `admin_retry_job`  | same                                 | Admin only                                     |

## Flow

```mermaid
flowchart LR
  A[Business change<br/>e.g. dispatch] --> B[(Outbox row<br/>same transaction)]
  B --> C[Job runner every 15 s]
  C --> D{Send email}
  D -- ok --> E[DONE]
  D -- fail --> F[Retry with back-off]
  F --> C
  F -- 5th failure --> G[DEAD + admins emailed]
  G --> H[admin_retry_job]
  H --> C
```

## When things go wrong

| Situation           | What happens                                              |
| ------------------- | --------------------------------------------------------- |
| Email provider down | Jobs retry; nothing lost; DEAD after 5 tries, admin alert |
| Same event twice    | Idempotency key: one email                                |

## KPIs

Jobs DONE vs DEAD per day; average delay from change to email; retries per job.

## Tests

`supabase/tests/event_backbone.test.sql`, `email_footer.test.sql`.
