# Phase 0 review pack (T-039, gate)

Date: 2026-11-30 · Prepared by: Claude (lead developer) · Sign-off: founder

Phase 0 is the foundation: monorepo, database, money core, pricing, email, hosting, design
system and the first seller and customer screens. This pack says what is done, what proves it,
what is still open and what the founder has to decide before Phase 1 starts.

## 1. Status at a glance

|                                                           | Count                                                  |
| --------------------------------------------------------- | ------------------------------------------------------ |
| Phase 0 tasks                                             | 48                                                     |
| Done (merged to `main`)                                   | 35 (73%)                                               |
| In review (pull request open, database part already live) | 4 PRs: #40, #41, #42, #43                              |
| In progress                                               | T-028 (restore drill), T-077                           |
| Not started                                               | T-004, T-006, T-007, T-008, T-040, T-041, T-042, T-079 |
| Whole platform                                            | 39 of 131 tasks (15.9%) before this pack               |

## 2. Open pull requests (merge in this order)

| PR  | Task  | What it adds                                                                                                                | Database part |
| --- | ----- | --------------------------------------------------------------------------------------------------------------------------- | ------------- |
| #40 | T-032 | Seller payouts: net per parcel, FIFO cash clearing, draft payout batches, Rs 500 minimum, 30-day owing rule, RTO return fee | Live          |
| #41 | T-050 | Email code login (6 digits, 10 minutes), Urdu and English email, profile created on first login                             | Live          |
| #42 | T-092 | Seller dashboard reading real data through row-level security                                                               | n/a           |
| #43 | T-068 | Public tracking page with a timeline, safe fields only, rate limited                                                        | Live          |

After these: merge #25, close #38 (Dependabot major bumps that fail CI).

## 3. Evidence

**Automated checks on every pull request**

- `ci.yml`: lint, format, dependency register, typecheck, unit tests with coverage gates, and a
  full-history secret scan (gitleaks).
- `db-fresh.yml`: builds the whole database from zero from the migrations: passing.
- `db-tests.yml`: runs every SQL test suite: passing.
- `deploy-web.yml`: preview upload on pull requests, production deploy from `main`.

**Tests**

- Unit tests: 119 domain and 23 schema tests passing on `main`, with 100% coverage gates on parcel state,
  AWB, money, pricing and payout modules. The pricing module is checked against 50 golden
  cases taken from the seed rate card, so the app and the database price identically.
- SQL suites on `main`: 13 (COD fee and tax posting, email footer, control, core schema, email sender, linehaul, money core, pickup
  dispatch, pickup jobs, pricing and tax, reserved R2, rider documents, seed data). The open
  PRs add suites for payouts, login, and public tracking.
- AWB generator: 10 million numbers with no collision.

**CI finding fixed today.** The secret scan failed on #41–#43 because the Supabase
_publishable_ key was written into a source file. That key is public by design (row-level
security protects the data), but the repository rule is "no keys in files". It now comes from
the Worker setting `SUPABASE_PUBLISHABLE_KEY`, which the deploy workflow fills from a GitHub
secret. The one old commit is acknowledged in `.gitleaksignore` (history is never rewritten).

## 4. Operations

| Item                | State                                                                        |
| ------------------- | ---------------------------------------------------------------------------- |
| Web app             | Live on Cloudflare Workers: https://raftaar-web.yousuf-003.workers.dev       |
| Email               | Brevo live, domain `raftaarexpress.pk` verified (DKIM, DMARC), daily cap 280 |
| Nightly backup      | First scheduled run succeeded, 30 Nov 02:55 UTC                              |
| Restore drill       | **Not done.** A backup is not proven until it has been restored once         |
| Database keep-alive | Scheduled workflow in place                                                  |
| Custom domain       | Later (workers.dev address for now)                                          |

## 5. Security

- Row-level security is on for every table.
- Every SECURITY DEFINER function is listed with its reason in `docs/rpc-register.md`.
- Keys live only in Supabase Vault (Brevo) and GitHub secrets (Cloudflare, Supabase key);
  none are in the repository, tests or videos.
- Every dependency is pinned, waits 3 days after release and has a reason in
  `docs/dependencies.md`; the check runs in CI.
- Public tracking returns only state, cities, delivery time and the event timeline; it is
  limited to 30 lookups a minute per AWB and 300 per caller.
- Still open: staff 2FA and lockout after 5 wrong codes (T-051, Phase 1).

## 6. Founder actions needed

1. Add GitHub secret `SUPABASE_PUBLISHABLE_KEY` (value: the publishable key from Supabase
   → Project Settings → API Keys). Without it, login and tracking show "unavailable".
2. Merge #40, #41, #42, #43 in order, then #25; close #38.
3. After #41: switch on the Send Email hook (`public.auth_send_email_hook`), OTP expiry 600 and
   length 6, and Site URL `https://raftaar-web.yousuf-003.workers.dev`.
4. Activate the PK v1 rate card with two admins (this unblocks T-054, the booking form).
5. Azure (T-079): payment method issue to resolve.
6. Restore drill: restore last night's backup into a scratch project once and record the time.

## 7. Decisions recorded in Phase 0

- Hosting on Cloudflare Workers (free tier, private repo stays private).
- COD fee 1%, insurance and tax charged to the seller and posted to revenue / tax payable.
- Payout rules (5 points) approved by the founder; rates follow TCS, Leopards and PostEx and
  are admin-editable.
- Delivery-run rules in ADR 0007 (COD cap Rs 30,000 per rider until cleared, hub raise
  Rs 5,000–10,000, never above Rs 40,000) are recorded for Phase 1 tasks T-083 to T-090.

## 8. Sign-off

Phase 0 can close when items 1–3 of section 6 are done and CI is green on `main`. Items 4–6
can carry into Phase 1 as tracked risks.

- [ ] Founder approves Phase 0 as above
- [ ] Carry-over accepted: rate card activation, Azure, restore drill, T-004/006/007/008/040–042

Signed: **\*\*\*\***\_\_\_\_**\*\*\*\*** Date: \***\*\_\_\_\_\*\***
