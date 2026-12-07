# 10 Tracking and the buyer link

- **Tasks / PRs:** T-034 (public tracking), buyer link (T-090 series), T-118 (#91 language pill)
- **Decisions:** ADR on buyer data minimisation (see `docs/adr`), BR on COD
- **Who:** anyone with a tracking number; the buyer who received the link by email
- **Status:** Live at `/track` and `/c/[token]`

## What it does

Anyone can track a parcel by its tracking number and see only the stage and city names. The
buyer gets a private link by email (online-seller parcels only) to confirm the address, drop a
map pin and landmark before the rider leaves, or cancel before dispatch.

## Screens

| Route          | File                              | Who                 |
| -------------- | --------------------------------- | ------------------- |
| `/track?awb=…` | `apps/web/app/track/page.tsx`     | Anyone              |
| `/c/[token]`   | `apps/web/app/c/[token]/page.tsx` | Buyer with the link |

## Database

| Function             | Notes                                                                                         |
| -------------------- | --------------------------------------------------------------------------------------------- |
| `track_parcel`       | Check digit verified first; returns only state, city names and timeline, no names or phones   |
| `buyer_link_view`    | Token (32 chars) via keyed hash, 21-day expiry; only this parcel                              |
| `buyer_link_confirm` | Before out-for-delivery; pin all-or-nothing, accuracy ≤ 200 m, landmark, max 20 changes       |
| `buyer_link_cancel`  | Only BOOKED / CONFIRMED / PICKUP_FAILED → CANCELLED; reason from a fixed list; seller emailed |

## Flow

```mermaid
flowchart TD
  A[Seller books parcel with buyer email] --> B[Email to buyer: private link /c/token]
  B --> C[/c/token: shop, address, COD amount, stage/]
  C --> D{Buyer action}
  D -- confirm --> E[buyer_link_confirm: pin + landmark<br/>rider sees it]
  D -- cancel before dispatch --> F[buyer_link_cancel -> CANCELLED<br/>seller emailed]
  D -- nothing --> G[Normal delivery]
  H[Anyone with AWB] --> I[/track: check digit -> stage + cities only/]
```

## When things go wrong

| Situation                           | What happens                                                     |
| ----------------------------------- | ---------------------------------------------------------------- |
| Mistyped tracking number            | Check digit fails before any lookup                              |
| Link older than 21 days or guessed  | Not found; nothing about the parcel is shown                     |
| Cancel after the rider left         | Refused (only before dispatch)                                   |
| Pin far from the address / poor GPS | Accuracy over 200 m refused; landmark still accepted             |
| Too many edits                      | Max 20 changes per parcel                                        |
| No internet                         | Page shows nothing new until online; nothing is changed half-way |

## KPIs

Tracking lookups per parcel; share of buyers who confirm before dispatch; cancellations before
dispatch (saved return trips); first-attempt delivery rate for confirmed vs not confirmed.

## Tests

`supabase/tests/buyer_link*.test.sql`, `track_parcel` tests; `apps/web` tracking unit tests.

## Where to change what

What the public sees → `track_parcel` (keep minimal: privacy). Link expiry, pin accuracy → buyer
link functions. Wording → the page files.
