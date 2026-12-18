# KPI definitions (T-147)

`public.kpi_summary(from, to, node)` returns, for Pakistan days `from`..`to` (optionally one hub), the
numerator and denominator of each KPI. `/admin/kpis` shows them as tiles. Working targets live in
`packages/domain/src/kpi.ts` and are starting points for the founder to confirm.

| KPI                          | Numerator                                                                                | Denominator                                                      | Working target |
| ---------------------------- | ---------------------------------------------------------------------------------------- | ---------------------------------------------------------------- | -------------- |
| Seller payouts on time (T+1) | payouts PAID in range with `paid_at <= due_by`                                           | payouts PAID in range                                            | ≥ 95%          |
| First attempt                | door deliveries in range with `attempts = 1`                                             | parcels DELIVERED in range, not `COUNTER_OTP`                    | ≥ 85%          |
| RTO                          | parcels with an event to `RTO_INITIATED` in range                                        | parcels with an event to `DELIVERED` or `RTO_INITIATED` in range | ≤ 10%          |
| Cash variance                | sum of `abs(difference_minor)` of day closes in range                                    | sum of `expected_minor`                                          | ≤ 0.5%         |
| Hub dwell                    | median hours from entering `IN_HUB`/`DEST_HUB` to the next state, for exits in range     | —                                                                | ≤ 24 h         |
| Sync lag                     | p95 minutes of `recorded_at - occurred_at` for events sent from a phone's offline outbox | —                                                                | ≤ 15 min       |

Check any tile by hand, for example first attempt for a day:

```sql
select count(*) filter (where attempts = 1), count(*)
from parcels
where state = 'DELIVERED' and pod_method is distinct from 'COUNTER_OTP'
  and delivered_at >= '2026-12-19'::timestamp at time zone 'Asia/Karachi'
  and delivered_at <  '2026-12-20'::timestamp at time zone 'Asia/Karachi';
```
