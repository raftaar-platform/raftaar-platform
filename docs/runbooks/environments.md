# Environments (T-013)

| Environment | Database                                                                                | Web app                    | Used for                         |
| ----------- | --------------------------------------------------------------------------------------- | -------------------------- | -------------------------------- |
| Local       | Supabase CLI in Docker (`supabase start`)                                               | `pnpm dev`                 | Building and testing on a laptop |
| CI          | Fresh local Supabase per PR ("Database from scratch") + live project ("Database tests") | Build only                 | Every pull request               |
| Preview     | Production database, test accounts only, until staging exists                           | Vercel preview per PR      | Founder review of screens        |
| Staging     | Second free Supabase project (created with the web app, needs founder OK)               | Vercel `staging` branch    | Pilot rehearsal with fake data   |
| Production  | `raftaar-express` project (ap-southeast-1)                                              | Vercel production (`main`) | Real customers                   |

## Local setup

1. Install Docker Desktop and the Supabase CLI (version 2.122.0, same as CI).
2. From the repo root: `supabase start`. All migrations in `supabase/migrations` are applied in
   order to a new local database.
3. Run a test: `psql postgresql://postgres:postgres@127.0.0.1:54322/postgres -f supabase/tests/core_schema.test.sql`
   (success prints `ALL_TESTS_PASSED`).
4. `supabase stop` when done.

## Rules

- Migrations must build a database from nothing. The "Database from scratch" check enforces it.
- Production data never goes to local or staging. Use fake values (`Ahmed`, `photo-1`).
- Secrets live in GitHub secrets, Supabase Vault or Vercel environment variables, never in files.
