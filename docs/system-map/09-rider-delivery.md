# 09 Rider delivery, proof of delivery, offline sync

- **Tasks / PRs:** T-111 (hub dispatch), rider delivery and POD, T-119 (repeat safety), T-145/T-146 (cash rules), T-065 (reschedule)
- **Decisions:** BR-01 (proof of delivery), BR-02 (rider cash lock), BR-05 (max 3 attempts), ADR 0018, ADR 0019
- **Who:** hub staff (hand-over), rider (deliver, fail, sync), buyer (OTP)
- **Status:** Live at `/hub` and `/rider`

## What it does

The hub hands ready parcels to a rider. The rider sees his run, delivers with a photo, GPS and an
email code (or a confirmed hub call when the buyer has no email), or records a failed attempt with
a reason. COD he collects becomes his cash in hand and must reach the hub the same day. Without
signal, the rider app saves actions on the phone and sends them when it is back online.

## Screens

| Route    | File                                                      | Who       |
| -------- | --------------------------------------------------------- | --------- |
| `/hub`   | `apps/web/app/hub/page.tsx`, `components/hub/HubDesk.tsx` | Hub staff |
| `/rider` | `apps/web/app/rider/page.tsx`, `app/rider/actions.ts`     | Rider     |

## Database

| Function                                        | Notes                                                                                                                                                                                                                                    |
| ----------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `dispatch_for_delivery`                         | Rider active here; no old COD (ADR 0018); cash lock; freelance limit and cap per parcel (0019); emails the buyer the delivery code, valid until noon tomorrow (ADR 0020)                                                                 |
| `rider_my_run`                                  | Own parcels out for delivery with buyer details and COD                                                                                                                                                                                  |
| `request_delivery_otp`                          | 6-digit email code, 10 minutes, 3 per hour, stored only as a hash                                                                                                                                                                        |
| `record_hub_call`                               | Hub calls the buyer: fallback proof when there is no email                                                                                                                                                                               |
| `rider_deliver`                                 | Photo + GPS ≤ 100 m + OTP or confirmed call → DELIVERED; COD posts to rider cash                                                                                                                                                         |
| `rider_attempt_failed`                          | Fixed reasons → ATTEMPT_FAILED, back on the hub list; max 3 attempts                                                                                                                                                                     |
| `submit_offline_events`, `apply_my_sync_events` | Offline actions stored once per client event, applied in phone order; conflicts reported. `deliver` checks the code on the server at the time of delivery (ADR 0020)                                                                     |
| `hub_board.needs_call`                          | Offline code was wrong: hub calls the buyer, then the rider finishes with HUB_CALL (ADR 0020)                                                                                                                                            |
| `rider_cash_limits`                             | Level, cash limit, parcel cap, deposit, cash in hand, COD out. Rider wallet card (T-066): warn Rs 25,000 / lock Rs 30,000, freelance limit bar, next level; last numbers kept on the phone and offline COD added when there is no signal |
| `record_cash_deposit`                           | Hub takes the rider's cash: Dr NODE_CASH / Cr RIDER_CASH                                                                                                                                                                                 |

## Flow

```mermaid
flowchart TD
  A[Parcel ready at hub] --> B{Hand to rider}
  B -- old COD / over Rs 30,000 --> X[Refused: take cash first<br/>record_cash_deposit]
  B -- freelance over limit or 11th parcel --> Y[That parcel refused<br/>give to another rider]
  B -- ok --> C[OUT_FOR_DELIVERY<br/>rider_my_run]
  C --> D{At the door}
  D -- buyer has email --> E[request_delivery_otp -> code]
  D -- no email --> F[Hub calls buyer<br/>record_hub_call]
  E --> G[rider_deliver: photo + GPS + code<br/>DELIVERED, COD to rider cash]
  F --> G
  D -- not home / refused --> H[rider_attempt_failed<br/>ATTEMPT_FAILED, back to hub list]
  H -- buyer asked for another day --> RS[Rider picks the day<br/>tomorrow to +7]
  RS --> NB[Hub cannot send before that day<br/>NOT_BEFORE]
  NB --> B
  H --> B
  G --> I[End of day: hand all cash to hub]
  I --> X2[record_cash_deposit -> node cash -> bank]
  C -. no signal .-> O[Saved on phone<br/>submit_offline_events]
  O -. back online .-> P[apply_my_sync_events]
  P -. code right .-> G
  P -. code wrong .-> NC[Hub board: needs a call<br/>record_hub_call] --> F
```

## When things go wrong

| Situation                       | What happens                                                                |
| ------------------------------- | --------------------------------------------------------------------------- |
| No internet at the door         | Actions saved on the phone and sent later; a moved parcel shows CONFLICT    |
| No internet, buyer gives code   | Photo, GPS and code saved; server checks the code when sent (ADR 0020)      |
| Offline code was wrong          | Parcel stays out; hub board lists it under needs a call                     |
| Buyer has no email              | Hub calls the buyer; a confirmed call in the last 3 hours is the proof      |
| GPS too far or weak (> 100 m)   | Delivery refused until the rider is at the address                          |
| Wrong code 5 times              | Code locked; ask for a new one (3 per hour)                                 |
| Third failed attempt            | No fourth run (BR-05); hold or return                                       |
| Buyer asks for another day      | Rider picks the day; hub cannot send before it; date shown on the hub board |
| Rider still has yesterday's COD | `RIDER_COD_NOT_SETTLED`: no new run                                         |
| New freelancer, 11th parcel     | `RIDER_PARCEL_CAP`                                                          |

## KPIs

First-attempt delivery rate; deliveries per rider per day; share with email OTP vs hub call;
failed attempts by reason; COD handed in the same day (target 100%); riders blocked for old COD.

## Tests

`hub_receive_dispatch.test.sql`, `rider_delivery*.test.sql`, `offline_delivery_code.test.sql`, `courier_cash_standards.test.sql`,
`security_deposits.test.sql`, `attempt_reschedule.test.sql`; domain `dispatch.test.ts`, `freelance-limits.test.ts`.

## Where to change what

Proof rules → `rider_deliver` (founder decision needed, BR-01). Cash rules → ADR 0018 / 0019 and
`packages/domain/src/freelance-limits.ts`. Wording → `apps/web/lib/hub/hub-text.ts` and rider texts.
