# T-017 — Audit of the existing Supabase schema

- Project: `raftaar-express` (Postgres 17, free plan)
- Audited: 2026-11-29, against TRD §3.5–3.9 and `packages/domain`
- Scope: `public` schema — 23 tables, 14 functions. **Every table has 0 rows.**

## Verdict

**Rebuild, do not patch.** The current schema was created by hand in the dashboard
(no migration history), stores money as decimals, has 9 parcel states instead of 15,
keeps bank details, CNIC and OTPs in plain text, and has no country/currency or node
model. Because no table holds data, the cheapest and safest path is to replace it with
versioned migrations in this repo (T-018 to T-027), reusing the good ideas below.

Founder approval is required before the old tables are dropped (irreversible, even
though empty).

## Findings

| #   | Severity | Finding                                                                                                                                     | Fix                                                                                          |
| --- | -------- | ------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------- |
| 1   | Critical | `rls_auto_enable()` and four `get_my_*()` helpers are `SECURITY DEFINER` and callable by the anonymous role over the public API             | Revoke `EXECUTE` from `anon`; move helpers to a private schema (hotfix migration, see below) |
| 2   | Critical | Plain-text secrets: `sellers.account_number`, `sellers.iban`, `profiles.cnic`, `parcels.otp_code`, `delivery_events.otp`                    | Bank data in Supabase Vault; CNIC encrypted; OTP stored only as a salted hash with expiry    |
| 3   | High     | No migration history — schema cannot be recreated for staging or a new country                                                              | All DDL as SQL migrations under `supabase/migrations`                                        |
| 4   | High     | Money as `numeric` in major units (`cod_amount`, `delivery_fee`, `cod_wallet_balance`, …); hard-coded defaults `230`, `30000`, `1.75`       | `bigint` minor units + `currency char(3)`; rates and limits from config tables               |
| 5   | High     | `parcel_status` enum has 9 values that do not match the 15-state machine; trigger `validate_parcel_state_transition` encodes the old states | New enum + transitions table generated from `packages/domain` and tested both sides          |
| 6   | High     | Logs are updatable: `scan_events`, `delivery_events`, `wallet_log` have no append-only guard (only `audit_log` has one)                     | Block `UPDATE`/`DELETE` by trigger + RLS on every event/log table                            |
| 7   | High     | 15 tables have RLS on but **no policies** (deny-all for apps); the other 8 need review against roles per node                               | Policies written per role and node, with automated RLS tests (T-020)                         |
| 8   | Medium   | 14 functions have a mutable `search_path`                                                                                                   | `set search_path = ''` and fully qualified names                                             |
| 9   | Medium   | No country, region, city or node model; hubs are a flat list; no outlets, gateways or counters                                              | Org tree schema (T-018)                                                                      |
| 10  | Medium   | No buyer email on parcels; proof of delivery has no verification method or hub-call record (ADR 0002)                                       | Add `receiver_email`, `pod_method`, `call_log_id`                                            |
| 11  | Medium   | Key foreign keys are nullable (`parcels.seller_id`, `cod_ledger.seller_id`) and none have indexes or `ON DELETE` rules                      | `NOT NULL` where required, FK indexes, `ON DELETE RESTRICT`                                  |
| 12  | Low      | `uuid_generate_v4()` from the uuid-ossp extension                                                                                           | Built-in `gen_random_uuid()`                                                                 |
| 13  | Low      | Phones stored free-form; no E.164 check; no time zones                                                                                      | E.164 check constraint; `timezone` per node                                                  |

## Keep (ideas worth carrying over)

- Manifest lock trigger concept (`enforce_manifest_lock`) — rewrite on the new schema.
- `audit_log` immutability trigger (`prevent_audit_modification`).
- Crates with seal IDs, RTO batches with SLA deadline, dispute statuses, offline
  `sync_queue` with conflict flag, risk scores by entity.
- COD ledger + payouts split with `transaction_id` and `receipt_url` (payout slip).

## Table-by-table

| Table                                       | Decision                                                                                 |
| ------------------------------------------- | ---------------------------------------------------------------------------------------- |
| profiles                                    | Rebuild — roles move to a role-assignment table per node; CNIC encrypted                 |
| hubs                                        | Replace with `nodes` (outlet, city hub, gateway, warehouse)                              |
| sellers                                     | Rebuild — bank details to Vault; score fields to trust layer                             |
| riders                                      | Rebuild — wallet in minor units; limits from config; carrier type for community carriers |
| corridors, transport_vendors, vendor_routes | Rebuild on nodes; rates in a pricing table                                               |
| parcels                                     | Rebuild — 15 states, minor units, buyer email, POD method                                |
| scan_events, delivery_events                | Merge into one append-only `parcel_events` table                                         |
| manifests, manifest_parcels                 | Keep design, rebuild on new keys                                                         |
| crates, crate_parcels                       | Keep design, rebuild                                                                     |
| cod_ledger, payouts                         | Rebuild as double-entry ledger + payout batches with slip fields                         |
| wallet_log                                  | Fold into the ledger (append-only)                                                       |
| rto_batches, rto_batch_parcels              | Keep design, rebuild                                                                     |
| disputes                                    | Keep design; add payout-hold link                                                        |
| sync_queue                                  | Keep design; idempotency key per event                                                   |
| audit_log                                   | Keep design                                                                              |
| risk_scores                                 | Rebuild as trust layer (scores for sellers, buyers, riders, suppliers)                   |

## Immediate hotfix (safe, reversible, no data involved)

`supabase/migrations/20261129123036_revoke_public_definer_functions.sql` closes
finding 1 now, so the public API cannot call privileged functions while the rebuild is
in progress. **Applied to the live project on 2026-11-29**; the security advisor no longer reports anonymous access to these functions.

## Performance review, 24 Dec 2026 (T-550)

Supabase performance advisor on the live project (production was still applying the day's
queued migrations, so tables added today were also read from `supabase/migrations`).
Fixed in `supabase/migrations/20261224182923_db_performance.sql`, proven by
`supabase/tests/db_performance.test.sql`. No business rule, state machine or money change.

| Advisor finding                     | Count                               | Action                                                                                                                                                                                                                                                                                                     |
| ----------------------------------- | ----------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Unindexed foreign keys              | 200 in public/private, 30 in legacy | Indexed every foreign key in `public` and `private` that has no index starting with its columns. Done by a generic block, so today's new tables are covered too; the test fails if any foreign key is left unindexed. `legacy` (parked prototype) left alone.                                              |
| Multiple permissive SELECT policies | 5 tables                            | `job_offers` and `seller_pickups`: two SELECT policies merged into one (OR of both, same rows). `pricing_rule_sets`, `pricing_rates`, `tax_rules`: the FOR ALL write policy split into INSERT / UPDATE / DELETE with the same conditions; every reader it admitted is already admitted by the read policy. |
| auth.uid() re-evaluated per row     | 2 policies                          | `legacy.profiles` select and update now use `(select auth.uid())` (production only; skipped where the table does not exist).                                                                                                                                                                               |
| Unused indexes                      | 32                                  | **Not dropped** — the database is young and traffic is pilot-sized. Review again after a month of live traffic.                                                                                                                                                                                            |

Unused indexes to review later: legacy.audit_log (1), legacy.cod_ledger (2), legacy.parcels (5), legacy.profiles (1), legacy.scan_events (1), legacy.sync_queue (1), public.app_errors (1), public.community_carrier_applications (5), public.crates (2), public.disputes (1), public.freight_loads (1), public.incidents (1), public.inventory (1), public.linehaul_exceptions (1), public.manifests (1), public.notifications (1), public.parcels (1), public.payouts (1), public.seller_dropoffs (1), public.seller_pickups (1), public.sellers (2).
