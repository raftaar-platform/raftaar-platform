# ADR 0013: Event backbone — transactional outbox and job queue in Postgres

- Status: Accepted (T-070, 3 Dec 2026)
- Context: Pack 7.2 #3 asks for a transactional outbox and a queue with retry and
  dead-letter. Upcoming consumers (seller webhooks T-302, partner handoff T-149, rider
  heads-up emails T-086, KPI roll-ups T-147) must react to parcel events without ever
  missing one or acting on a change that rolled back.

## Decision

- Events are written to `public.outbox_events` in the **same transaction** as the change
  (`private.publish`). Every `parcel_events` row is published automatically as
  `parcel.<event_type>`. The table is append-only.
- Consumers register a database function in `private.event_handlers` for a topic or a
  wildcard (`parcel.*`). Each event fans out to one job per handler (`public.jobs`,
  unique per event and handler, so nothing runs twice by design).
- `private.run_jobs()` runs every 15 seconds (pg_cron), `FOR UPDATE SKIP LOCKED`, each job
  in its own subtransaction. Failures back off 30 s, 1, 2, 4 … minutes (max 1 hour). After
  `max_attempts` (default 5) the job is **DEAD** and every admin gets an email
  (`job_dead_letter`, Urdu/English). Jobs stuck RUNNING for 5 minutes return to the queue.
- Admins see counts and the dead-letter list at `/admin/jobs` and can retry a dead job
  with a reason (`admin_retry_job`, audited).
- Email delivery keeps its own retry (ADR 0005); it is not moved onto this queue.

## Consequences

- No extra service (no Redis, no queue vendor); free-plan friendly. Throughput is ample for
  the pilot (hundreds of jobs a minute). If volume outgrows Postgres, the outbox table is
  the natural feed for an external queue later, without changing publishers.
- Handlers must be idempotent and quick; slow work (HTTP calls) should use pg_net and
  check the answer in a follow-up job.
