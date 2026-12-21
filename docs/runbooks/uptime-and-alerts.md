# Runbook: uptime checks and alerts (T-150, first slice)

What we watch, how we hear about problems, and what to check first. Free tools only until
the pilot needs more.

## What exists in the code

| Piece               | Where                          | What it does                                                                                                                                                                       |
| ------------------- | ------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Health probe        | `GET /api/health`              | `200 {"ok":true,"db":true,"ms":…}` when the site **and** the database answer; `503` otherwise. Shows no data, keys or versions.                                                    |
| Database probe      | `public.health_check()`        | Returns only `{db: true, at: now()}`; callable without signing in.                                                                                                                 |
| Backup uptime check | `.github/workflows/uptime.yml` | Hourly: `/api/health`, `/`, `/track`. On failure opens (or comments on) one **"Site down"** issue labelled `site-down` — GitHub emails repository watchers. Closes it on recovery. |
| Background jobs     | `/admin/jobs` (T-070)          | Dead-letter jobs email every admin.                                                                                                                                                |
| Email sender        | ADR 0005                       | Failed emails retry; after 5 tries marked FAILED.                                                                                                                                  |
| Backups             | `nightly-backup.yml`           | Separate runbook: `restore-backup.md`.                                                                                                                                             |

GitHub's hourly schedule is a safety net, not the main monitor: scheduled runs can start
late, and every run uses free Actions minutes of the private repository (~720 short runs a
month at hourly).

## Main monitor (founder step, ~10 minutes, free)

Use an external service that checks every few minutes from several countries and hosts a
public status page. **UptimeRobot's free plan is for non-commercial use only (since
December 2024), so it does not fit Raftaar.** Better Stack (Uptime) has a free tier that,
per third-party comparisons, allows commercial use with about 10 monitors, 3-minute checks
and one status page — confirm the current limits on its pricing page when signing up.

1. Sign up at https://betterstack.com/uptime with info@raftaarexpress.pk (no card).
2. Create monitors (HTTP, expect status 200):
   - `https://raftaarexpress.pk/api/health` — name "Site + database"
   - `https://raftaarexpress.pk/track` — name "Tracking page"
   - later, the same paths on `https://raftaarexpress.pk` once the domain points to the app.
3. Alerts: email to info@raftaarexpress.pk and the founder; add the phone app if offered.
4. Status page: create one, title "Raftaar Express status", show the two monitors.
   Later it can live at `status.raftaarexpress.pk` (one DNS record).
5. Send the status-page link so it can be added to the website footer and Contact page.

No secret is involved: the monitors only call public URLs.

## When an alert arrives — check in this order

1. **Is it everyone?** Open `/api/health` from a phone on mobile data.
2. **Database down (`"db": false` or 503)?** Supabase dashboard → project → status and
   logs. Free-plan projects pause after 7 days idle (`supabase-keepalive.yml` prevents it);
   _Restore project_ if paused.
3. **Site down but database fine?** Cloudflare dashboard → Workers → `raftaar-web` →
   deployments and logs. Roll back with `deploy-and-rollback.md`.
4. **Both fine but a page fails?** Check the latest merged PR and its deploy run.
5. Write what happened in `incident-response.md` format; close the `site-down` issue with
   the cause.

## Built-in checks and alerts (T-150 slice 2)

| Piece          | Where                                                | What it does                                                                                                                                                                           |
| -------------- | ---------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| App error log  | `public.app_errors`, `/api/report-error`             | Error screens report path, a short masked message and the server ref (digest). Grouped and counted; no stack traces or personal data.                                                  |
| Service checks | `private.slo_checks()`, cron `slo-watch` every 5 min | Oldest unsent email ≤ 15 min, failed emails ≤ 5 a day, oldest waiting job ≤ 15 min, no dead jobs in 24 h, phone sync lag ≤ 15 min, no late seller payouts, ≤ 5 new app errors an hour. |
| Alerts         | `public.system_alerts`                               | One open alert per failing check; every admin is emailed when it opens and when it clears.                                                                                             |
| Admin view     | `/admin/health`                                      | Checks, recent alerts, app errors, and **Send a test alert** (proves the email path; clears itself within 5 minutes).                                                                  |
| Public status  | `/status`                                            | Up or slow per area, no numbers; linked in the footer.                                                                                                                                 |

Thresholds live in `packages/domain/src/slo.ts` and the migration; change both together.

## Still open in T-150

- Optional external error tracker (e.g. Sentry free plan) for stack traces — needs an account
  and a DSN secret; the built-in log covers the pilot.
- Founder: the external uptime monitor above (Better Stack), pointed at `/api/health`.
