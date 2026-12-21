# Corridor-day simulation (T-153)

`supabase/tests/corridor_day.test.sql` runs one full Islamabad → Rawalpindi day on every
database change (fresh database in CI) and on the live database after each merge (rolled back).

| Step | What happens                                                                                      | Check                                                                                                                                 |
| ---- | ------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------- |
| 1    | Seller books 40 parcels (30 COD Rs 1,500, 10 prepaid) at the live rate card                       | 40 inter-city parcels at Rs 220                                                                                                       |
| 2    | ISB hub packs 2 crates of 20, seals them, locks one manifest                                      | 40 IN_TRANSIT                                                                                                                         |
| 3    | RWP hub receives both crates with the seal numbers                                                | Seals intact, full count, manifest ARRIVED, no exceptions                                                                             |
| 4    | 32 go out with one rider; 28 delivered with the emailed code (offline sync), 4 buyers unreachable | Rider holds exactly the COD of delivered parcels (Rs 39,000)                                                                          |
| 5    | Rider hands in all cash; hub manager closes the cash day                                          | Rider holds 0; day BALANCED (zero variance)                                                                                           |
| 6    | Evening blind stock count at RWP                                                                  | 12 expected = 12 counted, nothing missing or extra; every parcel in DELIVERED, ATTEMPT_FAILED or DEST_HUB; proof of delivery complete |
| 7    | Finance drafts the seller payout                                                                  | Every journal balances; 28 lines, delivered only; payout = what the ledger owes for those parcels; fees taken                         |

## Found and fixed

The evening stock count did not expect parcels whose delivery failed that day, although the
rider brings them back to the hub. They were reported as "extra" and the manager had to write a
note every day. `close_stock_count` now expects `ATTEMPT_FAILED` parcels at the hub too.

## Not yet in the day

Carrier payment for the bus or truck (T-155, needs a founder decision on money posting) and
pickup runs (proven in `rider_pickup_runs.test.sql`).
