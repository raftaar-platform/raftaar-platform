# Architecture and code conventions

The guide for anyone reviewing or joining the codebase. It covers how the system fits together, where
each kind of code belongs, and the rules every change follows. Decisions and their reasons
are recorded in [`docs/adr`](adr).

## System at a glance

```
 Browser / installable PWA
        │  HTTPS
        ▼
 apps/web  (Next.js 16, server components + server actions, on Cloudflare Workers)
        │  Supabase client with the caller's session (never the service key)
        ▼
 Supabase Postgres 17
   ├─ RLS on every table: the database decides who may read or write each row
   ├─ SECURITY DEFINER functions (RPCs) for every write that crosses a trust boundary
   ├─ Vault for secrets and full account numbers; private Storage buckets for documents
   ├─ pg_cron jobs (reminders, keep-alive) and pg_net for outgoing email (Brevo)
   └─ audit_log: append-only record of staff and money actions
```

There is no separate application server (ADR 0001). The database is the system of record
and the final guard; the web app is a thin, typed layer over it.

## Layers and where code goes

| Layer              | Location               | Contains                                                              | Must not                                   |
| ------------------ | ---------------------- | --------------------------------------------------------------------- | ------------------------------------------ |
| Domain rules       | `packages/domain`      | Pure functions: parcel state machine, money, AWB, pricing, payouts    | Import React, Supabase, `fetch` or any I/O |
| Input schemas      | `packages/schemas`     | Zod schemas shared by forms and server actions                        | Contain business decisions                 |
| Design tokens      | `packages/tokens`      | Colours, spacing, type scale                                          | Contain components                         |
| Database           | `supabase/migrations`  | Tables, RLS policies, RPCs, triggers, cron jobs                       | Be edited by hand in the dashboard         |
| Database tests     | `supabase/tests`       | One `*.test.sql` per feature, run in CI against a fresh database      | Leave data behind (each test rolls back)   |
| Routes and pages   | `apps/web/app/<route>` | `page.tsx` (rendering) and `actions.ts` (server actions) per route    | Hold copy text or business rules inline    |
| Page data and text | `apps/web/lib`         | Data loaders (`*-data.ts`), UI text in English and Urdu (`*-text.ts`) | Import React components                    |
| Shared components  | `apps/web/components`  | `ui/` primitives; feature folders such as `seller/`; site chrome      | Call the database directly                 |
| Tooling            | `tools/`               | Progress video renderer, scripts                                      | Be imported by apps                        |

Dependencies only point downwards: apps → packages; packages never import apps;
`packages/domain` imports nothing outside itself.

## Request flow for a write

1. A form posts to a server action in `app/<route>/actions.ts`.
2. The action validates input with the matching schema from `packages/schemas`.
3. It calls one RPC with the user's session. The RPC checks the caller's role, applies
   the rule, writes the rows and the audit entry in one transaction.
4. The action returns a typed result (`ok` or a named error) and the page shows it in the
   user's language. Raw database errors are never shown.

Every SECURITY DEFINER function is listed in [`rpc-register.md`](rpc-register.md) with its
caller and purpose, and is reviewed with the migration that adds it.

## Conventions

- **TypeScript:** strict mode, no `any`, no non-null assertions. Prefer `readonly` data and
  discriminated unions for results.
- **Money:** integer minor units (paisa) everywhere, never floats. The database stores
  `bigint` `*_minor` columns.
- **Text:** user-facing copy lives in `lib/*-text.ts` with English and Urdu side by side;
  Urdu renders right to left in Noto Nastaliq.
- **Names:** files in kebab-case, React components in PascalCase, SQL in snake_case,
  branches `T-0xx/short-name`, commits in Conventional Commits.
- **Tests:** domain rules have unit tests (Vitest); every RPC has a SQL test; pages that
  matter get a browser check before merge. A change without a test is not done.
- **Secrets:** only in GitHub secrets, Cloudflare Worker secrets or Supabase Vault. Nothing
  secret in code, tests, fixtures, logs, videos or chat. Gitleaks runs in CI.
- **Dependencies:** exact versions, each listed with its reason in
  [`dependencies.md`](dependencies.md); `pnpm check` fails on an unlisted one.
- **Decisions:** anything that changes behaviour, money or security gets an ADR. The parcel
  state machine, money handling and proof-of-delivery rules change only with a spec update
  and a founder decision.

## Quality gates

Every pull request runs: dependency vulnerability audit, `pnpm check` (lint, format,
dependency list, typecheck, unit tests), production build, full-history secret scan, all
migrations on a fresh database plus every SQL test there, and the SQL tests against the live
schema (rolled back). `main` accepts changes only through a reviewed pull request with
green checks. Deploys to Cloudflare happen from `main` only.
