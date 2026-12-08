# Environments

| Environment | Database                                                                                                                                                         | Web app                                                         | Used for                                  |
| ----------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------- | ----------------------------------------- |
| Local       | Supabase CLI in Docker (`supabase start`)                                                                                                                        | `pnpm dev` (port 3000)                                          | Building and testing on a laptop          |
| CI          | Fresh local Supabase per PR ("Database from scratch") + live SQL tests                                                                                           | Production build only                                           | Every pull request                        |
| Preview     | Production database, test accounts only                                                                                                                          | Cloudflare preview version per PR (after the first main deploy) | Founder review of screens                 |
| Staging     | Free: the fresh local Supabase built from every migration in CI ("Database from scratch"); a migration must pass there before it may reach production (ADR 0021) | —                                                               | Proving every migration before production |
| Production  | Supabase project `uurgtecyndrotvfzczkv` (Postgres 17, ap-southeast-1)                                                                                            | Cloudflare Worker `raftaar-web` from `main`                     | Real customers                            |

Live web app: https://raftaarexpress.pk (and www). DNS on Cloudflare since 4 Dec 2026; the Worker `raftaar-web` serves both as custom domains. Fallback: https://raftaar-web.yousuf-003.workers.dev

## Local setup

1. Install Node 22 (see `.nvmrc`), pnpm 10, Docker Desktop and the Supabase CLI (same
   version as CI, see `.github/workflows/db-fresh.yml`).
2. `pnpm install`, then `pnpm check` (lint, format, dependency list, typecheck, unit tests).
3. `supabase start`: applies every migration in `supabase/migrations`, in order, to a new
   local database.
4. Run a database test:
   `psql postgresql://postgres:postgres@127.0.0.1:54322/postgres -f supabase/tests/booking.test.sql`
   (success prints `ALL_TESTS_PASSED`; every test rolls back).
5. Web app: `cd apps/web && SUPABASE_PUBLISHABLE_KEY=<local anon key> pnpm dev`.
6. `supabase stop` when done.

## Rules

- Migrations must build a database from nothing; the "Database from scratch" check enforces it.
- Production data never goes to local, CI or staging. Use obviously fake values (`Ahmed`,
  `photo-1`, `example.test` emails).
- Secrets live in GitHub secrets, Cloudflare Worker secrets or Supabase Vault, never in files
  (see `SECURITY.md`).
