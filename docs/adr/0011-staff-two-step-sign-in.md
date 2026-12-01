# ADR 0011: Two-step sign-in for admin and finance staff

- Status: Accepted (T-051, FL-01: "2FA required on every finance/admin login")
- Context: Staff with the admin, super_admin or finance role can approve sellers, change
  payouts and see money. An email code alone protects these accounts only as well as the
  email inbox does.

## Decision

- These three roles need a second step: a 6-digit code from an authenticator app (TOTP,
  Supabase Auth MFA). SMS is not used: it costs money per message and can be hijacked by
  SIM swap.
- **The database enforces it.** `private.has_any_role` counts those roles only when the
  session's JWT has `aal = aal2`. Every staff RPC and RLS policy already goes through that
  helper, so the rule cannot be skipped by a new page or a direct API call.
- The web app routes staff to `/staff/2fa` right after the email code (first time: scan a QR
  code; afterwards: type the code). `public.my_staff_mfa_status()` tells the app whether a
  person needs it. The return address is limited to internal staff pages.
- Other roles (sellers, riders, hub and counter staff) are unchanged for now.
- A lost phone is handled by the founder removing the person's authenticator in the Supabase
  dashboard; the person then enrols a new one. A self-service admin reset comes with staff
  management (T-053).

## Staff accounts (T-100)

Staff are added by invitation: a super admin enters an email and role at `/admin`; the role is
given automatically when that person creates their account (or at once if they already have
one). The first super admin was invited directly in the database by the developer, on the
founder's request; that step is in the audit log.

## Consequences

- An admin who has not enrolled yet sees the 2FA screen instead of admin pages.
- SQL tests that act as staff set `aal = aal2`; `staff_mfa.test.sql` proves the refusal
  without it.
