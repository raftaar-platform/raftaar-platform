# Contributing

## Flow

1. Pick a task from the task sheet (e.g. `T-020`).
2. Branch from `main`: `T-020/short-description`.
3. Commit in small steps using Conventional Commits: `feat(domain): ...`, `fix(hub): ...`,
   `chore(ci): ...`.
4. Open a pull request using the template. CI must be green.
5. Merge only after review. Phase-gate PRs need founder approval.

`main` is protected: no direct pushes, no force-pushes, at least one approving review.

## Code layout rules

- `packages/domain` is pure TypeScript: no network, database, React or Supabase imports.
  Every rule there has unit tests.
- Apps depend on packages; packages never depend on apps.
- Shared request/response shapes live in a schemas package (Zod) — added in Phase 1.
- Database changes are SQL migrations under `supabase/migrations`, never manual edits in
  the dashboard.

## Style

- TypeScript strict mode; no `any`; no non-null assertions.
- Money is integer minor units (`Money` type). Never use floats for money.
- User-facing text goes through i18n keys (en, ur, ar, bn, ms) — no hard-coded strings in
  components.
