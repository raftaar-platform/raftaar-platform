# 06 Seller pickup requests and rider pickup jobs

- **Tasks / PRs:** T-072 (pickup dispatch engine), T-105 (pickup requests), T-108 (pickup details)
- **Decisions:** BR on pickup cut-off (same-day pickup requested before 12:00 PKT), BR-02 (rider cash lock blocks new offers)
- **Who:** seller (requests), admin (schedules), rider (accepts or counter-offers), customer (accepts a counter-offer)
- **Status:** Live: seller requests, admin gives the pickup to a rider, rider scans and the seller signs on the phone (T-063)

## What it does

A seller picks booked parcels and asks for a pickup on a date and time slot (today if asked
before 12:00, up to 7 days ahead). The pickup address and phone come from the seller profile.
The team schedules it, a rider collects it, and the parcels move on. For on-demand jobs, nearby
online riders get an offer. The first to accept wins, and in customer-offer mode a rider may
counter within a floor and a cap.

## Screens

| Route                  | File                                                                       | Who    |
| ---------------------- | -------------------------------------------------------------------------- | ------ |
| `/seller/parcels`      | `apps/web/app/seller/parcels/actions.ts`                                   | Seller |
| `/seller/settings`     | pickup address and phone                                                   | Seller |
| `/admin` (pickups)     | `components/admin/PickupQueue.tsx` (give to rider), `app/admin/actions.ts` | Admin  |
| `/rider` (pickup runs) | `components/rider/RiderPickups.tsx`, `lib/rider/rider-pickup.ts`           | Rider  |

## Database

| Function                | Notes                                                                                     |
| ----------------------- | ----------------------------------------------------------------------------------------- |
| `request_pickup`        | Own BOOKED/CONFIRMED parcels, in no other open pickup; date and slot checked; repeat safe |
| `cancel_pickup`         | Seller while REQUESTED; admin (2FA) also SCHEDULED; others get NOT_FOUND                  |
| `set_pickup_status`     | Admin (2FA): REQUESTED → SCHEDULED → COLLECTED only                                       |
| `update_pickup_details` | Address and Pakistani mobile; a phone change is flagged for the team                      |
| `rider_heartbeat`       | Rider online/offline and location, own row only                                           |
| `accept_pickup_job`     | Live offer; one conditional update so only the first accept wins                          |
| `counter_pickup_job`    | Customer-offer mode; price within floor and cap; one counter per rider                    |
| `assign_pickup_rider`   | Admin or hub staff at the rider's hub → SCHEDULED with that rider                         |
| `rider_my_pickups`      | The rider's pickups up to tomorrow, with parcels                                          |
| `rider_pickup_scan`     | Each parcel → PICKED with GPS; double scan safe                                           |
| `rider_complete_pickup` | Seller signature; unscanned → PICKUP_FAILED; pickup COLLECTED                             |
| `rider_pickup_failed`   | Seller closed / not ready …: all → PICKUP_FAILED; pickup FAILED; seller can ask again     |
| `accept_counter_offer`  | Requester accepts a COUNTERED offer before it expires                                     |

## Flow

```mermaid
flowchart TD
  A[Seller books parcels] --> B[request_pickup: date + slot]
  B --> C{Before 12:00 for today?}
  C -- no --> D[Choose tomorrow or later]
  C -- yes --> E[REQUESTED]
  D --> E
  E --> F[Admin: set_pickup_status SCHEDULED]
  F --> R[assign_pickup_rider]
  R --> S[Rider scans each parcel: PICKED]
  S --> T[Seller signs: COLLECTED<br/>unscanned → PICKUP_FAILED]
  R --> U[Seller closed / not ready: FAILED<br/>all → PICKUP_FAILED]
  U --> B
  T --> G[Parcels to hub]
  E -. seller changes mind .-> X[cancel_pickup]
  H[On-demand job] --> I[Offer to online riders<br/>rider_heartbeat]
  I --> J{Rider}
  J -- accept --> K[accept_pickup_job: first wins]
  J -- counter --> L[counter_pickup_job within floor/cap]
  L --> M[Customer: accept_counter_offer]
  M --> K
```

## When things go wrong

| Situation                           | What happens                                                                                                                     |
| ----------------------------------- | -------------------------------------------------------------------------------------------------------------------------------- |
| Two riders accept at once           | Only the first wins; the other sees the job is gone                                                                              |
| Parcel already in another pickup    | Request refused for that parcel                                                                                                  |
| Same-day request after 12:00        | Refused; pick tomorrow                                                                                                           |
| Seller changes pickup phone         | Flagged for the team to check                                                                                                    |
| Rider over the cash limit           | No new offers until cash is handed in (BR-02, ADR 0018)                                                                          |
| Seller hands over only some parcels | The rest go to PICKUP_FAILED; seller can ask again                                                                               |
| Seller closed or not ready          | Pickup FAILED with the reason; seller can ask again                                                                              |
| No internet on the rider phone      | Scans and "could not collect" are saved on the phone and sent later (`pickup_scan`, `pickup_failed`); the signature needs signal |

## KPIs

Pickups collected on the requested day; time from request to collection; cancelled pickups;
offers accepted within 2 minutes; counter-offers accepted.

## Tests

`pickup_dispatch.test.sql`, `pickup_jobs.test.sql`, `seller_pickups.test.sql`, `rider_pickup_runs.test.sql`, `rider_pickup_offline.test.sql`; web `lib/rider/rider-pickup.test.ts`.

## Where to change what

Cut-off and slots → `request_pickup`. Offer rules → the pickup dispatch engine
(`20261129145924_pickup_dispatch_engine.sql`). Wording → seller parcels page texts.
