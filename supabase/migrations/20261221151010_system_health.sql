-- T-150 slice 2: app error log, service-level checks every 5 minutes, admin alerts by email,
-- public status. Free and in-house; an external error tracker can be added later.

-- 1. App errors, grouped by fingerprint. Reported by the web app's error screens.
create table public.app_errors (
  id          bigint generated always as identity primary key,
  fingerprint text not null unique,
  source      text not null check (source in ('client', 'server')),
  path        text not null check (length(path) <= 200),
  message     text not null check (length(message) <= 300),
  digest      text check (length(digest) <= 64),
  occurrences int not null default 1,
  first_seen  timestamptz not null default now(),
  last_seen   timestamptz not null default now()
);
create index app_errors_last_seen_idx on public.app_errors (last_seen desc);
alter table public.app_errors enable row level security;
create policy app_errors_admin_read on public.app_errors for select to authenticated
  using ((select private.is_admin()));
grant select on public.app_errors to authenticated;

-- Anyone may report (the error screen runs before or without sign-in). Text is cut short,
-- e-mail addresses and long digit runs are masked, and new fingerprints are capped at 200 an hour.
create function public.log_app_error(p_source text, p_path text, p_message text, p_digest text default null)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_src  text := case when p_source = 'server' then 'server' else 'client' end;
  v_path text := left(coalesce(nullif(split_part(trim(p_path), '?', 1), ''), '/'), 200);
  v_msg  text := left(regexp_replace(regexp_replace(coalesce(nullif(trim(p_message), ''), 'Unknown error'),
                   '[^@\s]+@[^@\s]+', '[email]', 'g'), '\d{5,}', '[n]', 'g'), 300);
  v_dig  text := nullif(left(regexp_replace(coalesce(p_digest, ''), '[^A-Za-z0-9_-]', '', 'g'), 64), '');
  v_fp   text;
begin
  v_fp := md5(v_src || '|' || v_path || '|' || coalesce(v_dig, v_msg));
  update public.app_errors set occurrences = occurrences + 1, last_seen = now() where fingerprint = v_fp;
  if found then return; end if;
  if (select count(*) from public.app_errors where first_seen > now() - interval '1 hour') >= 200 then
    return;
  end if;
  insert into public.app_errors (fingerprint, source, path, message, digest)
  values (v_fp, v_src, v_path, v_msg, v_dig)
  on conflict (fingerprint) do update set occurrences = public.app_errors.occurrences + 1, last_seen = now();
end $$;
revoke all on function public.log_app_error(text, text, text, text) from public;
grant execute on function public.log_app_error(text, text, text, text) to anon, authenticated;

-- 2. Service-level checks. Thresholds mirror packages/domain/src/slo.ts.
create function private.slo_checks()
returns table (check_name text, label text, value numeric, threshold numeric, ok boolean)
language sql stable security definer set search_path = '' as $$
  with v as (
    select
      coalesce((select extract(epoch from now() - min(send_after)) / 60 from public.notifications
                where status = 'PENDING' and send_after <= now()), 0) as email_age,
      (select count(*) from public.notifications where status = 'FAILED' and created_at > now() - interval '24 hours') as email_failed,
      coalesce((select extract(epoch from now() - min(run_after)) / 60 from public.jobs
                where status = 'QUEUED' and run_after <= now()), 0) as job_age,
      (select count(*) from public.jobs where status = 'DEAD' and coalesce(finished_at, created_at) > now() - interval '24 hours') as jobs_dead,
      coalesce((select extract(epoch from now() - min(received_at)) / 60 from public.sync_inbox
                where status = 'RECEIVED'), 0) as sync_age,
      (select count(*) from public.payouts where status in ('DRAFT', 'APPROVED') and due_by < now()) as payouts_late,
      (select count(*) from public.app_errors where first_seen > now() - interval '1 hour') as new_errors
  )
  select t.check_name, t.label, t.value, t.threshold, t.value <= t.threshold
  from v cross join lateral (values
    ('email_queue',   'Oldest unsent email (minutes)',           round(v.email_age, 1), 15::numeric),
    ('email_failed',  'Emails failed in 24 hours',               v.email_failed::numeric, 5::numeric),
    ('job_queue',     'Oldest waiting background job (minutes)', round(v.job_age, 1), 15::numeric),
    ('jobs_dead',     'Background jobs given up in 24 hours',    v.jobs_dead::numeric, 0::numeric),
    ('sync_lag',      'Oldest unprocessed phone sync (minutes)', round(v.sync_age, 1), 15::numeric),
    ('payouts_late',  'Seller payouts past their due time',      v.payouts_late::numeric, 0::numeric),
    ('app_errors',    'New app errors in the last hour',         v.new_errors::numeric, 5::numeric)
  ) t(check_name, label, value, threshold);
$$;
revoke all on function private.slo_checks() from public;

-- 3. Alerts: one open alert per failing check; email admins when it opens and when it clears.
create table public.system_alerts (
  id          bigint generated always as identity primary key,
  check_name  text not null check (check_name ~ '^[a-z_]{3,40}$'),
  label       text not null,
  value       numeric,
  threshold   numeric,
  opened_at   timestamptz not null default now(),
  last_seen   timestamptz not null default now(),
  resolved_at timestamptz
);
create unique index system_alerts_one_open on public.system_alerts (check_name) where resolved_at is null;
alter table public.system_alerts enable row level security;
create policy system_alerts_admin_read on public.system_alerts for select to authenticated
  using ((select private.is_admin()));
grant select on public.system_alerts to authenticated;

create function private.email_admins_alert(p_alert public.system_alerts, p_state text)
returns void language sql security definer set search_path = '' as $$
  insert into public.notifications (channel, recipient_id, recipient_email, template, locale, payload, dedupe_key)
  select distinct on (p.id) 'EMAIL'::public.notify_channel, p.id, p.email, 'system_alert', 'en',
    jsonb_build_object('state', p_state, 'label', p_alert.label,
      'value', coalesce(p_alert.value::text, '-'), 'threshold', coalesce(p_alert.threshold::text, '-')),
    'system_alert:' || p_alert.id::text || ':' || p_state || ':' || p.id::text
  from public.role_assignments ra join public.profiles p on p.id = ra.profile_id
  where ra.role in ('super_admin', 'admin') and ra.revoked_at is null and p.email is not null
  on conflict (dedupe_key) do nothing;
$$;
revoke all on function private.email_admins_alert(public.system_alerts, text) from public;

create function private.run_slo_watch() returns integer
language plpgsql security definer set search_path = '' as $$
declare
  c record;
  a public.system_alerts;
  v_opened int := 0;
begin
  for c in select * from private.slo_checks() loop
    if not c.ok then
      update public.system_alerts set last_seen = now(), value = c.value
        where check_name = c.check_name and resolved_at is null;
      if not found then
        insert into public.system_alerts (check_name, label, value, threshold)
        values (c.check_name, c.label, c.value, c.threshold) returning * into a;
        perform private.email_admins_alert(a, 'opened');
        v_opened := v_opened + 1;
      end if;
    end if;
  end loop;
  -- Clear alerts whose check now passes (the test alert clears on the next run).
  for a in
    update public.system_alerts s set resolved_at = now()
    where s.resolved_at is null
      and not exists (select 1 from private.slo_checks() k where k.check_name = s.check_name and not k.ok)
    returning *
  loop
    perform private.email_admins_alert(a, 'cleared');
  end loop;
  return v_opened;
end $$;
revoke all on function private.run_slo_watch() from public;

select cron.schedule('slo-watch', '*/5 * * * *', 'select private.run_slo_watch()');

insert into public.email_templates (template, locale, subject, body) values
('system_alert', 'en', 'Raftaar Express: alert {{state}} ({{label}})',
 E'Alert {{state}}: {{label}}.\n\nNow: {{value}} (limit {{threshold}}).\n\nOpen system health: https://raftaarexpress.pk/admin/health\nRunbook: docs/runbooks/uptime-and-alerts.md\n\n—\nRaftaar Express · https://raftaarexpress.pk\nThis is an automated message; please do not reply.')
on conflict (template, locale) do nothing;

-- 4. Admin: forced test alert (proves the email path end to end) and the health view.
create function public.send_test_alert() returns text
language plpgsql security definer set search_path = '' as $$
declare a public.system_alerts;
begin
  if not (select private.is_admin()) then raise exception 'ADMIN_ONLY' using errcode = '42501'; end if;
  insert into public.system_alerts (check_name, label, value, threshold)
  values ('test_alert', 'Test alert sent from the admin health page', 1, 0)
  on conflict (check_name) where resolved_at is null do nothing
  returning * into a;
  if a.id is null then return 'already_open'; end if;
  perform private.email_admins_alert(a, 'opened');
  insert into public.audit_log (actor_id, action, entity_type, entity_id, new_value)
  values ((select auth.uid()), 'system.test_alert', 'system_alert', a.id::text, jsonb_build_object('check', 'test_alert'));
  return 'ok';
end $$;
revoke all on function public.send_test_alert() from public;
grant execute on function public.send_test_alert() to authenticated;

create function public.admin_health()
returns table (check_name text, label text, value numeric, threshold numeric, ok boolean)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not (select private.is_admin()) then raise exception 'ADMIN_ONLY' using errcode = '42501'; end if;
  return query select * from private.slo_checks();
end $$;
revoke all on function public.admin_health() from public;
grant execute on function public.admin_health() to authenticated;

-- 5. Public status: up or slow per area, no numbers.
create function public.system_status() returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'database', true,
    'emails', bool_and(ok) filter (where check_name in ('email_queue', 'email_failed')),
    'tracking_updates', bool_and(ok) filter (where check_name in ('job_queue', 'jobs_dead', 'sync_lag')),
    'seller_payouts', bool_and(ok) filter (where check_name = 'payouts_late'),
    'website', bool_and(ok) filter (where check_name = 'app_errors'),
    'checked_at', now())
  from private.slo_checks();
$$;
revoke all on function public.system_status() from public;
grant execute on function public.system_status() to anon, authenticated;
