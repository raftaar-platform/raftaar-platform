# 21 Tax withheld on COD and carrier payables

- **Tasks / PRs:** T-175 (#180), T-176 (#181), T-177 (#183), T-155 (#184)
- **Decisions:** ADR 0033 (COD withholding), ADR 0034 (carrier payables)
- **Who:** finance (two people), admin, sellers, bus and truck operators
- **Status:** Live

## What it does

At delivery of a seller's COD parcel the law's taxes are withheld (income tax 2% on the Active
Taxpayers List, 4% otherwise; sales tax 2%) and deposited with FBR under maker-checker. Bus and
truck costs are accrued when a manifest arrives (or monthly rent) and paid with two-person approval.

## Screens

| Route                         | File                                      | Who            |
| ----------------------------- | ----------------------------------------- | -------------- |
| `/admin/withholding`          | `apps/web/app/admin/withholding/page.tsx` | finance, admin |
| `/admin/carriers`             | `apps/web/app/admin/carriers/page.tsx`    | finance, admin |
| `/seller/onboarding` (step 4) | `apps/web/app/seller/onboarding/page.tsx` | seller owner   |

## Database

| Function / table                                                                                | Migration                                  | Notes                                    |
| ----------------------------------------------------------------------------------------------- | ------------------------------------------ | ---------------------------------------- |
| `withholding_rules`, `cod_withholdings`, trigger `parcels_post_withholding`                     | `*_cod_withholding_tax.sql`                | Dr SELLER_PAYABLE / Cr WHT_PAYABLE       |
| `set_seller_tax_status`, `set_my_tax_ids`, `wht_statement`                                      | same                                       | NTN, STRN, ATL                           |
| `wht_deposits`, `record_wht_deposit`, `approve_wht_deposit`                                     | `*_sales_tax_withholding_and_deposits.sql` | Dr WHT_PAYABLE / Cr COMPANY_BANK         |
| `carrier_bill_lines`, trigger `manifests_accrue_carrier`, `accrue_carrier_rent`                 | `*_carrier_payables.sql`                   | Dr LINEHAUL_EXPENSE / Cr CARRIER_PAYABLE |
| `carrier_payments`, `record_carrier_payment`, `approve_carrier_payment`, `release_carrier_line` | same                                       | Dr CARRIER_PAYABLE / Cr COMPANY_BANK     |

## Flow

```mermaid
flowchart TD
  D[COD parcel DELIVERED] --> WH{Seller on ATL?}
  WH -- yes --> IT2[Income tax 2%]
  WH -- no or unknown --> IT4[Income tax 4%]
  IT2 --> ST[Sales tax 2%]
  IT4 --> ST
  ST --> NET[Seller net COD reduced; shown per parcel]
  ST --> DEP[Finance records FBR deposit with CPR]
  DEP --> APP[Second person approves -> bank posting]
  M[Manifest ARRIVED] --> EX{Open exception?}
  EX -- yes --> HOLD[Bill line held]
  EX -- no --> ACC[Accrue carrier payable]
  RENT[1st of month: rent contracts] --> ACC
  ACC --> PAY[Record payment] --> APP2[Second person approves]
```

## When things go wrong

| Situation                         | What happens                                    |
| --------------------------------- | ----------------------------------------------- |
| Seller's ATL not checked yet      | Charged 4% until finance records NTN and ATL    |
| Deposit larger than owed          | Refused (`more_than_owed`)                      |
| Same person prepares and approves | Refused (`same_person`)                         |
| Crate seal problem on arrival     | Carrier line held until resolved, then released |

## KPIs

Tax still to deposit by period; carrier payable ageing (trucks paid in 24–48 h, buses weekly).

## Tests

`cod_withholding.test.sql`, `carrier_contracts.test.sql`, `carrier_payables.test.sql`,
domain tests for `cod-withholding.ts` and `carrier-cost.ts` in `packages/domain`.

## Where to change what

Rates: rows in `withholding_rules` (never in code). Carrier terms: `/admin/carriers` contracts.
