# Security policy

How Raftaar Express protects data, where secrets live and how to report a problem. The full
control list, mapped to OWASP ASVS and the OWASP Top 10, is in
[`docs/security/controls.md`](docs/security/controls.md); the threat model is in
[`docs/security/threat-model.md`](docs/security/threat-model.md).

## Reporting a problem

Report a suspected leak or vulnerability to the founder by phone or to
`yousuf@raftaarexpress.pk`. Do not open a GitHub issue for it. We confirm receipt within one
working day and follow [`docs/runbooks/incident-response.md`](docs/runbooks/incident-response.md).

## Core rules

1. **The database is the guard.** Row Level Security is on for every table (53 of 53 in
   `public`, checked 1 Dec 2026). Writes that cross a trust boundary go through
   SECURITY DEFINER functions with a pinned `search_path`; each checks the caller's role and is
   listed in [`docs/rpc-register.md`](docs/rpc-register.md).
2. **Browsers get only the publishable key.** The service-role key is never used by the web
   app, a browser or a phone.
3. **Staff use two-step sign-in.** Admin, super admin and finance roles count only in a session
   verified with an authenticator app (ADR 0011). The check is inside the database.
4. **Sensitive values are not stored in clear.** A CNIC is kept as the last four digits plus a
   peppered hash; full bank and wallet numbers are in Supabase Vault; CNIC photos are in a
   private bucket.
5. **Every money and staff action is audited** in an append-only `audit_log`.
6. **Secrets never go into code**, commits, PR text, issues, chat, email, screenshots or videos.
   CI runs gitleaks on the full history; a leaked secret is rotated, not just deleted.

## Where secrets live

| Secret                                                     | Stored in                                | Used by                         |
| ---------------------------------------------------------- | ---------------------------------------- | ------------------------------- |
| `CLOUDFLARE_API_TOKEN`, `CLOUDFLARE_ACCOUNT_ID`            | GitHub Actions secrets                   | Deploy workflow                 |
| `SUPABASE_PUBLISHABLE_KEY`                                 | GitHub secret, copied to a Worker secret | Web app (public by design)      |
| `SUPABASE_DB_URL` (session pooler)                         | GitHub Actions secrets                   | Database tests, nightly backup  |
| `GEMINI_API_KEY`, `ELEVENLABS_*`, `AZURE_SPEECH_*`         | GitHub Actions secrets                   | Progress-video narration only   |
| Brevo API key (`brevo_api_key`), KYC pepper (`kyc_pepper`) | Supabase Vault                           | Database functions only         |
| Full payout account numbers                                | Supabase Vault, one secret per account   | Payout functions (finance, 2FA) |
| Backup private key (`age`)                                 | Offline, held by the founder             | Restoring a backup              |
| Backup public key (`BACKUP_AGE_RECIPIENT`)                 | GitHub Actions variable (not secret)     | Nightly backup                  |

Adding, rotating and removing access: [`docs/runbooks/access-and-secrets.md`](docs/runbooks/access-and-secrets.md).

## Supply chain

- Dependency versions are pinned exactly; the lockfile is committed; every dependency has a
  reason in [`docs/dependencies.md`](docs/dependencies.md) and CI fails on an unlisted one.
- pnpm refuses packages published less than 3 days ago and blocks install scripts except an
  allow-list (`pnpm-workspace.yaml`).
- CI fails on any known high or critical vulnerability in production dependencies
  (`pnpm audit --prod --audit-level high`). Dependabot opens update pull requests.

## Known limits (accepted, with plan)

| Limit                                                                                      | Why / plan                                                                                  |
| ------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------- |
| GitHub free plan cannot enforce branch protection on a private repo                        | Founder to move the organisation to GitHub Team; until then only the founder merges (T-103) |
| Migrations are applied to production by the lead developer when the PR opens, before merge | Move to "apply on merge" from CI with a staging project first (T-103)                       |
| `pg_net` is installed in `public` (Supabase advisor)                                       | `pg_net` cannot change schema; it exposes nothing to the API roles. Accepted                |
| No Content-Security-Policy header yet                                                      | Part of the OWASP ASVS Level 2 review (T-152)                                               |
| No error monitoring or uptime alerts yet                                                   | T-150 (Sentry, uptime checks, status page)                                                  |
| Nightly encrypted backup exists; monthly restore drill not yet proven                      | T-028                                                                                       |
