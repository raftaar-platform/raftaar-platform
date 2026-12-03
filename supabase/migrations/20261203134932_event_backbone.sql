-- T-070: event backbone. A transactional outbox plus a job queue with retry and dead-letter.
--
-- 1. Anything that happens is published into public.outbox_events in the SAME transaction
--    as the change itself (private.publish), so an event exists if and only if the change
--    committed. Every parcel event is published automatically as parcel.<event_type>.
-- 2. Each event fans out into one job per registered handler (private.event_handlers;
--    'parcel.*' matches every parcel topic). Handlers are database functions (jsonb) → void.
-- 3. A worker (pg_cron, every 15 s) runs due jobs. A failed job retries with back-off
--    (30 s, 1, 2, 4 … minutes, capped at 1 hour); after max_attempts it goes to the
--    dead-letter (status DEAD) and every admin is emailed. Admins can look at and retry jobs.
-- No business rule, state edge or money rule changes here. Email delivery (ADR 0005) keeps
-- its own retry; this backbone is for new consumers (webhooks, partner pushes, reports).

create table public.outbox_events (
  id              bigint generated always as identity primary key,
  topic           text not null check (topic ~ '^[a-z0-9_]{2,40}(\.[a-z0-9_]{2,40}){1,3}$'),
  aggregate_type  text not null check (aggregate_type ~ '^[a-z_]{2,40}$'),
  aggregate_id    uuid,
  payload         jsonb not null default '{}'::jsonb,
  created_at      timestamptz not null default now()
);
create index outbox_events_topic_idx on public.outbox_events (topic, created_at desc);
create trigger outbox_events_append_only before update or delete on public.outbox_events
  for each row execute function private.forbid_update_delete();

create table private.event_handlers (
  topic         text not null check (topic ~ '^[a-z0-9_]{2,40}(\.([a-z0-9_]{2,40}|\*)){1,3}$'),
  handler       regproc not null,
  max_attempts  int not null default 5 check (max_attempts between 1 and 20),
  enabled       boolean not null default true,
  primary key (topic, handler)
);

create type public.job_status as enum ('QUEUED', 'RUNNING', 'DONE', 'DEAD');

create table public.jobs (
  id            bigint generated always as identity primary key,
  event_id      bigint not null references public.outbox_events (id),
  topic         text not null,
  handler       regproc not null,
  payload       jsonb not null,
  status        public.job_status not null default 'QUEUED',
  attempts      int not null default 0,
  max_attempts  int not null,
  run_after     timestamptz not null default now(),
  locked_at     timestamptz,
  last_error    text,
  created_at    timestamptz not null default now(),
  finished_at   timestamptz,
  unique (event_id, handler)
);
create index jobs_due_idx on public.jobs (run_after, id) where status = 'QUEUED';
create index jobs_dead_idx on public.jobs (finished_at desc) where status = 'DEAD';

alter table public.outbox_events enable row level security;
alter table public.jobs enable row level security;
revoke all on public.outbox_events, public.jobs from anon, authenticated;
grant select on public.outbox_events, public.jobs to authenticated;
create policy outbox_events_admin_read on public.outbox_events for select to authenticated
  using ((select private.is_admin()));
create policy jobs_admin_read on public.jobs for select to authenticated
  using ((select private.is_admin()));

-- Publish an event inside the caller's transaction (the "transactional outbox").
create function private.publish(p_topic text, p_aggregate_type text, p_aggregate_id uuid, p_payload jsonb)
returns bigint language plpgsql security definer set search_path = '' as $$
declare
  eid bigint;
begin
  insert into public.outbox_events (topic, aggregate_type, aggregate_id, payload)
  values (p_topic, p_aggregate_type, p_aggregate_id, coalesce(p_payload, '{}'::jsonb))
  returning id into eid;
  return eid;
end $$;

-- Fan-out: one job per enabled handler whose topic matches (exact, or 'parcel.*' style).
create function private.outbox_fan_out() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.jobs (event_id, topic, handler, payload, max_attempts)
  select new.id, new.topic, h.handler,
         new.payload || jsonb_build_object('event_id', new.id, 'topic', new.topic,
                                           'aggregate_id', new.aggregate_id),
         h.max_attempts
  from private.event_handlers h
  where h.enabled
    and (h.topic = new.topic
         or (right(h.topic, 2) = '.*' and new.topic like left(h.topic, -1) || '%'))
  on conflict (event_id, handler) do nothing;
  return null;
end $$;
create trigger outbox_events_fan_out after insert on public.outbox_events
  for each row execute function private.outbox_fan_out();

-- Every parcel event becomes parcel.<event_type> in the same transaction.
create function private.parcel_event_publish() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  perform private.publish('parcel.' || new.event_type, 'parcel', new.parcel_id,
    jsonb_build_object('parcel_event_id', new.id, 'from_state', new.from_state,
                       'to_state', new.to_state, 'node_id', new.node_id,
                       'occurred_at', new.occurred_at));
  return null;
end $$;
create trigger parcel_events_publish after insert on public.parcel_events
  for each row execute function private.parcel_event_publish();

insert into public.email_templates (template, locale, subject, body) values
('job_dead_letter', 'en', 'Background job failed: {{handler}}',
 E'A background job stopped after {{attempts}} tries and is in the dead-letter list.\n\nJob: {{job}}\nEvent: {{topic}}\nStep: {{handler}}\nLast error: {{error}}\n\nOpen the admin area to retry it once the cause is fixed:\n{{link}}\n\n—\nRaftaar Express · https://raftaarexpress.pk\nThis is an automated message; please do not reply.'),
('job_dead_letter', 'ur', 'Raftaar Express: پس منظر کا کام ناکام ہو گیا ({{handler}})',
 E'ایک پس منظر کا کام {{attempts}} کوششوں کے بعد رک گیا ہے اور ڈیڈ لیٹر فہرست میں ہے۔\n\nکام: {{job}}\nایونٹ: {{topic}}\nمرحلہ: {{handler}}\nآخری خرابی: {{error}}\n\nوجہ ٹھیک کرنے کے بعد ایڈمن ایریا میں دوبارہ چلائیں:\n{{link}}\n\n—\nرفتار ایکسپریس · Raftaar Express\nhttps://raftaarexpress.pk\nیہ خودکار ای میل ہے، اس کا جواب نہ دیں۔ This is an automated message from Raftaar Express; please do not reply.');

create function private.alert_dead_job(j public.jobs) returns void
language plpgsql security definer set search_path = '' as $$
declare
  st public.email_settings;
begin
  select * into st from public.email_settings where id;
  insert into public.notifications (channel, recipient_id, recipient_email, template, locale, payload, dedupe_key)
  select distinct on (pr.id) 'EMAIL', pr.id, pr.email, 'job_dead_letter', coalesce(pr.preferred_locale, 'ur'),
    jsonb_build_object('job', j.id, 'topic', j.topic, 'handler', j.handler::text,
      'attempts', j.attempts, 'error', left(coalesce(j.last_error, ''), 300),
      'link', coalesce(st.app_url, 'https://raftaarexpress.pk') || '/admin/jobs'),
    'job_dead:' || j.id || ':' || j.attempts || ':' || pr.id
  from public.role_assignments ra join public.profiles pr on pr.id = ra.profile_id
  where ra.role in ('super_admin', 'admin') and ra.revoked_at is null and pr.email is not null
  on conflict do nothing;
end $$;

-- The worker. Safe to run concurrently (SKIP LOCKED); each job runs in its own subtransaction.
create function private.run_jobs(p_batch int default 50) returns int
language plpgsql security definer set search_path = '' as $$
declare
  j public.jobs;
  n int := 0;
  err text;
begin
  -- A worker that died mid-job leaves RUNNING behind; give it back to the queue.
  update public.jobs set status = 'QUEUED', locked_at = null, last_error = coalesce(last_error, 'worker timeout')
  where status = 'RUNNING' and locked_at < now() - interval '5 minutes';

  for j in
    select * from public.jobs
    where status = 'QUEUED' and run_after <= now()
    order by run_after, id
    limit least(greatest(coalesce(p_batch, 50), 1), 500)
    for update skip locked
  loop
    update public.jobs set status = 'RUNNING', attempts = attempts + 1, locked_at = now()
    where id = j.id returning * into j;
    begin
      execute format('select %s($1)', j.handler::regproc) using j.payload;
      update public.jobs set status = 'DONE', finished_at = now(), locked_at = null, last_error = null
      where id = j.id;
    exception when others then
      err := left(sqlerrm, 500);
      if j.attempts >= j.max_attempts then
        update public.jobs set status = 'DEAD', finished_at = now(), locked_at = null, last_error = err
        where id = j.id returning * into j;
        perform private.alert_dead_job(j);
      else
        update public.jobs set status = 'QUEUED', locked_at = null, last_error = err,
          run_after = now() + least(interval '1 hour', interval '30 seconds' * power(2, j.attempts - 1))
        where id = j.id;
      end if;
    end;
    n := n + 1;
  end loop;
  return n;
end $$;

select cron.schedule('event-jobs', '15 seconds', 'select private.run_jobs()');

-- Admin view: counts by status and the latest dead-letter jobs.
create function public.admin_jobs_overview() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  if not private.is_admin() then
    raise exception 'ADMIN_ONLY' using errcode = 'insufficient_privilege';
  end if;
  return jsonb_build_object(
    'counts', (select coalesce(jsonb_object_agg(status, c), '{}'::jsonb)
               from (select status, count(*) c from public.jobs group by status) s),
    'oldest_queued', (select min(run_after) from public.jobs where status = 'QUEUED'),
    'dead', (select coalesce(jsonb_agg(d order by d.finished_at desc), '[]'::jsonb) from (
      select id, topic, handler::text as handler, attempts, last_error, finished_at
      from public.jobs where status = 'DEAD' order by finished_at desc limit 50) d));
end $$;

-- Put a dead job back in the queue once the cause is fixed. Reason required, audited.
create function public.admin_retry_job(p_job bigint, p_reason text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := (select auth.uid());
  why text := private.require_reason(p_reason);
  j public.jobs;
begin
  if not private.is_admin() then
    raise exception 'ADMIN_ONLY' using errcode = 'insufficient_privilege';
  end if;
  select * into j from public.jobs where id = p_job for update;
  if not found or j.status <> 'DEAD' then
    raise exception 'NOT_A_DEAD_JOB' using errcode = 'check_violation';
  end if;
  update public.jobs set status = 'QUEUED', attempts = 0, run_after = now(), finished_at = null
  where id = j.id;
  insert into public.audit_log (actor_id, action, entity_type, entity_id, old_value, new_value)
  values (me, 'job_retried', 'job', j.id::text,
    jsonb_build_object('status', j.status, 'attempts', j.attempts, 'error', j.last_error),
    jsonb_build_object('reason', why));
end $$;

revoke all on function private.publish(text, text, uuid, jsonb), private.outbox_fan_out(),
  private.parcel_event_publish(), private.alert_dead_job(public.jobs), private.run_jobs(int)
  from public, anon, authenticated;
revoke all on function public.admin_jobs_overview(), public.admin_retry_job(bigint, text) from public, anon;
grant execute on function public.admin_jobs_overview(), public.admin_retry_job(bigint, text) to authenticated;
