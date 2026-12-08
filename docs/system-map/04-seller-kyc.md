# 04 Seller sign-up and KYC

- **Tasks / PRs:** T-112, T-113 (seller KYC), risk tiers
- **Decisions:** ADR 0009 (KYC), ADR 0010 (risk tiers and COD limits)
- **Who:** Online seller, admin
- **Status:** Live

## What it does

A seller signs in with an email code, fills the business profile, gives the CNIC (only the last
4 digits are kept) and uploads documents. Admin reviews and approves or rejects with a reason.
Approved sellers get a risk tier that sets their COD limit.

## Screens

| Route                | File                                       | Who    |
| -------------------- | ------------------------------------------ | ------ |
| `/join` → `/login`   | `app/join/page.tsx`, `app/login/*`         | Seller |
| `/seller/onboarding` | `app/seller/onboarding/{page,actions}.tsx` | Seller |
| `/admin/kyc`         | `app/admin/kyc/{page,actions}.tsx`         | Admin  |

## Database

| Function / table                                                   | Migration                                    | Notes                             |
| ------------------------------------------------------------------ | -------------------------------------------- | --------------------------------- |
| `save_seller_profile`, `submit_seller_cnic`, `add_seller_document` | `20261130141515_seller_kyc.sql`              | Seller only, own seller           |
| `submit_seller_kyc`                                                | same                                         | Needs profile, CNIC and documents |
| `seller_kyc_queue`, `review_seller_kyc`                            | same                                         | Admin only; reject needs a reason |
| `seller_risk_tiers`                                                | `20261130153147_seller_risk_tier_limits.sql` | COD limit per tier                |

## Flow

```mermaid
flowchart TD
  A[Seller enters email] --> B[6-digit code by email]
  B --> C[Business profile]
  C --> D[CNIC, last 4 kept]
  D --> E[Upload documents<br/>private bucket]
  E --> F[Submit for review]
  F --> G{Admin review}
  G -- approve --> H[Seller active<br/>risk tier C, COD limit]
  G -- reject + reason --> I[Seller fixes and resubmits]
  I --> F
  H --> J[Can book parcels: map 05]
```

## States

`draft → submitted → approved | rejected` (rejected can resubmit). A duplicate CNIC is flagged to the reviewer.

## When things go wrong

| Situation          | What happens                                                           |
| ------------------ | ---------------------------------------------------------------------- |
| No internet        | Form shows the error; nothing half-saved, each step saves on its own   |
| Double tap / retry | Each step overwrites the same row; submit twice = one review           |
| Wrong person tries | Functions check the seller belongs to the caller; review is admin only |
| Same CNIC twice    | Shown to the reviewer as a possible duplicate                          |

## KPIs

Applications per day; time from submit to decision (target under 24 h); approval rate; rejections by reason.

## Tests

`supabase/tests/seller_kyc.test.sql`.
