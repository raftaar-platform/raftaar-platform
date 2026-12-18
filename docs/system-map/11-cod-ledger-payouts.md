# 11 COD, ledger and seller payouts

- **Tasks / PRs:** T-022 (money core), T-032 (seller payouts), T-052 (payout account), T-109 (COD summary)
- **Decisions:** BR-02 (rider cash lock), ADR 0009 (COD limits by seller tier), ADR 0018 (same-day cash), maker-checker on every payout
- **Who:** rider (collects), hub or counter (takes cash), finance (pays), seller (sees and receives)
- **Status:** Live; the seller sees it at `/seller/payouts`

## What it does

Every rupee moves through a double-entry ledger that cannot be edited, only added to. COD that
a rider collects is his cash in hand. The hub or counter takes it the same day and banks it.
Once the cash is in, the seller's share (COD minus fee and tax) is ready for payout. Finance
drafts a payout, a second person approves it, and a different person marks it paid with a
bank transaction ID.

## Screens

| Route              | File                                      | Who              |
| ------------------ | ----------------------------------------- | ---------------- |
| `/seller/payouts`  | `apps/web/app/seller/payouts/`            | Seller           |
| `/seller/settings` | `apps/web/app/seller/settings/` (account) | Seller           |
| `/hub`             | `components/hub/HubDesk.tsx`              | Hub (takes cash) |

## Database

| Function                       | Notes                                                                                  |
| ------------------------------ | -------------------------------------------------------------------------------------- |
| `record_cash_deposit`          | Rider hands cash to hub or counter: Dr NODE_CASH / Cr RIDER_CASH                       |
| `create_seller_payout`         | Draft from parcels not yet paid, no open dispute, COD cash already deposited           |
| `approve_payout`               | DRAFT → APPROVED (finance)                                                             |
| `mark_payout_paid`             | APPROVED → PAID, not by the approver; slip, transaction ID and source account required |
| `sellers_owing_overdue`        | Sellers whose balance has been negative for more than 30 days                          |
| `set_seller_payout_account`    | IBAN or wallet; full number in Vault, last 4 kept; a change pauses payouts             |
| `approve_seller_payout_change` | Admin clears the pause after checking the change                                       |
| `my_cod_summary`               | Seller view: owed, ready, in payout, paid; same rules as payouts                       |

## Flow

```mermaid
flowchart TD
  A[Rider delivers COD parcel] --> B[COD to RIDER_CASH<br/>fee and tax posted]
  B --> C[Same day: record_cash_deposit<br/>Dr NODE_CASH / Cr RIDER_CASH]
  C --> D[close_cash_day + record_bank_deposit<br/>cash to COMPANY_BANK]
  D --> E[Seller share ready<br/>SELLER_PAYABLE]
  E --> F[create_seller_payout: DRAFT]
  F --> G[approve_payout: 2nd person]
  G --> H[mark_payout_paid: 3rd person<br/>bank transaction ID]
  H --> I[Seller sees PAID with transaction ID]
  S[Seller changes bank account] --> P[Payouts paused] --> Q[approve_seller_payout_change] --> F
```

## When things go wrong

| Situation                            | What happens                                                |
| ------------------------------------ | ----------------------------------------------------------- |
| Rider keeps COD overnight            | No new run (ADR 0018); cash not banked = not paid to seller |
| Open complaint on a parcel           | That parcel stays out of payouts until resolved             |
| Seller changes bank account          | Payouts paused until an admin approves the change           |
| Same person tries to approve and pay | Refused (maker-checker)                                     |
| Seller owes more than he is owed     | Listed in `sellers_owing_overdue` after 30 days             |
| Double tap on pay                    | Repeat safe: one payment only                               |

## KPIs

COD banked the same day (target 100%); days from delivery to seller payout; payouts paid on
time; open COD shortages; sellers overdue.

## Tests

`money_core.test.sql`, `cod_fee_tax_posting.test.sql`, `seller_payouts.test.sql`,
`seller_cod_summary.test.sql`; domain money tests.

## Where to change what

Payout rules → `create_seller_payout` (founder decision for any money rule). Fee and tax →
`cod_fee_tax_posting`. Wording → seller payout page texts.

## Bank and Raast matching (T-139, ADR 0025)

`/cash`: a deposit needs the slip number and a slip photo. `/admin/bank`: finance pastes the
bank or Raast statement; slip number + same amount matches automatically, the rest by hand with
a note. The same page lists late deposits, open shorts and nodes that did not close yesterday.

## Morning payout queue (T-140, ADR 0026)

06:00 PKT: drafts for every seller with money due. `/admin/payouts`: approve, then a second
finance person pays with transaction ID, source account last 4 and slip photo. `/seller/payouts`
shows each payout with its proof and the seller gets an email.

## Rider wallet overrides (T-142, ADR 0028)

`/admin/wallets` (finance, admins, hub managers): riders near the cash limit. Hub manager asks for
an unlock until midnight (up to Rs 40,000, twice in 7 days), another person approves. Finance can
lock a rider at once; releasing needs two people.

## Outlet day report and partner settlement screens (T-143 step 6)

`/cash/report`: one day's cash at a hub or outlet, receipts checked against the books. `/admin/settlements`:
partner commission owed, shortages to recover, monthly statements (maker, approver and payer are three
different finance people). COD hand-over at a partner outlet now earns its Rs 20.
