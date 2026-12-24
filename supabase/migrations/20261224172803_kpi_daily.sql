-- T-203: nightly KPI snapshot. One row per Pakistan day with the pilot-gate numbers
-- (same definitions as public.kpi_summary, docs/kpi-definitions.md) plus volume and open
-- incidents / complaints at snapshot time. Written by pg_cron at 00:15 Pakistan time for the
-- day that just ended; read by admins, finance and hub managers for the last 30 days.

create table public.kpi_daily (
  day                  date primary key,
  booked               int not null,
  delivered            int not null,
  t1_on_time           int not null,
  t1_paid              int not null,
  rto_returned         int not null,
  rto_outcomes         int not null,
  cash_abs_diff_minor  bigint not null,
  cash_expected_minor  bigint not null,
  open_incidents       int,   -- as of the snapshot; null for days filled in later
  open_complaints      int,
  computed_at          timestamptz not null default now()
);
alter table public.kpi_daily enable row level security;
create policy kpi_daily_read on public.kpi_daily for select to authenticated
  using ((select private.has_any_role(array['super_admin', 'admin', 'finance', 'hub_manager']::public.app_role[])));
revoke all on public.kpi_daily from anon;
grant select on public.kpi_daily to authenticated;

create function private.snapshot_kpi_day(p_day date) returns void
language plpgsql security definer set search_path = '' as $$
declare
  t0 timestamptz := p_day::timestamp at time zone 'Asia/Karachi';
  t1 timestamptz := (p_day + 1)::timestamp at time zone 'Asia/Karachi';
  v_booked int; v_delivered int; v_on_time int; v_paid int; v_ret int; v_out int;
  v_abs bigint; v_exp bigint; v_inc int; v_cmp int;
  v_live boolean := p_day >= private.pk_now()::date - 1;
begin
  select count(*) into v_booked from public.parcels where created_at >= t0 and created_at < t1;
  select count(*) into v_delivered from public.parcels
  where state = 'DELIVERED' and delivered_at >= t0 and delivered_at < t1;
  select count(*), count(*) filter (where paid_at <= due_by) into v_paid, v_on_time
  from public.payouts where status = 'PAID' and paid_at >= t0 and paid_at < t1;
  select count(distinct parcel_id) filter (where to_state = 'RTO_INITIATED'), count(distinct parcel_id)
    into v_ret, v_out
  from public.parcel_events
  where to_state in ('DELIVERED', 'RTO_INITIATED') and occurred_at >= t0 and occurred_at < t1;
  select coalesce(sum(abs(difference_minor)), 0), coalesce(sum(expected_minor), 0) into v_abs, v_exp
  from public.cash_closes where business_date = p_day;
  select count(*) into v_inc from public.incidents where status <> 'CLOSED';
  select count(*) into v_cmp from public.disputes where status in ('OPEN', 'UNDER_REVIEW');

  insert into public.kpi_daily as k (day, booked, delivered, t1_on_time, t1_paid, rto_returned, rto_outcomes,
      cash_abs_diff_minor, cash_expected_minor, open_incidents, open_complaints, computed_at)
  values (p_day, v_booked, v_delivered, v_on_time, v_paid, v_ret, v_out, v_abs, v_exp,
    case when v_live then v_inc end, case when v_live then v_cmp end, now())
  on conflict (day) do update set
    booked = excluded.booked, delivered = excluded.delivered, t1_on_time = excluded.t1_on_time,
    t1_paid = excluded.t1_paid, rto_returned = excluded.rto_returned, rto_outcomes = excluded.rto_outcomes,
    cash_abs_diff_minor = excluded.cash_abs_diff_minor, cash_expected_minor = excluded.cash_expected_minor,
    -- open counts are "as of the snapshot"; a re-run for an older day keeps the first values
    open_incidents = case when v_live then excluded.open_incidents else k.open_incidents end,
    open_complaints = case when v_live then excluded.open_complaints else k.open_complaints end,
    computed_at = now();
end $$;
revoke all on function private.snapshot_kpi_day(date) from public, anon, authenticated;

-- Last p_days snapshots (max 90), newest first. Admins, finance and hub managers.
create function public.kpi_daily_report(p_days int default 30) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  if not private.has_any_role(array['super_admin', 'admin', 'finance', 'hub_manager']::public.app_role[]) then
    raise exception 'KPI_STAFF_ONLY' using errcode = 'insufficient_privilege';
  end if;
  return coalesce((
    select jsonb_agg(to_jsonb(k) - 'computed_at' order by k.day desc)
    from public.kpi_daily k
    where k.day > private.pk_now()::date - least(greatest(coalesce(p_days, 30), 1), 90) - 1
  ), '[]'::jsonb);
end $$;
revoke all on function public.kpi_daily_report(int) from public, anon;
grant execute on function public.kpi_daily_report(int) to authenticated;

-- Fill the last 30 days once so the table is useful from day one.
select private.snapshot_kpi_day(d::date)
from generate_series(private.pk_now()::date - 30, private.pk_now()::date - 1, interval '1 day') d;

select cron.schedule('kpi-daily-snapshot', '15 19 * * *',
  $c$select private.snapshot_kpi_day(private.pk_now()::date - 1)$c$);
