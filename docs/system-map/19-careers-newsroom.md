# 19 Careers and newsroom

- **Tasks / PRs:** T-160 (#129)
- **Who:** Job seekers, admin
- **Status:** Live after #129

## What it does

`/careers` lists open positions with who can apply. Riders and partners go to their own
applications (maps 02, 03); other roles apply with a CV. `/newsroom` shows news the admin writes.

## Screens

| Route                           | File                                    | Who        |
| ------------------------------- | --------------------------------------- | ---------- |
| `/careers`, `/careers/[slug]`   | `app/careers/*`, `components/careers/*` | Job seeker |
| `/newsroom`, `/newsroom/[slug]` | `app/newsroom/*`                        | Anyone     |
| `/admin/careers`, `/admin/news` | `app/admin/{careers,news}/*`            | Admin      |

## Database

| Function / table                                                                        | Notes                                         |
| --------------------------------------------------------------------------------------- | --------------------------------------------- |
| `job_openings`, `news_posts`                                                            | Public read when open / published             |
| `apply_for_job`, `my_job_applications`                                                  | Applicant; CV in private `job-cvs`, 5 per day |
| `job_application_queue`, `review_job_application`, `save_job_opening`, `save_news_post` | Admin only                                    |

## Flow

```mermaid
flowchart TD
  A[/careers/] --> B{Role}
  B -- rider --> C[/apply/rider: map 02/]
  B -- outlet / hub partner --> D[/apply/outlet, /apply/hub: map 03/]
  B -- office / hub staff --> E[Email code sign-in]
  E --> F[Form + CV] --> G[apply_for_job → NEW]
  G --> H[Admin: shortlist / hired / reject]
```

## KPIs

Applications per opening; time to first response; hires per opening.

## Tests

`supabase/tests/careers_newsroom.test.sql`, `apps/web/lib/public/careers.test.ts`.
