# OWASP ASVS 4.0.3 Level 2 self-review (T-152)

Reviewed 21 Dec 2026 against the code on `main` after PR #174, the live Supabase project
(security advisor run the same day) and the deployed headers. This is a self-assessment, not a
certification; the external penetration test is T-204.

Status: **Pass** (met, evidence given) · **Partial** (met with a stated limit) · **Gap**
(not met, owner and task named) · **N/A** (feature not present).

Summary: 90 requirements (or requirement groups) reviewed: 81 Pass, 5 Partial, 4 N/A, 0 Gap.
The two gaps found in this review (session cookies readable by scripts, no Content-Security-Policy)
and one advisor finding were fixed in this PR. Open items are listed at the end.

## V1 Architecture, design and threat modelling

| ID     | Requirement (short)                             | Evidence                                                                      | Status |
| ------ | ----------------------------------------------- | ----------------------------------------------------------------------------- | ------ |
| 1.1.2  | Threat model for design changes                 | `docs/security/threat-model.md` (STRIDE), reviewed at each phase gate         | Pass   |
| 1.2.2  | Communications between components authenticated | Web app → Supabase with the user's session JWT; CI → DB over TLS pooler       | Pass   |
| 1.4.1  | Access control enforced at a trusted point      | Row Level Security on every `public` table; SECURITY DEFINER RPCs check roles | Pass   |
| 1.4.4  | Single, vetted access-control mechanism         | `private.has_any_role`, `is_admin`, `my_node_ids`, `my_seller_ids`            | Pass   |
| 1.5.3  | Input validation on a trusted layer             | Zod schemas server-side + database CHECK constraints                          | Pass   |
| 1.6.2  | Key material not in code                        | `SECURITY.md` secret table; gitleaks on full history in CI                    | Pass   |
| 1.7.1  | Common logging format                           | `audit_log` (actor, action, entity, old/new, time)                            | Pass   |
| 1.11.2 | Business logic flows atomic, no race            | Row locks (`for update`) in money and dispatch RPCs; idempotency keys         | Pass   |
| 1.14.6 | No unsupported client technologies              | No Flash/ActiveX/Java; React only                                             | Pass   |

## V2 Authentication

| ID     | Requirement (short)                 | Evidence                                                                           | Status                               |
| ------ | ----------------------------------- | ---------------------------------------------------------------------------------- | ------------------------------------ |
| 2.1.x  | Password rules                      | No passwords: email one-time codes (ADR, `email_otp_login.test.sql`)               | N/A                                  |
| 2.2.1  | Anti-automation on sign-in          | Supabase Auth rate limits on OTP emails and verifies (project setting)             | Partial: confirm limits in dashboard |
| 2.2.3  | Notify on security-relevant changes | Staff invite and deactivation emails; device changes and 2FA resets in `audit_log` | Pass                                 |
| 2.3.1  | One-time codes random, expire       | Supabase OTP (6 digits, single use, expiry set in project)                         | Pass                                 |
| 2.5.x  | Credential recovery                 | No passwords; a lost authenticator is reset by a super admin (audited)             | Pass                                 |
| 2.7.x  | Out-of-band verifiers               | Email OTP only; SMS not used                                                       | Pass                                 |
| 2.8.1  | Time-based OTP (TOTP)               | Staff 2FA (admin, super admin, finance), enforced in SQL via `aal2` (ADR 0011)     | Pass                                 |
| 2.9.x  | Cryptographic verifiers             | Not used                                                                           | N/A                                  |
| 2.10.x | Service authentication              | No service-role key in the app; CI secrets scoped (`SECURITY.md`)                  | Pass                                 |

## V3 Session management

| ID    | Requirement (short)                              | Evidence                                                                         | Status                                         |
| ----- | ------------------------------------------------ | -------------------------------------------------------------------------------- | ---------------------------------------------- |
| 3.1.1 | No session tokens in URLs                        | Cookies only; buyer/conductor links use separate single-purpose tokens           | Pass                                           |
| 3.2.1 | New token on sign-in                             | Supabase issues a new session per sign-in                                        | Pass                                           |
| 3.3.1 | Logout invalidates the session                   | `signOut()` in `app/login/actions.ts` revokes the refresh token                  | Pass                                           |
| 3.3.2 | Re-authentication / idle timeout                 | JWT ~1 h with refresh rotation; no inactivity time-box on the free plan          | Partial: inactivity timeout needs Supabase Pro |
| 3.4.1 | Cookie `Secure`                                  | `lib/supabase/server.ts` cookieOptions                                           | Pass                                           |
| 3.4.2 | Cookie `HttpOnly`                                | **Fixed in this PR**: no browser code reads the session, so cookies are HttpOnly | Pass                                           |
| 3.4.3 | Cookie `SameSite`                                | `lax`                                                                            | Pass                                           |
| 3.5.2 | Tokens validated server-side                     | Supabase verifies the JWT; RLS reads `auth.uid()`                                | Pass                                           |
| 3.7.1 | Full session or re-auth before sensitive actions | Money and staff RPCs require `aal2` (2FA) in the database                        | Pass                                           |

## V4 Access control

| ID    | Requirement (short)                   | Evidence                                                                                                      | Status |
| ----- | ------------------------------------- | ------------------------------------------------------------------------------------------------------------- | ------ |
| 4.1.1 | Enforced on a trusted service layer   | RLS + RPC role checks; the web app holds no privileged key                                                    | Pass   |
| 4.1.3 | Least privilege                       | Roles per node/seller in `role_assignments`; hub staff see only their node                                    | Pass   |
| 4.1.5 | Fails securely                        | RLS denies by default; `delivery_otps`, `stock_count_scans` have no policies on purpose (definer-only access) | Pass   |
| 4.2.1 | No IDOR                               | Every RPC re-checks ownership (`NOT_YOUR_SELLER`, `can_work_node`); RLS tests per file                        | Pass   |
| 4.2.2 | CSRF protection                       | Next.js server actions check Origin against Host; SameSite=Lax cookies; no GET mutations                      | Pass   |
| 4.3.1 | Admin interfaces protected by 2FA     | `/admin/*` data comes only from `aal2`-gated functions                                                        | Pass   |
| 4.3.3 | Extra controls for high-value actions | Maker-checker: rate cards, payouts, wallet unlock, carrier contracts, compensation > Rs 5,000                 | Pass   |

## V5 Validation, sanitisation and encoding

| ID    | Requirement (short)         | Evidence                                                                                | Status |
| ----- | --------------------------- | --------------------------------------------------------------------------------------- | ------ |
| 5.1.1 | HTTP parameter pollution    | Typed parsing of search params; single values taken                                     | Pass   |
| 5.1.3 | Allow-list input validation | Zod schemas (`packages/schemas`) + CHECK constraints (phone, AWB, amounts, enums)       | Pass   |
| 5.2.1 | Untrusted HTML sanitised    | No user HTML rendered; React escapes output; JSON-LD escaped in `components/JsonLd.tsx` | Pass   |
| 5.2.6 | SSRF                        | No user-supplied URLs fetched server-side                                               | Pass   |
| 5.3.3 | Output encoding for HTML    | React default escaping; emails are plain text templates                                 | Pass   |
| 5.3.4 | SQL injection               | Parameterised RPC/PostgREST calls only; no SQL is built from user input                 | Pass   |
| 5.5.2 | Safe deserialisation        | JSON only; size caps (e.g. `/api/report-error` 2 KB)                                    | Pass   |

## V6 Stored cryptography

| ID    | Requirement (short)              | Evidence                                                              | Status |
| ----- | -------------------------------- | --------------------------------------------------------------------- | ------ |
| 6.1.1 | Regulated private data encrypted | CNIC as last 4 + peppered hash; full bank numbers in Supabase Vault   | Pass   |
| 6.2.1 | Vetted crypto, fails securely    | Postgres `pgcrypto`/Vault, Supabase-managed TLS; no home-made crypto  | Pass   |
| 6.3.1 | Secure random numbers            | `gen_random_uuid()`, `gen_random_bytes` for tokens and delivery codes | Pass   |
| 6.4.1 | Secrets in a secrets manager     | Vault, GitHub and Worker secrets (`SECURITY.md`)                      | Pass   |

## V7 Errors and logging

| ID    | Requirement (short)                      | Evidence                                                                         | Status |
| ----- | ---------------------------------------- | -------------------------------------------------------------------------------- | ------ |
| 7.1.1 | No credentials or session tokens in logs | `log_app_error` masks emails and long numbers; no stack traces stored            | Pass   |
| 7.1.3 | Security events logged                   | Staff, money, pricing, wallet and dispute actions in `audit_log`                 | Pass   |
| 7.2.1 | Authentication decisions logged          | Supabase Auth logs; 2FA resets in `audit_log`                                    | Pass   |
| 7.3.3 | Logs protected from change               | `audit_log_append_only` trigger; `parcel_events` append-only                     | Pass   |
| 7.4.1 | Generic error to users                   | Bilingual error screen; raw database errors mapped to messages                   | Pass   |
| 7.4.2 | Exceptions handled across the code base  | Error boundaries report to `/admin/health`; 5-minute service checks email admins | Pass   |

## V8 Data protection

| ID    | Requirement (short)                  | Evidence                                                                       | Status                                         |
| ----- | ------------------------------------ | ------------------------------------------------------------------------------ | ---------------------------------------------- |
| 8.1.1 | Sensitive data not cached by servers | Dynamic pages are `force-dynamic`; health probe `no-store`                     | Pass                                           |
| 8.2.2 | No sensitive data in browser storage | Only light UI state in sessionStorage (reload marker)                          | Pass                                           |
| 8.3.1 | Sensitive data not in URLs           | Tracking shows safe fields only; tokens in links are single-purpose and expire | Pass                                           |
| 8.3.4 | Sensitive data inventoried           | `docs/system-map`, threat-model assets table                                   | Pass                                           |
| 8.3.8 | Retention and deletion               | Backups encrypted with `age`; retention policy not yet written                 | Partial: retention policy before pilot (T-200) |

## V9 Communications

| ID    | Requirement (short)        | Evidence                                                  | Status |
| ----- | -------------------------- | --------------------------------------------------------- | ------ |
| 9.1.1 | TLS for all client traffic | Cloudflare "Always Use HTTPS"; HSTS one year + subdomains | Pass   |
| 9.1.2 | Strong TLS only            | Cloudflare-managed TLS 1.2+                               | Pass   |
| 9.2.2 | TLS to back-end services   | Supabase HTTPS; DB over TLS pooler                        | Pass   |

## V10 Malicious code

| ID     | Requirement (short)           | Evidence                                                                  | Status |
| ------ | ----------------------------- | ------------------------------------------------------------------------- | ------ |
| 10.2.1 | No unauthorised phone-home    | Outgoing calls only to Supabase, Brevo (from the DB), Cloudflare          | Pass   |
| 10.3.2 | Integrity of updates and deps | Exact pins, 3-day release age, install scripts blocked, `pnpm audit` gate | Pass   |
| 10.3.3 | Subdomain takeover            | Only `raftaarexpress.pk` and `www` point at the Worker                    | Pass   |

## V11 Business logic

| ID     | Requirement (short)                  | Evidence                                                                       | Status                                  |
| ------ | ------------------------------------ | ------------------------------------------------------------------------------ | --------------------------------------- |
| 11.1.1 | Steps in order                       | Parcel state machine enforced in SQL; transitions table parity test            | Pass                                    |
| 11.1.2 | Realistic human timing / rate limits | Tracking 300 per caller per window; CV uploads 5/day; error log capped         | Pass                                    |
| 11.1.4 | Anti-automation on business flows    | Booking idempotency key; dispatch accept is atomic                             | Pass                                    |
| 11.1.5 | Business limits enforced             | COD limit per risk tier, wallet limits, compensation cap, 7-day dispute window | Pass                                    |
| 11.1.7 | Monitor unusual activity             | KPI dashboard, incident queue, SLO alerts                                      | Partial: no fraud scoring yet (Phase 3) |

## V12 Files and resources

| ID     | Requirement (short)           | Evidence                                                                                   | Status |
| ------ | ----------------------------- | ------------------------------------------------------------------------------------------ | ------ |
| 12.1.1 | Large files rejected          | Every bucket has a size limit (1-5 MB); server actions capped at 6 MB                      | Pass   |
| 12.2.1 | File type checked by content  | Bucket MIME allow-lists; CNIC photo checks real JPEG/PNG bytes (`lib/admin/cnic-photo.ts`) | Pass   |
| 12.4.1 | Files stored outside web root | All 8 buckets private; signed URLs valid 10 minutes                                        | Pass   |
| 12.5.1 | Only safe file types served   | Signed URLs only for images and PDFs                                                       | Pass   |
| 12.6.1 | No SSRF via files             | No URL-based uploads                                                                       | Pass   |

## V13 API

| ID     | Requirement (short)           | Evidence                                                                                                                                                                          | Status |
| ------ | ----------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------ |
| 13.1.3 | No sensitive data in API URLs | RPC arguments in POST bodies                                                                                                                                                      | Pass   |
| 13.1.4 | Authorisation per resource    | Anonymous-callable functions reviewed: tracking, buyer link, conductor link, health, status, error report, delivery count — all token-scoped or public by design (advisor 21 Dec) | Pass   |
| 13.2.1 | Only intended HTTP methods    | Route handlers export only GET or POST                                                                                                                                            | Pass   |
| 13.2.6 | Content-Type checked          | JSON bodies parsed and size-checked                                                                                                                                               | Pass   |
| 13.4.x | GraphQL                       | Not used                                                                                                                                                                          | N/A    |
| 13.3.x | SOAP                          | Not used                                                                                                                                                                          | N/A    |

## V14 Configuration

| ID     | Requirement (short)                | Evidence                                                                                                                           | Status                                                     |
| ------ | ---------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------- |
| 14.1.1 | Repeatable, secure build           | CI build, fresh-database run of every migration, deploy only from `main`                                                           | Pass                                                       |
| 14.1.5 | Integrity of config                | Infra and schema only through PR + CI (ADR 0021)                                                                                   | Pass                                                       |
| 14.2.1 | Components up to date              | Dependabot + `pnpm audit` gate (#171)                                                                                              | Pass                                                       |
| 14.3.2 | No debug modes in production       | Production build; `poweredByHeader: false`                                                                                         | Pass                                                       |
| 14.4.1 | Content-Type with charset          | Next.js defaults                                                                                                                   | Pass                                                       |
| 14.4.3 | Content-Security-Policy            | **Added in this PR**: `default-src 'self'`, `object-src 'none'`, `frame-ancestors 'none'`, `form-action 'self'`, `base-uri 'self'` | Partial: `script-src` keeps `'unsafe-inline'` until nonces |
| 14.4.4 | `X-Content-Type-Options: nosniff`  | `next.config.ts`                                                                                                                   | Pass                                                       |
| 14.4.5 | HSTS                               | `max-age=31536000; includeSubDomains`                                                                                              | Pass                                                       |
| 14.4.6 | Referrer-Policy                    | `strict-origin-when-cross-origin`                                                                                                  | Pass                                                       |
| 14.4.7 | Framing blocked                    | `X-Frame-Options: DENY` + `frame-ancestors 'none'`                                                                                 | Pass                                                       |
| 14.5.2 | Origin header not trusted for auth | Auth is the session JWT only                                                                                                       | Pass                                                       |
| 14.5.3 | CORS allow-list                    | No CORS headers sent; same-origin only                                                                                             | Pass                                                       |

## Supabase security advisor (21 Dec 2026)

| Finding                                                      | Decision                                                                             |
| ------------------------------------------------------------ | ------------------------------------------------------------------------------------ |
| `private.incident_due_hours` mutable search_path             | **Fixed in this PR** (migration pins `search_path = ''`)                             |
| RLS enabled, no policy: `delivery_otps`, `stock_count_scans` | Intended: deny-all to clients; only definer functions read them                      |
| RLS enabled, no policy: 15 `legacy.*` tables                 | Schema not reachable: `anon` and `authenticated` have no USAGE on `legacy`           |
| Anonymous-executable definer functions (10)                  | All reviewed in 13.1.4 above; public or token-scoped by design                       |
| Authenticated-executable definer functions (179)             | Expected: each checks the caller's role; listed in `docs/rpc-register.md`            |
| `pg_net` in `public`                                         | Supabase default install; no table exposure. Move when Supabase supports it in place |
| `regproc` column in `jobs`/`event_handlers`                  | Only matters for a major-version upgrade; convert to text before that upgrade        |
| Leaked-password protection off                               | N/A: no passwords are used                                                           |

## Open items (owner)

1. **CSP nonces** to drop `'unsafe-inline'` from `script-src` (Claude, after pilot; needs
   per-request rendering).
2. **Supabase Auth settings**: confirm OTP expiry ≤ 10 minutes and email rate limits in the
   dashboard (founder, 5 minutes).
3. **Session inactivity timeout** for staff: Supabase Pro "time-box/inactivity" setting
   (founder, when the plan is upgraded).
4. **Data retention policy** (buyer data, photos, backups) before the pilot (T-200).
5. **Branch protection with required reviews**: GitHub Team plan (T-103).
6. **External penetration test** (T-204).
