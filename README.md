# Raftaar Express Platform

Private monorepo for the Raftaar Express logistics platform: seller portal, counter POS,
hub and gateway apps, rider app, finance, admin and public tracking.

> **Confidential.** This repository is private to Raftaar Express. Do not fork it to a
> personal account, mirror it elsewhere, or paste its contents into public tools.

## Stack

| Layer        | Choice                                                                          |
| ------------ | ------------------------------------------------------------------------------- |
| Language     | TypeScript everywhere (strict)                                                  |
| Monorepo     | pnpm workspaces + Turborepo                                                     |
| Web apps     | React + Vite (planned under `apps/`)                                            |
| Rider app    | Expo React Native with offline SQLite outbox (planned)                          |
| Backend      | Supabase: Postgres 17, RLS, triggers, Edge Functions (Deno/TS), pg_cron, queues |
| Hosting      | Vercel (web), Supabase (data + functions)                                       |
| Shared logic | `packages/domain` — state machine, money, AWB, rider wallet rules               |

Specs live outside the repo (Product Specification Pack and Feature Flow Catalogue).
Architecture decisions are recorded in [`docs/adr`](docs/adr):

| ADR                                                | Decision                                                       |
| -------------------------------------------------- | -------------------------------------------------------------- |
| [0001](docs/adr/0001-stack-and-hosting.md)         | Supabase + Vercel, no separate server                          |
| [0002](docs/adr/0002-notifications-email-first.md) | Email-first OTP and proof of delivery; WhatsApp and SMS later  |
| [0003](docs/adr/0003-progress-videos-remotion.md)  | Build-in-public progress videos with Remotion                  |
| [0004](docs/adr/0004-urdu-voiceover-azure.md)      | Urdu voiceover for videos via Azure AI Speech                  |
| [0005](docs/adr/0005-email-sender-brevo-pg-net.md) | Email delivery from the database via Brevo and pg_net          |
| [0006](docs/adr/0006-web-app-first.md)             | One web app first (installable PWA); native apps later         |
| [0007](docs/adr/0007-delivery-run-rules.md)        | Delivery run rules: Rs 30k COD cap, fixed order, 15-min alerts |
| [0008](docs/adr/0008-account-price-tier.md)        | Price tier per seller account                                  |
| [0009](docs/adr/0009-seller-kyc.md)                | Seller KYC and COD limit per risk tier                         |
| [0010](docs/adr/0010-voice-provider-fallback.md)   | Voiceover with provider fallback (Azure, Gemini, ElevenLabs)   |
| [0011](docs/adr/0011-staff-two-step-sign-in.md)    | Two-step sign-in for admin and finance staff                   |

**Reviewers start here:** [`docs/README.md`](docs/README.md), the engineering handbook (architecture,
security, threat model, OWASP mapping, deploy, rollback, incident and access runbooks).

How the code is organised and the rules it follows: [`docs/architecture.md`](docs/architecture.md).

Environments (local, CI, preview, staging, production): [`docs/runbooks/environments.md`](docs/runbooks/environments.md).

## Layout

```
apps/               deployable apps (web, rider) — added in Phase 1
packages/domain     pure business rules, no I/O, 100% unit tested
docs/adr            architecture decision records
.github/workflows   CI, Supabase keep-alive, nightly encrypted backup
```

## Getting started

```bash
corepack enable          # uses the pnpm version pinned in package.json
pnpm install
pnpm check               # lint + typecheck + test
```

Copy `.env.example` to `.env.local` for local work. Real values come from the founders'
secret store, never from chat, email or commits. See [SECURITY.md](SECURITY.md).

## Working rules

See [CONTRIBUTING.md](CONTRIBUTING.md). In short: one branch per task (`T-0xx/short-name`),
a pull request for every change, CI green before merge, founder approval at each phase gate.
