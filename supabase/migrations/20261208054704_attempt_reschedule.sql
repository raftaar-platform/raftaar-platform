-- T-065: when the buyer asks for another day, the rider records the date (tomorrow to 7 days
-- ahead). The hub cannot send the parcel out before that date (NOT_BEFORE, per parcel), the hub
-- board shows it and sorts it last, and the date is cleared when the parcel goes out again.
-- The 3-attempt cap (BR-05) is unchanged. Parcel states and transitions are unchanged.

alter table public.parcels add column retry_on date;

drop function public.rider_attempt_failed(text, text, numeric, numeric, numeric);

create function public.rider_attempt_failed(p_awb text, p_reason text, p_lat numeric default null,
  p_lng numeric default null, p_accuracy_m numeric default null, p_retry_on date default null) returns void
language plpgsql security definer set search_path = '' as $$
declare
  p public.parcels;
begin
  -- Replay: the same rider saved the same reason for this parcel in the last 30 minutes.
  if exists (
    select 1 from public.parcels x join public.parcel_events e on e.parcel_id = x.id
    where x.awb = upper(btrim(p_awb)) and x.state = 'ATTEMPT_FAILED' and e.event_type = 'attempt_failed'
      and e.actor_id = (select auth.uid()) and e.reason_code = p_reason
      and e.occurred_at > now() - interval '30 minutes'
  ) then
    return;
  end if;
  p := private.rider_parcel(p_awb);
  if p_reason not in ('buyer_unreachable', 'buyer_refused', 'address_not_found', 'buyer_rescheduled',
                      'cash_not_ready', 'other') then
    raise exception 'REASON_REQUIRED' using errcode = 'check_violation';
  end if;
  -- T-065: the buyer asked for another day: the date is required, tomorrow to 7 days ahead.
  if p_reason = 'buyer_rescheduled' and (p_retry_on is null or p_retry_on <= private.pk_now()::date
      or p_retry_on > private.pk_now()::date + 7) then
    raise exception 'RETRY_DATE_REQUIRED' using errcode = 'check_violation';
  end if;
  update public.parcels set state = 'ATTEMPT_FAILED',
    retry_on = case when p_reason = 'buyer_rescheduled' then p_retry_on end where id = p.id;
  insert into public.parcel_events (parcel_id, event_type, actor_id, reason_code, lat, lng, accuracy_m, occurred_at, payload)
  values (p.id, 'attempt_failed', (select auth.uid()), p_reason, p_lat, p_lng, p_accuracy_m, now(),
    case when p_reason = 'buyer_rescheduled' then jsonb_build_object('retry_on', p_retry_on) else '{}'::jsonb end);
end $$;

create or replace function public.dispatch_for_delivery(p_node uuid, p_rider uuid, p_awbs text[]) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  a text;
  p public.parcels;
  out jsonb := '[]'::jsonb;
  lim jsonb;
  exposure bigint;
  parcels_out int;
begin
  if not private.can_work_node(p_node) then
    raise exception 'NOT_STAFF_AT_THIS_NODE' using errcode = 'insufficient_privilege';
  end if;
  if not exists (select 1 from public.riders where profile_id = p_rider and active and home_node_id = p_node) then
    raise exception 'RIDER_NOT_ACTIVE_HERE' using errcode = 'check_violation';
  end if;
  -- ADR 0018: no new run while the rider still holds COD from an earlier day or is over the cash limit.
  if private.rider_old_cash_minor(p_rider) > 0 then
    raise exception 'RIDER_COD_NOT_SETTLED' using errcode = 'check_violation',
      hint = 'old_cash_minor=' || private.rider_old_cash_minor(p_rider)::text;
  end if;
  if coalesce(private.rider_cash_status(p_rider), 'OK') = 'LOCKED' then
    raise exception 'RIDER_CASH_LIMIT' using errcode = 'check_violation';
  end if;
  -- ADR 0019: freelance riders carry COD only up to their level or deposit, and new riders 10 parcels.
  lim := private.rider_limits(p_rider);
  if p_awbs is null or cardinality(p_awbs) = 0 or cardinality(p_awbs) > 100 then
    raise exception 'ONE_TO_100_PARCELS' using errcode = 'check_violation';
  end if;
  foreach a in array (select array_agg(distinct upper(btrim(x))) from unnest(p_awbs) x) loop
    p := null;
    begin
      select * into p from public.parcels where awb = a for update;
      if not found then
        raise exception 'NOT_FOUND';
      end if;
      if p.current_node_id is distinct from p_node or p.destination_node_id is distinct from p_node then
        raise exception 'NOT_AT_THIS_HUB';
      end if;
      if p.state not in ('IN_HUB', 'DEST_HUB', 'ON_HOLD', 'ATTEMPT_FAILED') then
        raise exception 'NOT_READY:%', p.state;
      end if;
      if p.retry_on is not null and p.retry_on > private.pk_now()::date then
        raise exception 'NOT_BEFORE:%', p.retry_on;
      end if;
      if lim is not null then
        select coalesce(sum(x.cod_amount_minor), 0), count(*) into exposure, parcels_out
        from public.parcels x where x.assigned_rider_id = p_rider and x.state = 'OUT_FOR_DELIVERY';
        exposure := exposure + private.rider_cash_minor(p_rider);
        if (lim ->> 'parcel_cap') is not null and parcels_out + 1 > (lim ->> 'parcel_cap')::int then
          raise exception 'RIDER_PARCEL_CAP';
        end if;
        if exposure + coalesce(p.cod_amount_minor, 0) > (lim ->> 'cash_limit_minor')::bigint then
          raise exception 'RIDER_COD_OVER_LIMIT';
        end if;
      end if;
      update public.parcels set state = 'OUT_FOR_DELIVERY', assigned_rider_id = p_rider, retry_on = null where id = p.id;
      insert into public.parcel_events (parcel_id, event_type, node_id, actor_id, occurred_at, payload)
      values (p.id, 'dispatched', p_node, (select auth.uid()), now(), jsonb_build_object('rider', p_rider));
      out := out || jsonb_build_object('awb', a, 'ok', true, 'attempt', p.attempts + 1);
    exception when others then
      out := out || jsonb_build_object('awb', a, 'ok', false,
        'error', case when sqlerrm like 'Maximum 3 delivery attempts%' then 'MAX_ATTEMPTS' else split_part(sqlerrm, ':', 1) end);
    end;
  end loop;
  return out;
end $$;

create or replace function public.hub_board(p_node uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  if not private.can_work_node(p_node) then
    raise exception 'NOT_STAFF_AT_THIS_NODE' using errcode = 'insufficient_privilege';
  end if;
  return jsonb_build_object(
    'node', (select jsonb_build_object('id', n.id, 'code', n.code, 'city', c.name)
             from public.nodes n join public.cities c on c.id = n.city_id where n.id = p_node),
    'ready', coalesce((select jsonb_agg(jsonb_build_object('awb', p.awb, 'state', p.state, 'attempts', p.attempts,
        'area', left(p.receiver_address, 60), 'cod_minor', p.cod_amount_minor, 'retry_on', p.retry_on)
        order by p.retry_on nulls first, p.updated_at)
      from public.parcels p
      where p.current_node_id = p_node and p.destination_node_id = p_node
        and p.state in ('IN_HUB', 'DEST_HUB', 'ON_HOLD', 'ATTEMPT_FAILED')), '[]'::jsonb),
    'outbound', (select count(*) from public.parcels p
      where p.current_node_id = p_node and p.destination_node_id is distinct from p_node and p.state = 'IN_HUB'),
    'out_for_delivery', (select count(*) from public.parcels p
      where p.current_node_id = p_node and p.state = 'OUT_FOR_DELIVERY'),
    'riders', coalesce((select jsonb_agg(jsonb_build_object('id', r.profile_id, 'name', pr.full_name,
        'out_now', (select count(*) from public.parcels x where x.assigned_rider_id = r.profile_id and x.state = 'OUT_FOR_DELIVERY'))
        order by pr.full_name)
      from public.riders r join public.profiles pr on pr.id = r.profile_id
      where r.home_node_id = p_node and r.active), '[]'::jsonb)
  );
end $$;

create or replace function public.apply_my_sync_events(p_limit int default 100) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := (select auth.uid());
  e public.sync_inbox;
  out jsonb := '[]'::jsonb;
  st public.sync_status;
  res jsonb;
  code text;
begin
  if me is null then
    raise exception 'NOT_SIGNED_IN' using errcode = 'insufficient_privilege';
  end if;
  for e in
    select * from public.sync_inbox
    where actor_id = me and status = 'RECEIVED'
    order by client_created_at, id
    limit least(greatest(coalesce(p_limit, 100), 1), 200)
    for update skip locked
  loop
    begin
      if e.event_type = 'attempt_failed' then
        perform public.rider_attempt_failed(
          e.payload ->> 'awb', e.payload ->> 'reason',
          nullif(e.payload ->> 'lat', '')::numeric, nullif(e.payload ->> 'lng', '')::numeric,
          nullif(e.payload ->> 'accuracy_m', '')::numeric, nullif(e.payload ->> 'retry_on', '')::date);
        st := 'APPLIED';
        res := jsonb_build_object('ok', true);
      elsif e.event_type = 'pickup_scan' then
        res := public.rider_pickup_scan(
          nullif(e.payload ->> 'pickup', '')::uuid, e.payload ->> 'awb',
          nullif(e.payload ->> 'lat', '')::numeric, nullif(e.payload ->> 'lng', '')::numeric,
          nullif(e.payload ->> 'accuracy_m', '')::numeric) || jsonb_build_object('ok', true);
        st := 'APPLIED';
      elsif e.event_type = 'pickup_failed' then
        res := public.rider_pickup_failed(
          nullif(e.payload ->> 'pickup', '')::uuid, e.payload ->> 'reason',
          nullif(e.payload ->> 'lat', '')::numeric, nullif(e.payload ->> 'lng', '')::numeric,
          nullif(e.payload ->> 'accuracy_m', '')::numeric) || jsonb_build_object('ok', true);
        st := 'APPLIED';
      else
        st := 'REJECTED';
        res := jsonb_build_object('ok', false, 'error', 'UNKNOWN_EVENT');
      end if;
    exception when others then
      code := split_part(sqlerrm, ':', 1);
      -- The parcel moved on while the phone was offline (delivered, reassigned, already failed).
      st := case when code in ('NOT_YOUR_PARCEL', 'NOT_OUT_FOR_DELIVERY', 'NOT_FOUND', 'PICKUP_CLOSED',
                                 'ALREADY_SCANNED_COMPLETE_INSTEAD', 'NOT_PICKABLE') then 'CONFLICT' else 'REJECTED' end;
      res := jsonb_build_object('ok', false, 'error', left(code, 60));
    end;
    update public.sync_inbox set status = st, result = res, processed_at = now() where id = e.id;
    out := out || jsonb_build_object('client_event_id', e.client_event_id, 'status', st, 'result', res);
  end loop;
  return out;
end $$;

revoke all on function public.rider_attempt_failed(text, text, numeric, numeric, numeric, date) from public, anon;
grant execute on function public.rider_attempt_failed(text, text, numeric, numeric, numeric, date) to authenticated;
