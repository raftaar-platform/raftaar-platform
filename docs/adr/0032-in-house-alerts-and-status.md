# ADR 0032: In-house error log, service checks and status page

Status: Accepted (21 Dec 2026)

## Context

T-150 asks for error tracking, SLO alerts and a status page. External services need
accounts, secrets and (for some free tiers) non-commercial use only. The pilot needs alerts
now, without new vendors.

## Decision

- Error screens report a short, masked message and the server digest to `log_app_error`;
  errors are grouped by fingerprint and capped at 200 new ones an hour.
- `private.slo_checks()` computes seven checks every 5 minutes (pg_cron `slo-watch`).
  A failing check opens one alert and emails every admin; recovery clears it and emails
  again. `send_test_alert()` forces one alert to prove the path.
- `/status` shows up or slow per area from `system_status()`, with no numbers.
- No new dependency. An external tracker can be added later behind a secret.

## Consequences

Alerts depend on the database being up; the hourly GitHub uptime check and an external
monitor on `/api/health` cover the case where it is not.
