# supabase — database

- `migrations/` — every schema change as `YYYYMMDDHHMMSS_name.sql`, applied in order by CI
  after merge (ADR 0021). Never edit a migration that has been applied; add a new one.
- `tests/` — one SQL test per feature (`<feature>.test.sql`). Each runs in a transaction that
  rolls back and ends with `ALL_TESTS_PASSED`.
- `load/` — load-test data and scripts. `config.toml` — local Supabase settings.

Conventions: tables in `public` have row level security on with explicit policies; screens
change data only through `security definer` functions that check who is calling; amounts are
`bigint` paisa; every sensitive change writes to `audit_log`.
