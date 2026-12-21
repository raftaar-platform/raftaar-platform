# Runbook: load test (T-151)

## What "10x peak" means here

Assumed pilot peak (2 corridors, 10-20 sellers, up to ~1,500 parcels a day): about **5 database
requests a second** in the busiest hour (tracking views, seller pages, quotes, bookings, hub
screens). 10x = **50 requests a second**. Change `RATE` if the founder sets a different peak.

Data volume: a year at that scale — 300,000 parcels, 1.2 million tracking events, 300,000 emails,
200 sellers.

## Budget

API p95 under 300 ms. The database gets **150 ms** of that; the rest covers Cloudflare, the app
and the network. The test fails if any scenario's p95 is over 150 ms.

## How it runs

`.github/workflows/load-test.yml` (weekly, on demand, and on PRs that change the load files):

1. Starts a throwaway local Supabase with every migration.
2. `supabase/load/seed.sql` loads the data (≈ 15 s).
3. `scripts/load-test.sh` runs mixed traffic for 60 s at 50/s with 20 clients:
   tracking 40%, seller list 20%, quote 15%, seller search 10%, booking 10%, hub list 5%.
4. Prints p50/p95/p99 per scenario to the job summary, times the 5-minute health checks, and
   shows the seller-list query plan.

It refuses to run against anything but a local database. Never point it at production.

## Results (21 Dec 2026)

| Scenario      | p95 before | p95 after |
| ------------- | ---------- | --------- |
| track         | 10.5 ms    | 8.4 ms    |
| seller_list   | 128.7 ms   | 4.3 ms    |
| quote         | 8.8 ms     | 2.3 ms    |
| seller_search | 131.3 ms   | 5.3 ms    |
| book          | 16.1 ms    | 9.3 ms    |
| hub_list      | 46.4 ms    | 19.7 ms   |

Health checks (`slo_checks`, `system_status`): ~15-25 ms each on the full data.

## Fix made

The seller parcel list relied on the access policy alone. The policy is an OR of seller, hub
and rider rules, so the database checked every parcel (sequential scan, ~130 ms at a year of
data and growing). `/seller/parcels` now also filters by the user's own sellers, so the seller
index is used (1,501 rows read instead of 300,000). Rule for new screens: always filter by the
seller, node or rider explicitly; never rely on the policy to narrow a big table.
