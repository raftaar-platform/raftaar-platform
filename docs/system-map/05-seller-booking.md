# 05 Seller booking (single, bulk, labels, edit and cancel)

- **Tasks / PRs:** T-114 (book), T-115 (bulk), T-117 (labels), T-120 (edit / cancel)
- **Decisions:** price is frozen at booking; COD limit by risk tier (ADR 0010)
- **Who:** Approved seller
- **Status:** Live

## What it does

An approved seller books one parcel or up to 200 from a sheet, prints labels and can edit or
cancel a parcel before pickup. Each booking carries a key, so a repeated submit never makes a
second parcel. The price is calculated and frozen when booked.

## Screens

| Route                   | File                                 | Who    |
| ----------------------- | ------------------------------------ | ------ |
| `/seller/book`          | `app/seller/book/{page,actions}.tsx` | Seller |
| `/seller/book/bulk`     | `app/seller/book/bulk/*`             | Seller |
| `/seller/labels`        | `app/seller/labels/page.tsx`         | Seller |
| `/seller/parcels/[awb]` | `app/seller/parcels/[awb]/*`         | Seller |
| `/seller/settings`      | `app/seller/settings/page.tsx`       | Seller |

## Database

| Function / table                                                                                       | Migration                                | Notes                                                  |
| ------------------------------------------------------------------------------------------------------ | ---------------------------------------- | ------------------------------------------------------ |
| `my_booking_context`                                                                                   | `20261130174436_book_parcel.sql`         | Cities, seller, limits for the form                    |
| `book_parcel`                                                                                          | same                                     | Booking key required; price frozen                     |
| `book_parcels_bulk`                                                                                    | `20261201035240_bulk_booking.sql`        | Up to 200 rows; a bad row is reported, others booked   |
| `parcel_labels`                                                                                        | `20261201035927_parcel_labels.sql`       | Labels for the seller's own parcels                    |
| `my_seller_settings`                                                                                   | `20261202113130_seller_settings.sql`     | Pickup address, defaults                               |
| `seller_parcel_history`, `seller_edit_parcel`, `seller_restore_parcel_version`, `seller_cancel_parcel` | `20261202135329_edit_cancel_booking.sql` | Versions kept; edit refused if someone else changed it |
| `activate_rule_set`                                                                                    | `20261129175116_pricing_tax.sql`         | Admin switches the active rate card                    |

## Flow

```mermaid
flowchart TD
  A[Seller opens Book] --> B[my_booking_context]
  B --> C{One or many?}
  C -- one --> D[book_parcel<br/>booking key]
  C -- sheet up to 200 --> E[book_parcels_bulk<br/>row by row]
  D --> F[Price frozen, AWB issued, BOOKED]
  E --> F
  F --> G[Print labels]
  F --> H{Before pickup}
  H -- edit --> I[New version saved<br/>old one restorable]
  H -- cancel + reason --> J[CANCELLED]
  F --> K[Pickup request: map 06]
```

## When things go wrong

| Situation           | What happens                                                       |
| ------------------- | ------------------------------------------------------------------ |
| No internet         | Nothing booked; the same booking key makes the retry safe          |
| Double tap / retry  | Same key returns the same parcel                                   |
| Wrong person tries  | `NOT_YOUR_SELLER`; seller must be approved (`SELLER_NOT_APPROVED`) |
| Two people edit     | `CHANGED_BY_SOMEONE_ELSE`; reload and edit again                   |
| Bad row in a sheet  | That row is listed with its error; the others are booked           |
| COD above the limit | Refused by the risk-tier limit                                     |

## KPIs

Parcels booked per seller per day; bulk share; edits and cancels before pickup; booking errors by type.

## Tests

`supabase/tests/booking.test.sql`, `bulk_booking.test.sql`, `edit_cancel_booking.test.sql`.
