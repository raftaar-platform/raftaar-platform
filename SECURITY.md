# Security policy

## Where secrets live

| Secret                            | Stored in                                                                        | Who can read it                |
| --------------------------------- | -------------------------------------------------------------------------------- | ------------------------------ |
| Supabase service-role key, DB URL | GitHub Actions secrets, Supabase Edge Function secrets, Vercel env (server only) | Founders                       |
| Email provider API key            | Supabase Edge Function secrets                                                   | Founders                       |
| Bank account details (payouts)    | Supabase Vault (encrypted column), never in code                                 | Finance role via RLS           |
| Backup **private** key (`age`)    | Offline: printed + password manager of two founders                              | Two founders only              |
| Backup **public** key             | GitHub Actions variable `BACKUP_AGE_RECIPIENT`                                   | Anyone with repo access (safe) |

Rules:

1. Secrets never go into code, commits, issues, PR text, chat, email or screenshots.
2. Front-end apps only ever receive the Supabase **publishable** key. Every table is
   protected by Row Level Security, so that key alone cannot read private data.
3. The service-role key is used only inside Edge Functions and CI — never in a browser
   or the rider app.
4. CI runs `gitleaks` on every push. A detected secret fails the build; the secret must
   then be **rotated**, not just deleted from the file (git history keeps it).
5. Rotate keys when a team member with access leaves, and at least every 6 months.

## Dependencies

- Versions are pinned exactly in `package.json`; the lockfile is committed.
- pnpm refuses packages published less than 3 days ago and blocks install scripts except
  for an explicit allow-list (`pnpm-workspace.yaml`).
- Core open-source dependencies we rely on are mirrored into the `raftaar-platform` org
  (fork) so a removed upstream package cannot break our builds.

## Backups

See `.github/workflows/nightly-backup.yml` and `docs/runbooks/restore-backup.md`.
The GitHub runner must connect through the Supabase **session pooler** URL (IPv4); the
direct database host is IPv6-only and unreachable from GitHub runners.

## Reporting a problem

Report suspected leaks or vulnerabilities directly to the founders by phone. Do not open
a GitHub issue for it.
