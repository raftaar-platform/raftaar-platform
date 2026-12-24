# 07 Counter: walk-in booking, seller drop-off, home-pickup fee

- **Tasks / PRs:** T-059 (counter shell), T-060 (walk-in), T-061 (#89 seller drop-off), T-122 (#106 fee box), T-127 (#110 partner outlets)
- **Decisions:** ADR 0012 (walk-in price and counter payment), ADR 0014, ADR 0015 / 0016 (partner commission, cash close)
- **Who:** counter agent (company or partner outlet), hub staff
- **Status:** Live at `/counter` (needs staff sign-in, two-step and a registered device)

## What it does

The counter books walk-in parcels and takes payment on the spot (cash or JazzCash / Easypaisa with
transaction ID), prints a receipt and label, receives sellers' parcels as a drop-off with one
receipt, and records home-pickup fees before the parcel enters the hub. At a partner outlet each
walk-in booking earns the partner 12% commission automatically.

## Screens

| Route                                                                         | File                                                                                                   | Who     |
| ----------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------ | ------- |
| `/counter`                                                                    | `app/counter/page.tsx`, `components/counter/CounterShell.tsx` (outlet, scanner, scale, printer checks) | Counter |
| Walk-in booking                                                               | `components/counter/CounterBooking.tsx`, `app/counter/actions.ts`, `lib/counter/counter-booking.ts`    | Counter |
| Seller drop-off                                                               | `components/counter/CounterDropoff.tsx`, `lib/counter/counter-dropoff.ts`                              | Counter |
| Home pickup fee                                                               | `components/counter/CounterFee.tsx`, `lib/public/customer-fee.ts`                                      | Counter |
| `/counter/receipt/[awb]`, `/counter/dropoff/[receipt]`, `/counter/test-label` | `app/counter/...`                                                                                      | Counter |

## Database

| Function / table                     | Notes                                                                                                                        |
| ------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------- |
| `counter_book`                       | Walk-in only, price from the walk-in tier, payment posted (Dr NODE_CASH or COMPANY_BANK / Cr DELIVERY_REVENUE + TAX_PAYABLE) |
| `counter_receipt`                    | Receipt for the node that took the payment                                                                                   |
| `counter_dropoff`, `dropoff_receipt` | 1 to 200 seller parcels in one receipt (RXD-…)                                                                               |
| `collect_customer_fee`               | Home-pickup fee (map 01)                                                                                                     |
| `counter_transactions`               | One payment per parcel; partner commission trigger (map 16)                                                                  |

## Flow

```mermaid
flowchart TD
  S[Staff signs in: email code + two-step + registered device] --> C[/counter: outlet + devices ready/]
  C --> W[Walk-in customer]
  W --> W1[Sender, receiver, city, weight -> price shown]
  W1 --> W2{Payment}
  W2 -- cash --> W3[Dr NODE_CASH]
  W2 -- JazzCash / Easypaisa + ID --> W4[Dr COMPANY_BANK]
  W3 --> W5[counter_book: parcel CONFIRMED at this counter<br/>receipt + label]
  W4 --> W5
  W5 -. partner outlet .-> W6[12% commission to PARTNER_PAYABLE]
  C --> D[Seller brings parcels]
  D --> D1[Scan AWBs -> counter_dropoff -> RXD receipt, email to seller]
  C --> F[Rider brings home-pickup parcel + fee]
  F --> F1[collect_customer_fee -> receipt; now the hub can scan it]
  W5 --> H[Parcels go to the hub]
  D1 --> H
  F1 --> H
  C --> E[End of day: count cash, close day, deposit at bank<br/>map 16]
```

## When things go wrong

| Situation                         | What happens                                                                                              |
| --------------------------------- | --------------------------------------------------------------------------------------------------------- |
| Double tap on Book                | Booking key returns the same parcel and receipt                                                           |
| Wallet transaction ID reused      | Refused (unique)                                                                                          |
| Scanner / scale / printer missing | Shell shows which device is not ready; typing the AWB still works                                         |
| Seller parcel already received    | Drop-off row shows it as already in                                                                       |
| Wrong outlet staff                | `NOT_STAFF_AT_THIS_NODE`                                                                                  |
| No internet                       | Counter needs internet today; booking waits; the key makes a retry safe. Offline counter is a future task |

## KPIs

Walk-in bookings per outlet per day; share paid by wallet; drop-off parcels per day; average time
per booking; commission per partner outlet; days closed vs open (map 16).

## Tests

`supabase/tests/counter_walk_in.test.sql`, `seller_dropoff.test.sql`, `customer_pickup_fee.test.sql`,
`partner_commission.test.sql`; unit tests in `apps/web/lib/counter-*.test.ts`.

## Where to change what

Prices → pricing rule set (admin). Payment posting → `counter_book` (money rule, founder decision).
Commission rate → ADR 0015 + `partner_rates` + `partner-terms.ts`. Wording → `lib/counter/counter-text.ts`.
