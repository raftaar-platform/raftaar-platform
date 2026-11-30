# Design note: seller payout calculator (T-032)

- Status: **Accepted.** Question 1 decided 30 Nov 2026; questions 2–6 approved by the founder on 30 Nov 2026 ("وہ منظور ہیں", follow TCS, Leopards and PostEx; adjust later as needed). Implemented in migration `seller_payouts` and `packages/domain/src/payout.ts`.
- Author: Claude, 30 Nov 2026.

## What the database already does

| Piece                                                                                                                             | Where                                                               |
| --------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------- |
| Double-entry ledger; every journal must balance                                                                                   | `money_core`: `journals`, `ledger_entries`, `post_journal()`        |
| On delivery: COD moves from the rider's cash to the seller's payable; the delivery fee moves from the seller's payable to revenue | `parcels_post_delivery()` trigger                                   |
| Payout records with maker-checker (draft, approved, paid) and proof (bank transaction ID, slip, source account last 4)            | `payouts`, `payout_items`, `approve_payout()`, `mark_payout_paid()` |
| A parcel can be paid out only once                                                                                                | unique index on `payout_items.parcel_id`                            |
| Open disputes hold the parcel's payout                                                                                            | `payout_items_dispute_guard`, `payouts_dispute_guard`               |
| Target 24 hours, maximum 48 hours                                                                                                 | `money_settings.payout_target_hours / payout_max_hours`             |

## What is missing (cannot be mirrored, needs decisions)

1. **Which charges are deducted.** At delivery only `delivery_fee_minor` is deducted. The quote also calculates the **COD fee**, **insurance** and **tax** (`price_breakdown`), but they are never posted to the ledger. Today a seller would be paid too much.
2. **When money becomes payable.** On delivery, or only after the rider deposits the cash at the hub (safer)?
3. **Returned parcels (RTO).** Is a return fee charged, and how much (full delivery fee, half, or a flat amount)? TCS and Leopards both charge for returns.
4. **Negative balance.** If a seller's fees are more than the COD collected (prepaid parcels, returns), is the shortfall carried forward to the next payout, or invoiced?
5. **Other holds.** Besides disputes: hold new sellers for their first N days, or by risk tier (T-052)?
6. **Minimum payout.** Pay any amount, or only above a minimum (for example Rs 500) to save bank charges?

## Founder decisions

- **30 Nov 2026, question 1:** the COD fee stays at the market rate (1%, minimum Rs 50, admin-editable through the rate card), and **the COD fee and tax are deducted from the seller**. Implemented in a separate PR (posting at delivery).

## Proposal (for approval or change)

| Question           | Proposal                                                                                                                              |
| ------------------ | ------------------------------------------------------------------------------------------------------------------------------------- |
| 1 Charges          | Deduct the **full booked total** (delivery + COD fee + insurance + tax). Tax goes to a `TAX_PAYABLE` account, the COD fee to revenue. |
| 2 Payable from     | When the rider's cash for that parcel is **deposited** at the hub. Payout due 24 hours later, at most 48.                             |
| 3 Returns          | Return fee = **delivery fee of the original booking**, charged when the parcel reaches the seller (configurable per rule set).        |
| 4 Negative balance | **Carry forward** and deduct from the next payout; after 30 days, raise an invoice.                                                   |
| 5 Holds            | Disputes (built), plus first **7 days** for new sellers in the high-risk tier.                                                        |
| 6 Minimum          | **Rs 500**; smaller balances roll into the next payout.                                                                               |

Once approved: a migration posting the missing lines, `payout.ts` in `packages/domain` with hand-calculated examples to the paisa, an SQL-parity test, and the payout batch function.

## Market comparison (30 Nov 2026)

| Courier     | COD payout to the seller                                   |
| ----------- | ---------------------------------------------------------- |
| TCS         | commonly 7–14 working days (retail)                        |
| Leopards    | within a week (retail COD)                                 |
| PostEx      | 24–48 hours, or upfront for a financing fee                |
| **Raftaar** | **24 hours after the rider deposits the cash, 48 at most** |

Sources: trackmyorder.pk, anoc.pk and tcstrack.com comparisons (2026). Our cycle is with the fastest in the market without lending money upfront.

## Implementation notes

- "Payable after deposit" clears a rider's COD parcels in delivery order against the total that rider has deposited.
- The new-seller hold uses `sellers.payout_hold_until`; risk tiers (T-052) will set it. Finance can set it by hand until then.
- Overdue debts (more than 30 days) are listed by `sellers_owing_overdue()`; invoices are sent by finance.
- Open question for later: whether tax applies to the return fee (not charged today).
