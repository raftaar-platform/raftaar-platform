# 02 Rider joins and gets verified

- **Tasks / PRs:** T-073 (#23, document rules), T-125 (#107, join page), T-126 (#108, apply online)
- **Decisions:** ADR 0015 (rider pay: freelance per stop, permanent after 3 months)
- **Who:** applicant rider; admin or the hub manager of the rider's hub
- **Status:** Live at `/join/rider` → `/apply/rider`; review at `/admin/riders`

## What it does

Anyone applies to ride from their phone, uploads the documents their vehicle needs, and an admin
(or their hub manager) verifies them. The database refuses to activate a rider until every
required document is verified and in date.

## Screens

| Route           | File                                                                                                  | Who                 |
| --------------- | ----------------------------------------------------------------------------------------------------- | ------------------- |
| `/join/rider`   | `app/join/[kind]/page.tsx`, terms from `packages/domain/src/partner-terms.ts`                         | Anyone              |
| `/apply/rider`  | `app/apply/rider/page.tsx`, `actions.ts`, `components/apply/RiderApplyForm.tsx`, `RiderDocUpload.tsx` | Applicant           |
| `/rider`        | `app/rider/page.tsx` (sends unverified applicants to `/apply/rider`)                                  | Rider               |
| `/admin/riders` | `app/admin/riders/page.tsx`, `actions.ts`                                                             | Admin / hub manager |

Helpers and wording: `lib/public/rider-apply.ts`.

## Database

| Function / table                                                     | Migration                               | Notes                                         |
| -------------------------------------------------------------------- | --------------------------------------- | --------------------------------------------- |
| `riders`, `rider_documents`, bucket `rider-docs`                     | `20261129183645_rider_documents.sql`    | Private bucket, folder per rider              |
| `submit_rider_document`, `review_rider_document`, `set_rider_active` | same                                    | Activation gate trigger                       |
| `apply_as_rider`, `my_rider_application`                             | `20261207122354_rider_apply.sql`        | Inactive gig rider at the city's delivery hub |
| `rider_review_queue`                                                 | `20261207122928_rider_review_queue.sql` | Reviewers only, never own                     |

## Flow

```mermaid
flowchart TD
  A[/join/rider: pay + needs/] --> B[Apply online]
  B --> C{Signed in?}
  C -- no --> D[Name + email -> 6-digit code]
  C -- yes --> E
  D --> E[Name, mobile, city, vehicle<br/>apply_as_rider]
  E --> F[Inactive rider at city hub]
  F --> G[Upload each document<br/>photo shrunk on phone, bytes checked on server]
  G --> H[submit_rider_document -> PENDING]
  H --> I[Admin / hub manager: /admin/riders]
  I --> J{Verify?}
  J -- reject + reason --> K[Rider sees reason, uploads again] --> H
  J -- verify all --> L[Activate rider<br/>set_rider_active]
  L --> M[/rider app: runs, pickups/]
  N[Daily job: expiry reminders 30 / 7 days] --> O[Expired document -> rider paused]
```

## When things go wrong

| Situation                             | What happens                                                                  |
| ------------------------------------- | ----------------------------------------------------------------------------- |
| Double tap on Apply                   | Same application (`repeat: true`)                                             |
| Mobile number used by another account | `PHONE_IN_USE` with call-us message                                           |
| Fake file (renamed .exe)              | Server sniffs bytes: only JPG, PNG, PDF ≤ 5 MB                                |
| Big phone photo                       | Shrunk to 1600 px JPEG on the phone; server limit 6 MB                        |
| Activate before all verified          | Database trigger refuses                                                      |
| Applicant opens the review queue      | Empty (cannot review self)                                                    |
| Document expires later                | Daily job reminds, then pauses the rider                                      |
| No internet while uploading           | Upload fails with a clear error; nothing half-saved (file first, then record) |

## KPIs

Applications per week; time from apply to active; documents rejected per applicant; share of
riders with documents expiring in 30 days.

## Tests

`supabase/tests/rider_apply.test.sql`, `rider_review_queue.test.sql`, `rider_documents.test.sql`;
`apps/web/lib/public/rider-apply.test.ts`; `packages/domain/test/partner-terms.test.ts` (pay).

## Where to change what

Pay numbers → `packages/domain/src/partner-terms.ts` + ADR 0015 (founder decision). Documents per
vehicle → `private.required_rider_docs` (migration) and `DOC_KINDS` in `lib/public/rider-apply.ts`.
