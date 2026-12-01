# Access and secrets

Who can reach what, how people join and leave, and how secrets are rotated.

## Access by system

| System                    | Who has access                       | Notes                                                    |
| ------------------------- | ------------------------------------ | -------------------------------------------------------- |
| GitHub `raftaar-platform` | Founder (owner), lead developer      | Private repo; founder merges                             |
| Supabase project          | Founder (owner)                      | Developer works through the founder-approved integration |
| Cloudflare account        | Founder                              | Deploys use a scoped API token in GitHub secrets         |
| Google Drive (videos)     | Founder                              |                                                          |
| App: super admin          | Founder (`yousuf@raftaarexpress.pk`) | Two-step sign-in; invites other staff at `/admin`        |
| App: admin, finance       | Invited staff only                   | Two-step sign-in enforced by the database                |

Principle: least privilege. A person gets the smallest role that lets them do the job, and
only for as long as they need it.

## A new team member joins

1. Founder invites them to the GitHub organisation (member, not owner).
2. If they need app access: super admin invites their work email at `/admin` with the right
   role. They create the account, then set up their authenticator app.
3. They read `docs/README.md` (the handbook) before their first pull request.
4. Never share accounts or one-time codes.

## A team member leaves (same day)

1. Remove them from the GitHub organisation and any provider dashboards.
2. Revoke their app roles (set `revoked_at` on their `role_assignments`; staff management
   screen comes with T-053).
3. Rotate every secret they could have seen (table below).
4. Note it in the audit log.

## Rotating secrets

Rotate when someone with access leaves, when a leak is suspected, and at least every 6 months.

| Secret                           | Rotate at                              | Then update                                                                               |
| -------------------------------- | -------------------------------------- | ----------------------------------------------------------------------------------------- |
| Cloudflare API token             | Cloudflare → My Profile → API Tokens   | GitHub secret `CLOUDFLARE_API_TOKEN`                                                      |
| Supabase DB password             | Supabase → Project Settings → Database | GitHub secret `SUPABASE_DB_URL`                                                           |
| Supabase publishable key         | Supabase → Project Settings → API Keys | GitHub secret `SUPABASE_PUBLISHABLE_KEY`, re-run deploy                                   |
| Brevo API key                    | Brevo → SMTP & API → API keys          | Vault secret `brevo_api_key` (SQL, by owner)                                              |
| Gemini / ElevenLabs / Azure keys | Each provider's console                | Matching GitHub secret                                                                    |
| Backup key pair                  | Generate a new `age` key offline       | GitHub variable `BACKUP_AGE_RECIPIENT`; keep the old private key until old backups expire |

`kyc_pepper` is never rotated in place: changing it would break duplicate-CNIC detection. If
it is ever exposed, plan a re-hash migration with the founder.
