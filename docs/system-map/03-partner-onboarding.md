# 03 Outlet and hub partners join

- **Tasks / PRs:** T-125 (#107), T-127 + T-128 (#110), T-129 (#109, links from /investors)
- **Decisions:** ADR 0015 (outlet 12% + Rs 20 per COD parcel + onboarding fee; hub Rs 15 per parcel)
- **Who:** shop owner (outlet), space owner (hub), admin
- **Status:** Live at `/join/outlet`, `/join/hub` → `/apply/outlet`, `/apply/hub`; review at `/admin/partners`

## What it does

A shop or space owner applies online. An admin calls and visits, then approves with a node code.
Approval creates the outlet (under the city's hub) or the hub, and gives the applicant the staff
login in one step. Commission settlement comes later (T-143).

## Screens

| Route                         | File                                                                                                                               | Who       |
| ----------------------------- | ---------------------------------------------------------------------------------------------------------------------------------- | --------- |
| `/join/outlet`, `/join/hub`   | `app/join/[kind]/page.tsx`, `lib/public/join-text.ts`                                                                              | Anyone    |
| `/apply/outlet`, `/apply/hub` | `app/apply/{outlet,hub}/page.tsx`, `components/apply/PartnerApplyPage.tsx`, `PartnerApplyForm.tsx`, `app/apply/partner-actions.ts` | Applicant |
| `/admin/partners`             | `app/admin/partners/page.tsx`, `actions.ts`                                                                                        | Admin     |
| `/counter`, `/hub`            | existing; approved partner lands here after sign-in                                                                                | Partner   |

Helpers and wording: `lib/public/partner-apply.ts`.

## Database

| Function / table                                          | Migration                                 | Notes                                    |
| --------------------------------------------------------- | ----------------------------------------- | ---------------------------------------- |
| `partner_applications` (RLS: own or admin)                | `20261207132240_partner_applications.sql` | Only CNIC last 4 stored                  |
| `apply_as_partner`, `my_partner_applications`             | same                                      | One open application per person per kind |
| `partner_application_queue`, `review_partner_application` | same                                      | Admin only; approve creates node + role  |

## Flow

```mermaid
flowchart TD
  A[/join/outlet or /join/hub: terms/] --> B[Apply online]
  B --> C[Email code] --> D[Business, owner, mobile, city, address, CNIC last 4<br/>hub: space + staff]
  D --> E[apply_as_partner -> RXA-000123 PENDING]
  E --> F[Admin /admin/partners: call + site visit]
  F --> G{Decision}
  G -- reject + reason --> H[Applicant sees reason, may apply again]
  G -- approve + code --> I{Kind}
  I -- outlet --> J[franchise_outlet under city hub<br/>+ counter_agent role]
  I -- hub --> K[city_hub, code after main hub<br/>+ hub_staff role]
  J --> L[Partner signs in -> /counter<br/>register device]
  K --> M[Partner signs in -> /hub]
  L --> N[Later: commission + cash close T-143]
  M --> N
```

## When things go wrong

| Situation                            | What happens                                                   |
| ------------------------------------ | -------------------------------------------------------------- |
| Double tap on Send                   | Same application                                               |
| Hub without space / staff            | `SPACE_REQUIRED`                                               |
| Admin types a bad or used code       | `BAD_NODE_CODE` / `NODE_CODE_TAKEN`                            |
| Partner hub code before the main hub | `CODE_MUST_BE_AFTER_EXISTING_HUB` (deliveries must not move)   |
| City has no hub yet (outlet)         | `NO_HUB_IN_CITY`                                               |
| Admin approves own application       | `NOT_YOUR_OWN`                                                 |
| Double approve                       | Returns the first decision; no second node                     |
| No internet at the counter later     | Counter needs internet today; offline counter is a future task |

## KPIs

Applications per city; approval rate; days from apply to first parcel; parcels per outlet per
day; commission per outlet (after T-143).

## Tests

`supabase/tests/partner_applications.test.sql`; `apps/web/lib/public/partner-apply.test.ts`,
`join-text.test.ts`.

## Where to change what

Terms → `packages/domain/src/partner-terms.ts` + ADR 0015 (founder decision). Who becomes what on
approval → `review_partner_application`. Wording → `lib/public/partner-apply.ts`, `lib/public/join-text.ts`.
