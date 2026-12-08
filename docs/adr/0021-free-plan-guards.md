# ADR 0021: Free-plan guards instead of GitHub Team and a paid staging project

- Status: Accepted (founder decision, 8 Dec 2026: "we cannot buy the GitHub plan; run on what is free").
- Context: T-103 asked for enforced branch protection (GitHub Team) and a staging Supabase project.
  GitHub Free does not offer branch protection or rulesets on private repositories (the API
  answers "Upgrade to GitHub Pro or make this repository public"). Keeping the code private
  matters more than the switch.

## Decision

| Goal in T-103                        | Free replacement                                                                                                                                                     |
| ------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `main` only through pull requests    | **Main guard** workflow: every commit on `main` must belong to a merged PR; otherwise the run fails and an issue is opened for the founder. Detects, cannot prevent. |
| Green checks before production       | Production deploy waits for "Lint, typecheck, test, build" on the same commit; migrations wait for "fresh-db". A red check stops production even after a merge.      |
| Staging database                     | "Database from scratch": every PR builds a new Supabase from all migrations and runs all SQL tests. No second project to pay for or keep awake.                      |
| Migrations only after merge, from CI | **Database migrations** workflow: dry run against production on the PR; `supabase db push` after merge, then the live SQL tests. Hand-applied schema changes stop.   |

Only the founder and the lead developer can push; the lead developer works only through PRs
(CLAUDE.md). If the company later moves to GitHub Team, turn on branch protection with these
same check names and keep the rest.

## Consequences

- A direct push is caught within minutes, not blocked. Accepted risk while the team is two people.
- Production schema changes now land a few minutes after merge, not before the PR; a PR that
  adds a migration skips the live SQL tests and relies on the fresh database.
