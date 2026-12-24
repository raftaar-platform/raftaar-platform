# 13 Staff sign-in, two-step and devices

- **Tasks / PRs:** T-110 (email code login), T-111 (staff 2FA), staff management
- **Decisions:** ADR 0011 (staff two-step)
- **Who:** All staff (admin, finance, hub, counter), super admin
- **Status:** Live

## What it does

Everyone signs in with a 6-digit email code (no passwords). Staff also need an authenticator
app (two-step) and a registered device; a super admin can invite, revoke roles and devices,
reset two-step and deactivate people.

## Screens

| Route            | File                                               | Who         |
| ---------------- | -------------------------------------------------- | ----------- |
| `/login`         | `app/login/*`                                      | Everyone    |
| `/admin`         | `app/admin/{page,actions}.tsx`                     | Admin       |
| `/admin/staff`   | `app/admin/staff/{page,actions}.tsx`               | Super admin |
| every staff page | `lib/staff/staff-auth.ts` (`requireVerifiedStaff`) | Staff       |

## Database

| Function / table                                                                                                                                 | Migration                                                    | Notes                                      |
| ------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------ | ------------------------------------------ |
| `auth_send_email_hook`                                                                                                                           | `20261130070404_email_otp_login.sql`                         | Sends the sign-in code email               |
| `my_staff_mfa_status`                                                                                                                            | `20261130165908_staff_mfa.sql`                               | Has two-step? Is this session verified?    |
| `invite_staff`, `admin_overview`                                                                                                                 | `20261130172143_seller_ref_staff_invites_admin_overview.sql` | Invite by email with role and node         |
| `cancel_staff_invite`, `resend_staff_invite`                                                                                                     | `20261201034209…`, `20261202172118…`                         | Invite housekeeping                        |
| `check_my_device`, `admin_staff_list`, `admin_revoke_staff_role`, `admin_revoke_staff_device`, `admin_reset_staff_2fa`, `admin_deactivate_staff` | `20261202170834_staff_management.sql`                        | Device binding: counter 1 device, others 3 |

## Flow

```mermaid
flowchart TD
  A[Email] --> B[auth_send_email_hook<br/>6-digit code]
  B --> C[Signed in]
  C --> D{Staff page?}
  D -- no --> E[Customer / seller / rider pages]
  D -- yes --> F{Two-step set up?}
  F -- no --> G[Set up authenticator]
  F -- yes --> H[Enter 6-digit app code<br/>session aal2]
  G --> H
  H --> I[check_my_device]
  I -- new device within limit --> J[Device registered]
  I -- over limit / revoked --> K[Refused: super admin must free a device]
  J --> L[Staff page loads]
```

## When things go wrong

| Situation      | What happens                                        |
| -------------- | --------------------------------------------------- |
| Lost phone     | Super admin resets two-step and revokes the device  |
| Someone leaves | `admin_deactivate_staff`: roles and devices removed |
| Stolen session | Staff pages need two-step and a registered device   |

## KPIs

Active staff; devices per person; failed two-step attempts; time to deactivate a leaver.

## Tests

`supabase/tests/staff_mfa.test.sql`, `staff_management.test.sql`, `staff_invites.test.sql`, `staff_invite_email.test.sql`.
