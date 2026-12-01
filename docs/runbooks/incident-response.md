# Incident response

An incident is anything that harms customers, money or data: the site is down, bookings or
payouts are wrong, a secret leaked, or someone got access they should not have.

## Severity

| Level | Examples                                                            | Respond within | Who is told               |
| ----- | ------------------------------------------------------------------- | -------------- | ------------------------- |
| SEV 1 | Data leak, leaked secret, wrong money moved, site down for everyone | 30 minutes     | Founder at once, by phone |
| SEV 2 | One flow broken (booking, login, payouts), a staff account misused  | 4 hours        | Founder the same day      |
| SEV 3 | Cosmetic bug, slow page, one user affected                          | Next work day  | Task sheet                |

## Steps

1. **Contain.** Roll back the web app ([`deploy-and-rollback.md`](deploy-and-rollback.md)),
   disable the affected staff account (revoke its role), or rotate the leaked secret
   ([`access-and-secrets.md`](access-and-secrets.md)). Containment comes before diagnosis.
2. **Preserve evidence.** Do not delete rows or logs. Export the relevant `audit_log` and
   `parcel_events` rows (both are append-only) and the Supabase auth and API logs for the time
   window.
3. **Fix forward** with a pull request and a test that reproduces the problem.
4. **Tell the people affected** in plain language, in English and Urdu: what happened, what
   data, what we did, what they should do. For personal data, also follow the law in force
   at the time (Pakistan's data-protection law; check with the company's lawyer).
5. **Write a short incident note** within 3 working days: timeline, cause, impact, what
   changes so it cannot happen again. Keep it in `docs/incidents/` (no personal data in it).

## Leaked secret checklist

- Rotate it at the provider first, then update the GitHub, Cloudflare or Vault copy.
- Deleting the file is not enough: git history keeps it. Rotation is mandatory.
- Check the provider's usage logs for the period it was exposed.
