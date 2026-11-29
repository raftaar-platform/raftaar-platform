# ADR 0001 — Stack and hosting for Release 1

- Status: Accepted
- Date: 2026-11-29
- Deciders: Founders, lead developer

## Decision

- One language: **TypeScript** across web, mobile, Edge Functions and shared rules.
- **pnpm + Turborepo** monorepo in the private `raftaar-platform` GitHub organisation.
- **Supabase** for Postgres 17, authentication, RLS, Edge Functions, pg_cron, queues
  and file storage. **Vercel** for web apps and the public tracking page.
- **No Render** (or any third server) in Release 1. Everything server-side runs in
  Supabase Edge Functions or database jobs.
- Start on free tiers. Upgrade Supabase to Pro and Vercel to Pro before the paid pilot
  (task T-009).

## Consequences

- Free Supabase pauses after 7 idle days and has no backups. Mitigated by the daily
  keep-alive workflow and our own nightly encrypted backup (T-028).
- Edge Functions have execution-time limits; long jobs (reports, reconciliations) must be
  chunked through queues.
- Fewer moving parts, one bill to watch, one place to secure.
