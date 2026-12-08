# Deploy and roll back

## How a change reaches production

```
branch T-0xx/...  ──►  pull request  ──►  checks green  ──►  founder merges  ──►  main
                          │                                                      │
                          ├─ CI: audit, lint, format, deps list, typecheck,      ├─ deploy-web: build with OpenNext,
                          │      unit tests, production build                     │  deploy Worker, set Worker secret
                          ├─ Secret scan (gitleaks, full history)                ├─ progress-video: render, narrate,
                          ├─ Database from scratch (all migrations, fresh DB)    │  publish release video-pr-<n>
                          ├─ SQL tests (every supabase/tests/*.test.sql)         └─ CI again on main
                          └─ deploy-web: preview version (when the Worker exists)
```

Workflows: `.github/workflows/ci.yml`, `db-fresh.yml`, `db-tests.yml`, `deploy-web.yml`,
`progress-video.yml`, `nightly-backup.yml`, `supabase-keepalive.yml`.

## Release checklist (every pull request)

1. Branch `T-0xx/short-name` from `main`; one task per PR.
2. Tests added: unit tests for rules, a `supabase/tests/*.test.sql` for every new function.
3. New SECURITY DEFINER function listed in `docs/rpc-register.md`; new dependency listed in
   `docs/dependencies.md`; behaviour, money or security change recorded in an ADR.
4. All checks green, then the founder merges. Never push to `main`, never force-push.
5. After merge: open the live site and check the changed screen; check the deploy summary.

## Database migrations

- Each migration is one SQL file in `supabase/migrations/<version>_<name>.sql`, forward only.
- From 8 Dec 2026 (T-103, ADR 0021): name the file with a UTC timestamp
  (`date -u +%Y%m%d%H%M%S`). The pull request proves it on a brand-new database
  ("Database from scratch") and shows a dry run against production. After merge, the
  "Database migrations" workflow applies it to production, then the live SQL tests run.
  Nobody applies schema changes by hand or through the API, except a written emergency fix
  that is committed as a migration the same day.
- **Never edit an applied migration.** Fix forward with a new migration.
- Destructive changes (drop, rename, type change) need two steps: add the new shape and move
  the app to it; remove the old shape in a later release.

## Rolling back the web app

Choose the fastest that fits:

1. **Revert the pull request** on GitHub (Revert button on the merged PR), then merge the
   revert PR. CI deploys the previous code. Takes about 5 minutes; leaves a clear history.
2. **Cloudflare rollback** (fastest, about 1 minute): Cloudflare dashboard → Workers & Pages →
   `raftaar-web` → Deployments → choose the last good version → Rollback. Or, with a token:
   `npx wrangler rollback --name raftaar-web`. Follow up with option 1 so `main` matches.

## Rolling back the database

- Write a new migration that restores the previous behaviour (for a function: re-create the
  previous definition from git history). Test it with the SQL tests, then apply.
- Data damage: stop writes (pause the affected screen with a revert), then restore the
  affected rows from the latest nightly backup into a **new** project and copy them back;
  see [`restore-backup.md`](restore-backup.md). Never restore straight over production.

## After any rollback

Record what happened in an incident note ([`incident-response.md`](incident-response.md)),
add a test that would have caught it, and fix forward.
