# 15 Health, uptime, backups, releases

- **Tasks / PRs:** T-104 (health), T-103 (free-plan guards), nightly backup, keep-alive
- **Decisions:** ADR 0021 (free-plan guards)
- **Who:** System, founder, lead developer
- **Status:** Live

## What it does

`/api/health` checks the database. A nightly workflow backs up the database (encrypted); a
keep-alive stops the free database from pausing. Every change goes through a pull request; CI
proves it on a brand-new database, deploys only after checks pass, applies migrations after
merge, and flags any direct push to `main`.

## Screens / endpoints

| Route / workflow                   | File                                                       |
| ---------------------------------- | ---------------------------------------------------------- |
| `/api/health`                      | `app/api/health/route.ts`                                  |
| CI, fresh database, live SQL tests | `.github/workflows/{ci,db-fresh,db-tests}.yml`             |
| Deploy, migrations, main guard     | `.github/workflows/{deploy-web,db-migrate,main-guard}.yml` |
| Nightly backup, keep-alive         | `.github/workflows/{nightly-backup,keepalive}.yml`         |

## Database

| Function       | Migration                         | Notes                  |
| -------------- | --------------------------------- | ---------------------- |
| `health_check` | `20261203143558_health_check.sql` | Public, no data inside |

## Flow (a change, from PR to production)

```mermaid
flowchart TD
  A[Branch T-xxx] --> B[Pull request]
  B --> C[CI: lint, types, tests, build]
  B --> D[fresh-db: all migrations + SQL tests on a new database]
  B --> E[Migration dry run vs production]
  C & D & E --> F[Founder merges]
  F --> G[Main guard: came from a PR?]
  F --> H[Migrations applied after fresh-db passes]
  F --> I[Deploy after CI passes]
  H --> J[Live SQL tests]
  I --> K[/api/health/]
```

## When things go wrong

| Situation             | What happens                                         |
| --------------------- | ---------------------------------------------------- |
| Red check after merge | Deploy / migration waits and stops                   |
| Direct push to main   | Main guard fails and opens an issue                  |
| Bad release           | Roll back per `docs/runbooks/deploy-and-rollback.md` |
| Database lost         | Restore the nightly backup (`docs/runbooks`)         |

## KPIs

Uptime; health check response time; failed deploys; time to roll back.
