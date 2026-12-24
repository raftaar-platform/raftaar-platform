# 01 Send a parcel from home (no account)

- **Tasks / PRs:** T-122 (#106)
- **Decisions:** ADR 0014 (home pickup, pay at pickup, no COD), ADR 0012 (walk-in price, counter payment)
- **Who:** anyone with an email; counter agent / hub staff take the fee; hub scans in
- **Status:** Live at `/send`

## What it does

A person books a doorstep pickup with only an email code (no password, no seller account). They
see the walk-in price before booking and pay the rider at pickup (cash, JazzCash, Easypaisa). The
fee is recorded at the hub or counter, and only then can the parcel enter the hub.

## Screens

| Route                            | File                                                                                 | Who                       |
| -------------------------------- | ------------------------------------------------------------------------------------ | ------------------------- |
| `/send`                          | `apps/web/app/send/page.tsx`, `components/send/SendForm.tsx`, `app/send/actions.ts`  | Customer                  |
| `/send/bookings`                 | `apps/web/app/send/bookings/page.tsx`                                                | Customer (own bookings)   |
| `/counter` "Home pickup fee" box | `components/counter/CounterFee.tsx`, `app/counter/actions.ts` (`collectCustomerFee`) | Counter agent / hub staff |
| `/counter/receipt/[awb]`         | existing counter receipt                                                             | Counter                   |
| `/hub` scan in                   | existing hub desk; error text `FEE_NOT_PAID` in `lib/hub/hub-text.ts`                | Hub staff                 |

Helpers and wording: `lib/public/customer-pickup.ts`, `lib/public/customer-pickup-text.ts`, `lib/public/customer-fee.ts`.

## Database

| Function / table                 | Migration                                    | Notes                                                     |
| -------------------------------- | -------------------------------------------- | --------------------------------------------------------- |
| `booking_channel = customer_web` | `20261207061706_customer_pickup_channel.sql` | New channel                                               |
| `customer_book_pickup`           | `20261207061827_customer_book_pickup.sql`    | Parcel under the walk-in account + pickup request + email |
| `my_customer_bookings`           | same                                         | Customer's last 180 days                                  |
| `collect_customer_fee`           | `20261207082010_customer_pickup_fee.sql`     | Posts like a counter payment; one payment per parcel      |
| `hub_receive` (guard)            | same                                         | Refuses unpaid home-pickup parcels with `FEE_NOT_PAID`    |
| `quote_price`                    | pricing                                      | Walk-in tier for a non-seller                             |

## Flow

```mermaid
flowchart TD
  A[Customer opens /send] --> B{Signed in?}
  B -- no --> C[Name + email] --> D[6-digit code by email] --> E[/send form/]
  B -- yes --> E
  E --> F[Pickup address, receiver, weight, day + slot]
  F --> G[Live price: walk-in tier, no COD]
  G --> H[Book pickup<br/>customer_book_pickup]
  H --> I[Parcel BOOKED + pickup RXP-...<br/>email in Urdu + English]
  I --> J[Rider collects parcel + fee at the door]
  J --> K[Rider hands cash or wallet ID at hub / counter]
  K --> L[Staff: Home pickup fee box<br/>collect_customer_fee]
  L --> M[Receipt + ledger: cash or bank / delivery revenue]
  M --> N[Hub scan in: hub_receive -> IN_HUB]
  K -. fee not recorded .-> X[Hub scan refused: FEE_NOT_PAID]
  N --> O[Normal network: transit, delivery]
```

## States

Parcel: `BOOKED` (not paid) → fee recorded (`prepaid_at_counter = true`) → `IN_HUB` → normal flow.
Pickup request: `REQUESTED` → `SCHEDULED` → `COLLECTED` (admin).

## When things go wrong

| Situation                                   | What happens                                                                    |
| ------------------------------------------- | ------------------------------------------------------------------------------- |
| Double tap / retry on Book                  | Same booking key → same parcel, `repeat: true`                                  |
| Someone reuses another person's booking key | Refused (`BOOKING_KEY_REQUIRED`)                                                |
| Spam                                        | Max 3 open bookings per person (`TOO_MANY_OPEN_BOOKINGS`)                       |
| Same-day after 12:00 PKT                    | `SAME_DAY_CUTOFF`; form offers tomorrow onwards                                 |
| Double tap on fee                           | Same receipt (`repeat: true`), money taken once                                 |
| Fee recorded at another outlet              | `ALREADY_PAID`                                                                  |
| Wallet ID reused                            | Unique wallet reference refuses it                                              |
| Customer tries to mark own fee paid         | Only staff of that node can call `collect_customer_fee`                         |
| No internet on the customer's phone         | Nothing is saved until the server answers; the booking key makes the retry safe |

## KPIs

Bookings per day; booking → pickup rate; share paid by wallet vs cash; time from booking to
`IN_HUB`; parcels blocked by `FEE_NOT_PAID` (should be ~0).

## Tests

`supabase/tests/customer_pickup.test.sql`, `customer_pickup_fee.test.sql`, `customer_pickup_e2e.test.sql`
(3 full runs); `apps/web/lib/public/customer-pickup.test.ts`, `customer-fee.test.ts`.

## Where to change what

Price → pricing rule set (admin), not code. Pickup slots / cutoff → `customer_book_pickup` +
`lib/public/customer-pickup.ts` (`pickupDates`). Wording → `lib/public/customer-pickup-text.ts`. Fee posting →
`collect_customer_fee` (money rule: needs a founder decision).
