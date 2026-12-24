# Restore a nightly backup

Needs: the founders' offline `age` private key file, and `pg_restore` 17.

1. GitHub → Actions → "Nightly encrypted backup" → pick a run → download the artifact.
2. Decrypt on a trusted laptop (never on a shared machine):
   `age -d -i age-key.txt -o restore.dump raftaar-db-<stamp>.dump.age`
3. Restore into a **new** Supabase project first, never straight over production:
   `pg_restore --no-owner --no-privileges -d "$TARGET_DB_URL" restore.dump`
4. Verify row counts against the source, then decide on cut-over.
5. Securely delete `restore.dump` afterwards.

Every night the workflow also restores the dump into a throwaway database on the runner and
checks it (row counts, every journal balanced); the result is in the run summary. The decrypt
test above (step 2) still needs the private key: do it once a month (T-028).
