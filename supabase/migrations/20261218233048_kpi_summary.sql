-- T-147 (Pack 4): control-tower KPIs for a date range (Pakistan days), optionally one node.
-- Every KPI returns its numerator and denominator so it can be checked by hand against the
-- definitions in docs/kpi-definitions.md. Admin, super admin or finance only.

create function public.kpi_summary(p_from date, p_to date, p_node uuid default null) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  t0 timestamptz;
  t1 timestamptz;
  r jsonb := '{}'::jsonb;
  a bigint; b bigint; c bigint;
  x numeric; y numeric;
begin
  if not private.has_any_role(array['super_admin', 'admin', 'finance']::public.app_role[]) then
    raise exception 'ADMIN_OR_FINANCE_ONLY' using errcode = 'insufficient_privilege';
  end if;
  if p_from is null or p_to is null or p_to < p_from or p_to - p_from > 366 then
    raise exception 'BAD_RANGE' using errcode = 'check_violation';
  end if;
  t0 := p_from::timestamp at time zone 'Asia/Karachi';
  t1 := (p_to + 1)::timestamp at time zone 'Asia/Karachi';

  -- 1. T+1 payouts: payouts paid in range, how many on or before due_by. Plus unpaid now overdue.
  select count(*), count(*) filter (where paid_at <= due_by) into a, b
  from public.payouts where status = 'PAID' and paid_at >= t0 and paid_at < t1;
  select count(*) into c from public.payouts where status in ('DRAFT', 'APPROVED') and due_by < now();
  r := r || jsonb_build_object('t1_payout', jsonb_build_object('on_time', b, 'paid', a, 'overdue_now', c));

  -- 2. First attempt: door deliveries in range (not counter collection) delivered on attempt 1.
  select count(*), count(*) filter (where attempts = 1) into a, b
  from public.parcels
  where state = 'DELIVERED' and delivered_at >= t0 and delivered_at < t1
    and pod_method is distinct from 'COUNTER_OTP'
    and (p_node is null or destination_node_id = p_node);
  r := r || jsonb_build_object('first_attempt', jsonb_build_object('first_attempt', b, 'delivered', a));

  -- 3. RTO rate: parcels that reached a final outcome in range; how many went to return.
  select count(distinct e.parcel_id) filter (where e.to_state = 'RTO_INITIATED'),
         count(distinct e.parcel_id)
    into b, a
  from public.parcel_events e join public.parcels p on p.id = e.parcel_id
  where e.to_state in ('DELIVERED', 'RTO_INITIATED') and e.occurred_at >= t0 and e.occurred_at < t1
    and (p_node is null or p.destination_node_id = p_node);
  r := r || jsonb_build_object('rto', jsonb_build_object('returned', b, 'outcomes', a));

  -- 4. Cash variance: day closes in range; total absolute difference against total expected.
  select coalesce(sum(abs(difference_minor)), 0), coalesce(sum(expected_minor), 0), count(*),
         count(*) filter (where difference_minor < 0)
    into a, b, c, x
  from public.cash_closes
  where business_date between p_from and p_to and (p_node is null or node_id = p_node);
  r := r || jsonb_build_object('cash_variance', jsonb_build_object('abs_difference_minor', a, 'expected_minor', b,
    'closes', c, 'short_closes', x));

  -- 5. Hub dwell: time from arriving in IN_HUB or DEST_HUB to the next state, for exits in range.
  select percentile_cont(0.5) within group (order by hrs), count(*) into x, a
  from (
    select extract(epoch from (e.occurred_at - prev.occurred_at)) / 3600.0 as hrs
    from public.parcel_events e
    join lateral (
      select p0.occurred_at from public.parcel_events p0
      where p0.parcel_id = e.parcel_id and p0.to_state = e.from_state and p0.occurred_at <= e.occurred_at
      order by p0.occurred_at desc limit 1) prev on true
    where e.from_state in ('IN_HUB', 'DEST_HUB') and e.occurred_at >= t0 and e.occurred_at < t1
      and (p_node is null or e.node_id = p_node or e.node_id is null)
  ) d;
  r := r || jsonb_build_object('hub_dwell', jsonb_build_object('median_hours', round(coalesce(x, 0)::numeric, 1),
    'exits', a));

  -- 6. Sync lag: events sent from a device's offline outbox; time from the device to the server.
  select percentile_cont(0.5) within group (order by secs), percentile_cont(0.95) within group (order by secs), count(*)
    into x, y, a
  from (
    select greatest(extract(epoch from (recorded_at - occurred_at)), 0) as secs
    from public.parcel_events
    where device_event_id is not null and recorded_at >= t0 and recorded_at < t1
      and (p_node is null or node_id = p_node)
  ) s;
  r := r || jsonb_build_object('sync_lag', jsonb_build_object('p50_minutes', round(coalesce(x, 0)::numeric / 60, 1),
    'p95_minutes', round(coalesce(y, 0)::numeric / 60, 1), 'events', a));

  return r || jsonb_build_object('from', p_from, 'to', p_to, 'node', p_node);
end $$;

revoke all on function public.kpi_summary(date, date, uuid) from public, anon;
grant execute on function public.kpi_summary(date, date, uuid) to authenticated;
