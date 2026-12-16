# ADR 0026: Morning payout queue and payout proof for sellers

Date: 16 Dec 2026 · Status: accepted · Task: T-140 (FL-20)

## Context

Payout rules were approved on 30 Nov 2026 (T-032): money is payable once the rider's cash is
deposited, minimum Rs 500, holds respected, target 24 hours. Drafts had to be made by hand and
sellers could not see proof of payment.

## Decision

- Every day at 06:00 Pakistan time (01:00 UTC, pg_cron job `payout-queue`) a draft is made for
  each active seller with money due and no open draft or approved payout. Same rules as before;
  `create_seller_payout` and the queue share one function.
- Finance works at `/admin/payouts`: one person approves, a second person pays (maker-checker,
  unchanged) with the bank transaction ID, the last 4 of the Raftaar account used and a slip
  photo. The database refuses PAID without an uploaded slip in `payout-slips`.
- The seller sees each payout, the transaction ID, the source account (last 4 only), their own
  account (last 4) and the slip, and gets a `payout_paid` email.

No change to how payouts are calculated or posted to the ledger.
