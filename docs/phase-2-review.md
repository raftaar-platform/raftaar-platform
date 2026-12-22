# Phase 2 review pack (T-154, gate)

Date: 2026-12-21 · Prepared by: Claude (lead developer) · Sign-off: founder

Phase 2 is "hubs, linehaul, money": the hub app, crates and seals, bus manifests and the
conductor link, destination receive, sorting, returns, stock counts, counter collection, cash
and bank matching, the payout queue, disputes, wallet overrides, outlet settlement, network and
pricing admin, incidents, KPIs, on-demand local delivery, carrier contracts, monitoring, the load
test, the security review and the corridor-day simulation. This pack says what is done, what
proves it, what is still open and what the founder has to decide before the paid pilot (Phase 3).

## 1. Status at a glance

|                               | Count                                                                    |
| ----------------------------- | ------------------------------------------------------------------------ |
| Phase 2 tasks                 | 27 (T-130 – T-156)                                                       |
| Done (merged to `main`)       | 24 (T-130 – T-153)                                                       |
| This pack                     | T-154                                                                    |
| Added during the phase        | T-155 carrier payables (needs a founder decision), T-156 bilty number    |
| Database test files           | 77, all green on a fresh database and on the live database (rolled back) |
| Decisions recorded this phase | ADR 0021 – 0032                                                          |
| Live database (21 Dec)        | Rate card v2 active; 0 open system alerts                                |

## 2. What the founder can try today

| Who           | Where                            | What to try                                                                                  |
| ------------- | -------------------------------- | -------------------------------------------------------------------------------------------- |
| Hub staff     | https://raftaarexpress.pk/hub    | Receive, crate and seal, manifests, sort, stock count                                        |
| Outlet / cash | https://raftaarexpress.pk/cash   | Cash desk, slip photo, day report                                                            |
| Admin         | https://raftaarexpress.pk/admin  | Network, pricing, payouts, bank, disputes, wallets, incidents, KPIs, carriers, system health |
| Seller        | https://raftaarexpress.pk/seller | Parcels, payouts with slip, "Rider now" local delivery                                       |
| Anyone        | https://raftaarexpress.pk/status | Live system status                                                                           |

## 3. Gate checks

### 3.1 Corridor-day simulation — PASSED (automated, T-153)

`supabase/tests/corridor_day.test.sql`, details in `docs/runbooks/corridor-day-simulation.md`.
One Islamabad → Rawalpindi day: 40 parcels booked at the live rate card, 2 sealed crates, one
locked manifest, received at RWP, 32 sent out, 28 delivered by code (offline sync), 4 failed.

| Gate condition             | Result                                                                           |
| -------------------------- | -------------------------------------------------------------------------------- |
| Zero cash variance         | Rider held exactly Rs 39,000 (COD delivered), handed in all; day closed BALANCED |
| Every parcel accounted for | Blind count 12 of 12, nothing missing or extra; all 40 in a known state          |
| Proof of delivery          | All 28 delivered have method, photo and time                                     |
| Money ties out             | Every journal balances; payout = ledger amount owed for the 28 delivered parcels |

Found and fixed: the evening count reported parcels back from failed attempts as "extra".

### 3.2 Load test — PASSED (T-151)

`docs/runbooks/load-test.md`. A year of data at 10x the assumed pilot peak (300,000 parcels),
50 requests a second for 60 s. Budget: database p95 ≤ 150 ms (half of the 300 ms API budget).

| Scenario      | p95                                  |
| ------------- | ------------------------------------ |
| Tracking      | 8.4 ms                               |
| Seller list   | 4.3 ms (was 128.7 ms before the fix) |
| Quote         | 2.3 ms                               |
| Seller search | 5.3 ms                               |
| Booking       | 9.3 ms                               |
| Hub list      | 19.7 ms                              |

Runs weekly in CI. Assumed peak: ~1,500 parcels a day (founder to confirm, §5).

### 3.3 Security review — PASSED with known items (T-152)

`docs/security/asvs-l2.md`: OWASP ASVS 4.0.3 Level 2, 90 requirements: 81 Pass, 5 Partial,
4 N/A, 0 Gap. Fixed in the review: HttpOnly session cookies, Content-Security-Policy and COOP
headers, one function `search_path`. Supabase security advisor (21 Dec): every finding fixed or
explained. Partial items: CSP inline scripts, staff inactivity timeout (paid plan), data
retention policy, OTP settings check, fraud scoring.

### 3.4 Monitoring — IN PLACE (T-150)

Health probe, hourly uptime check, error log, seven service checks every 5 minutes with admin
email alerts, public status page. External monitor (Better Stack) postponed: sign-up closed.

### 3.5 Live database tests repaired

The live "Database tests" had been failing on `main` since 18 Dec because two tests assumed an
empty production database. Fixed in T-151; green since.

## 4. Open items carried into Phase 3

| Item                                                                       | Owner                          |
| -------------------------------------------------------------------------- | ------------------------------ |
| T-155 carrier payables (money posting to carriers)                         | Founder decides, Claude builds |
| T-156 bilty number on manifests and tracking                               | Claude                         |
| Airplane-mode phone test from Phase 1 (condition before public launch)     | Founder / ops                  |
| External uptime monitor on `/api/health` when Better Stack sign-up reopens | Founder (10 min)               |
| Data retention policy (buyer data, photos, backups) — part of T-200        | Founder approves               |
| CSP nonces; staff inactivity timeout on a paid Supabase plan               | Claude / founder               |

## 5. Founder actions before the pilot

| #   | Action                                                                                                                | Where                                                                      |
| --- | --------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------- |
| 1   | Delete the old rate card v1 draft (v2 is live)                                                                        | https://raftaarexpress.pk/admin/pricing                                    |
| 2   | Add provincial tax rules (none set): Punjab 16%, ICT 15% (one source says 16%, confirm), KP / Sindh / Balochistan 15% | https://raftaarexpress.pk/admin/pricing                                    |
| 3   | Give two people the finance role (none today): payouts and compensation need maker and checker                        | https://raftaarexpress.pk/admin/staff                                      |
| 4   | Confirm Supabase Auth: email code expiry ≤ 10 minutes, rate limits on                                                 | https://supabase.com/dashboard/project/uurgtecyndrotvfzczkv/auth/providers |
| 5   | Confirm the pilot peak (~1,500 parcels a day) used for the load test                                                  | Reply in chat                                                              |
| 6   | Confirm KPI targets (T+1 ≥ 95%, first attempt ≥ 85%, RTO ≤ 10%, cash variance ≤ 0.5%)                                 | `docs/kpi-definitions.md`                                                  |
| 7   | Check on-demand local rates against Bykea / inDrive before switching them on                                          | https://raftaarexpress.pk/admin/pricing                                    |
| 8   | Decide: COD on on-demand local jobs (now off) and intercity return transit (ADR 0023)                                 | Reply in chat                                                              |

## 6. Phase 3 (paid pilot) starts with

T-200 staff training and Urdu SOP cards, T-201 onboarding 10–20 pilot sellers, then T-202
go-live on two corridors with WhatsApp in parallel for week 1.

## 7. Sign-off

| Check                     | Result                         | By      | Date       |
| ------------------------- | ------------------------------ | ------- | ---------- |
| Corridor-day simulation   | Passed (automated)             | Claude  | 2026-12-21 |
| Load test at 10x peak     | Passed (automated, weekly)     | Claude  | 2026-12-21 |
| Security review (ASVS L2) | Passed, items in §3.3 accepted | Founder | 2026-12-22 |
| **Phase 2 gate**          | **Approved** ("منظور فیز 2")   | Founder | 2026-12-22 |
