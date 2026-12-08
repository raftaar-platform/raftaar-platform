# Phase 1 review pack (T-071, gate)

Date: 2026-12-08 · Prepared by: Claude (lead developer) · Sign-off: founder

Phase 1 is "sellers, riders, counters": sign-in, seller onboarding and booking, counters,
the rider app (pickups, delivery, cash), the hub desk, tracking, notifications and the cash
rules. This pack says what is done, what proves it, what is still open and what the founder
has to decide before Phase 2 (finance settlement page, deposit refunds) starts.

## 1. Status at a glance

|                               | Count                                                                                                                                                          |
| ----------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Phase 1 tasks                 | 57                                                                                                                                                             |
| Done (merged to `main`)       | 55 (T-065 and T-067 code merged; T-067 waits on the rider test below)                                                                                          |
| Needs the founder             | T-067 rider test (T-103 done on the free plan, ADR 0021)                                                                                                       |
| This pack                     | T-071                                                                                                                                                          |
| Open pull requests            | Only this pack                                                                                                                                                 |
| Decisions recorded this phase | ADR 0009 – 0020 (KYC, 2FA, counter payments, events, home pickup, partner pay, cash close, courier cash, deposits and freelance limits, offline delivery code) |

## 2. What the founder can try today

| Who          | Where                                 | What to try                                                |
| ------------ | ------------------------------------- | ---------------------------------------------------------- |
| Customer     | https://raftaarexpress.pk/send        | Send a parcel from home                                    |
| Anyone       | https://raftaarexpress.pk/track       | Track a parcel                                             |
| Seller       | https://raftaarexpress.pk/join        | Apply, book, labels, COD and payouts                       |
| Rider        | https://raftaarexpress.pk/join/rider  | Apply; then `/rider`: wallet, pickups, delivery run, voice |
| Outlet / hub | https://raftaarexpress.pk/join/outlet | Counter booking, cash desk, hub desk                       |

## 3. Gate checks

### 3.1 50-parcel internal test — PASSED (automated)

`supabase/tests/phase1_fifty_parcels.test.sql` runs 50 parcels through one hub and one
rider on the live schema (inside a transaction that always rolls back):

| Step                                      | Result                                                                                               |
| ----------------------------------------- | ---------------------------------------------------------------------------------------------------- |
| 50 parcels booked, received, dispatched   | 50 out for delivery, 50 delivery codes emailed                                                       |
| 40 delivered without signal, synced later | 40 applied; 3 wrong codes reported as conflicts                                                      |
| 7 failed attempts (buyer unreachable)     | All 7 left the run; none stuck "out"                                                                 |
| 3 wrong codes                             | Hub board "needs a call" = 3 → calls → cleared → rider finished with HUB_CALL                        |
| Proof of delivery                         | 43 delivered: 40 by code, 3 by hub call; every one has method, time, photo                           |
| Money                                     | Rider cash in hand = Rs 52,500 = COD of the 35 COD parcels delivered; every journal balances to zero |
| Cash rule (BR-02)                         | Rider is above the Rs 30,000 lock → no new COD run until he hands in cash                            |

It also runs in CI on every pull request with the other 54 database tests.

### 3.2 Airplane-mode test — TO DO on a real phone (15 minutes)

Code paths are tested automatically (outbox, offline delivery, sync conflicts). The gate
asks for one real-phone run:

1. Sign in at `/rider` with a test rider on a phone; tap **🔊** to turn voice on.
2. Hub dispatches 3 test parcels to that rider; buyers' test inboxes receive the codes.
3. Turn on **airplane mode**. Deliver parcel 1 with the right code and a photo; parcel 2
   with a wrong code; mark parcel 3 failed (buyer unreachable).
4. Check: the app says "saved on this phone"; the wallet adds parcel 1's COD.
5. Turn airplane mode off. Within a minute: parcel 1 delivered, parcel 3 failed, parcel 2
   "needs a call" on the hub desk. Hub calls; rider finishes parcel 2.
6. Write the result (pass/fail, phone model, Android version) in §6.

### 3.3 Security checks — PASSED with known items

Supabase security advisor, run 8 Dec 2026:

| Finding                                  | Count | Status                                                                                                                |
| ---------------------------------------- | ----- | --------------------------------------------------------------------------------------------------------------------- |
| Tables with row security but no policies | 16    | All in schema `legacy` (old data, not reachable by the app). Accepted; drop in Phase 2 clean-up.                      |
| Functions callable without sign-in       | 5     | Intended public ones only: tracking (rate limited), buyer confirm/cancel/view link (secret link token), health check. |
| Functions callable by signed-in users    | 109   | By design: every one is SECURITY DEFINER with `search_path=''` and checks the caller's role inside (rpc-register.md). |
| `pg_net` extension in `public`           | 1     | Known (outgoing email). Move to its own schema in the Phase 2 clean-up.                                               |
| Leaked-password protection off           | 1     | Not used: sign-in is by email code, no passwords.                                                                     |
| Internal tables with `reg*` columns      | 4     | Event queue internals; no upgrade blocker today. Re-check before a Postgres major upgrade.                            |

Also in place: secret scan (gitleaks) on every PR, staff two-step sign-in (ADR 0011),
device binding for riders and counters, photos in private buckets, threat model in
`docs/security/`.

## 4. Open items carried into Phase 2

| Item                                                                                         | Owner                             |
| -------------------------------------------------------------------------------------------- | --------------------------------- |
| T-067: usability test with 3 riders on their own phones (also covers the T-066 device check) | Founder arranges, Claude supports |
| Product Specification Pack BR-01 update for offline delivery (ADR 0020)                      | Founder approves wording          |
| Airplane-mode run (§3.2)                                                                     | Founder / ops                     |
| Signed-in screens were tested by code, not yet clicked through by a person                   | Ops during the rider test         |

## 5. Phase 2 starts with

T-143 finance settlement page, deposit refunds, and the `legacy` schema clean-up — paused
until this gate is signed.

## 6. Sign-off

| Check                   | Result                                                                                                              | By                | Date       |
| ----------------------- | ------------------------------------------------------------------------------------------------------------------- | ----------------- | ---------- |
| 50-parcel internal test | Passed (automated)                                                                                                  | Claude            | 2026-12-08 |
| Airplane-mode test      |                                                                                                                     |                   |            |
| Security checks         | Passed, items in §3.3 accepted                                                                                      |                   |            |
| **Phase 1 gate**        | Approved to move to Phase 2, with one condition: the airplane-mode phone test (§3.2) must pass before public launch | Founder (in chat) | 2026-12-08 |

Founder feedback from his own phone check (8 Dec): photo buttons opened only the gallery (fixed in T-162: camera or gallery on every photo field); some Urdu text sits uneven (being fixed). Phase 2 follows the task sheet order, step by step.
