# Contributing

Start with the handbook: [`docs/README.md`](docs/README.md).

## Flow

1. Pick a task from the task sheet (e.g. `T-054`).
2. Branch from `main`: `T-054/short-description`. One task per pull request.
3. Commit in small steps using Conventional Commits: `feat(T-054): ...`, `fix(web): ...`,
   `chore(ci): ...`.
4. Open a pull request using the template, including the `## Public update` sections.
5. All checks must be green. The founder merges.

Never push to `main` and never force-push. Today the GitHub free plan cannot enforce this on a
private repository, so it is a team rule; enforced branch protection comes with the GitHub Team
plan (T-103).

## Definition of done

A task is done when all of these are true:

- [ ] The acceptance criteria in the task sheet are met and checked on the live site.
- [ ] Business rules are in `packages/domain` or the database, with tests.
- [ ] Every new database function has a SQL test and a row in `docs/rpc-register.md`.
- [ ] Every new dependency is pinned and has a reason in `docs/dependencies.md`.
- [ ] Decisions that change behaviour, money or security have an ADR.
- [ ] User-facing text exists in English and Urdu, checked on a phone-sized screen.
- [ ] No secrets, real customer data or personal numbers in code, tests, PR text or videos.
- [ ] CI green: audit, lint, format, typecheck, tests, build, secret scan, database checks.

## Code layout rules

See [`docs/architecture.md`](docs/architecture.md). In short:

- `packages/domain` is pure TypeScript: no network, database, React or Supabase imports.
- Apps depend on packages; packages never depend on apps.
- Shared input shapes live in `packages/schemas` (Zod).
- Database changes are SQL migrations under `supabase/migrations`, never manual edits in the
  dashboard. Never edit an applied migration; fix forward. They reach production only from CI
  after merge (ADR 0021).
- `main` takes changes only through merged pull requests. GitHub Free cannot enforce this on
  a private repo, so "Main guard" flags any direct push and opens an issue; production deploys
  and migrations wait for their checks to pass (ADR 0021).

## Style

- TypeScript strict mode; no `any`; no non-null assertions.
- Money is integer minor units (paisa). Never use floats for money.
- User-facing text lives in `lib/*-text.ts` (English and Urdu side by side), not inline.
