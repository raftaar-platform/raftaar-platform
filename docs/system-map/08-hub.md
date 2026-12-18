# 08 Hub: receive, sort, dispatch, delivery board

- **Tasks / PRs:** T-118 (receive and dispatch), T-064 (needs-a-call), T-065 (retry dates)
- **Decisions:** ADR 0018 (no dispatch to a rider with old COD or over the cash limit), ADR 0020
- **Who:** Hub staff, hub manager
- **Status:** Live

## What it does

The hub scans parcels in, sees what is ready to go out by area, and hands a run to a rider.
The board also shows parcels that need a phone call and riders' cash. Dispatch emails each buyer
their delivery code.

## Screens

| Route  | File                                             | Who                    |
| ------ | ------------------------------------------------ | ---------------------- |
| `/hub` | `app/hub/{page,actions}.tsx`, `components/hub/*` | Hub staff, hub manager |

## Database

| Function / table        | Migration                                 | Notes                                               |
| ----------------------- | ----------------------------------------- | --------------------------------------------------- |
| `my_hub_nodes`          | `20261202121402_hub_receive_dispatch.sql` | Hubs the staff member works at                      |
| `hub_receive`           | same                                      | Scan in: parcel → IN_HUB                            |
| `hub_board`             | same (+ later migrations)                 | Ready, out, retry dates, needs a call, riders' cash |
| `dispatch_for_delivery` | same (+ ADR 0018/0019/0020 migrations)    | Rider checks, cash lock, emails delivery codes      |
| `record_hub_call`       | `20261202122007_rider_delivery_pod.sql`   | Proof when the buyer confirms by phone              |

## Flow

```mermaid
flowchart TD
  A[Parcel arrives<br/>from pickup or counter] --> B[hub_receive scan]
  B --> C[IN_HUB on the board]
  C --> D{Rider can take it?}
  D -- old COD / over Rs 30,000 / over freelance limit --> E[Refused: hand in cash first]
  D -- yes --> F[dispatch_for_delivery]
  F --> G[OUT_FOR_DELIVERY<br/>code emailed to buyer]
  G --> H[Rider app: map 09]
  H -- failed attempt --> C
  H -- wrong code offline --> I[Needs a call]
  I --> J[record_hub_call] --> H
```

## When things go wrong

| Situation          | What happens                                                     |
| ------------------ | ---------------------------------------------------------------- |
| No internet        | Scan shows an error; scanning again is safe                      |
| Double scan        | Already IN_HUB: no change                                        |
| Wrong person tries | Only staff of that hub (role check)                              |
| Rider holds cash   | Dispatch refused with the reason (RIDER_COD_NOT_SETTLED / LIMIT) |

## KPIs

Parcels received and dispatched per day; time in hub; first-attempt delivery rate; needs-a-call count.

## Tests

`supabase/tests/hub_receive_dispatch.test.sql`, `phase1_fifty_parcels.test.sql`.

## Sort by zone and rider room (T-135, FL-14)

```mermaid
flowchart LR
  A[Parcels ready at hub] -->|zoneFor: address keywords| B[Grouped by delivery area]
  C[hub_rider_room] -->|riderRoom| D[Cash and parcel room per rider]
  B --> E[Fill run for chosen rider]
  D --> E
  E -->|planRun: fits room, max 100| F[Parcels ticked]
  F -->|dispatch_to_rider checks again| G[OUT_FOR_DELIVERY]
```

Areas are set up at `/hub/zones` by the hub manager. Parcels with no matching word go under "Other areas". A rider whose cash is locked or overdue gets nothing ("settle cash first"). Tests: `packages/domain/test/sort-plan.test.ts`, `supabase/tests/delivery_zones.test.sql`.

## Returns to seller (T-136, FL-17, ADR 0023)

```mermaid
flowchart LR
  A[Parcel at hub or failed 3 times] -->|start_return + reason| B[RTO_INITIATED, 48 h clock]
  B -->|batch_returns per seller| C[Return batch RT-…]
  C -->|hand_over_return_batch, receiver name| D[RTO_DELIVERED]
  B -.->|12 h left: amber, late: red| E[Hub returns screen]
```

Screen: `/hub/returns`. Tests: `packages/domain/test/rto.test.ts`, `supabase/tests/returns_rto.test.sql`.

## Daily blind stock count and day close (T-137, FL-32)

```mermaid
flowchart LR
  A[Staff: start today's count] --> B[Scan every shelf parcel]
  B -->|scan_stock returns only own total| B
  B --> C[Hub manager: close the day]
  C -->|close_stock_count| D{Same as system?}
  D -->|yes| E[Closed: matches]
  D -->|no| F[Note required, missing and extra stored]
```

Screen: `/hub/count`. Tests: `packages/domain/test/stock-count.test.ts`, `supabase/tests/stock_count.test.sql`.

## Counter collection (T-138, ADR 0024)

`/hub/collect`: staff send the collection code (email + buyer link), then hand over with the
code, the receiver's name and a photo. COD collected here goes to the hub's cash, not a rider's.

## Network admin (T-144)

`/admin/network`: admins add or edit cities, hubs, gateways and outlets (outlet under its city's hub),
transport operators and corridors, and open or close them, without code. Closing is refused while
parcels or cash are still at the node.
