# ADR 0033: Income tax withheld on COD for e-commerce sellers

Status: Accepted (founder decision, 22 Dec 2026: "the official 2 and 4")

## Context

Since the Finance Act 2025 (continued for Tax Year 2027 by the Finance Act 2026), a courier that
collects cash on delivery for digitally ordered goods must deduct income tax from the seller's
COD before paying the seller and deposit it with FBR: 2% for sellers on the Active Taxpayers List
(ATL), 4% for others (Income Tax Ordinance s.6A, S.R.O. 1429(I)/2025). The rate is set by law;
Raftaar cannot charge less. Our own COD fee is separate and stays ours to set.

## Decision

- `withholding_rules` holds the official rates with a source link and dates; no rate in code.
- At delivery of a COD parcel booked by a seller (portal, API, marketplace), the rate for the
  seller's ATL status is applied to the COD amount and stored in `cod_withholdings`; the journal
  is Dr SELLER_PAYABLE, Cr WHT_PAYABLE. Counter walk-ins are not withheld.
- `sellers.atl_status` starts UNKNOWN and is charged as not active (4%) until finance checks the
  seller on FBR's ATL and records the NTN (`set_seller_tax_status`, audited, 2FA).
- `private.parcel_seller_net` subtracts the tax withheld, so payouts and the seller's COD page
  show the net automatically.
- `/admin/withholding` shows the statement by seller and rate for any period (for the quarterly
  statement to FBR) and the amount still to deposit.

## Not yet

- Recording each deposit with FBR (CPR number) against `WHT_PAYABLE`.
- The separate 2% sales-tax withholding on digitally ordered goods that some sources mention:
  needs the tax adviser's confirmation before it is added as a second rule.
- The Product Specification Pack (outside the repo) needs this rule added: the founder updates it.
