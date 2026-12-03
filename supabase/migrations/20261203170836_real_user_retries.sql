-- T-119: real-user retries. A double tap, or a retry after the answer was lost on a slow network,
-- used to show an error although the first press worked (pickup request, cancel, rider
-- "Delivered", rider "Failed attempt"). Now the same person repeating the same action within
-- 30 minutes gets the first result back with "repeat": true and nothing changes a second time.
-- No state edge, money rule or proof-of-delivery rule changes: these are replay checks only.
-- (Booking, bulk booking, counter booking, drop-off and the offline outbox were already safe.)

create or replace function public.rider_deliver(
  p_awb text, p_photo_path text, p_lat numeric, p_lng numeric, p_accuracy_m numeric,
  p_method public.pod_method, p_otp text default null
) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  p public.parcels;
  o public.delivery_otps;
  c public.hub_calls;
begin
  -- Replay (double tap, or a retry after the answer was lost on a slow network): the same rider
  -- delivered this parcel in the last 30 minutes. Report success again; change nothing.
  select * into p from public.parcels
  where awb = upper(btrim(p_awb)) and state = 'DELIVERED' and assigned_rider_id = (select auth.uid())
    and delivered_at > now() - interval '30 minutes';
  if found then
    return jsonb_build_object('ok', true, 'awb', p.awb, 'cod_minor', p.cod_amount_minor, 'repeat', true);
  end if;
  p := private.rider_parcel(p_awb);
  if split_part(coalesce(p_photo_path, ''), '/', 1) <> p.id::text
     or not exists (select 1 from storage.objects where bucket_id = 'pod-photos' and name = p_photo_path) then
    raise exception 'PHOTO_REQUIRED' using errcode = 'check_violation';
  end if;
  if p_lat is null or p_lng is null or abs(p_lat) > 90 or abs(p_lng) > 180
     or p_accuracy_m is null or p_accuracy_m <= 0 or p_accuracy_m > 100 then
    raise exception 'GPS_REQUIRED' using errcode = 'check_violation';
  end if;
  if p_method = 'EMAIL_OTP' then
    select * into o from public.delivery_otps
    where parcel_id = p.id and used_at is null and expires_at > now()
    order by created_at desc limit 1 for update;
    if not found then
      raise exception 'OTP_EXPIRED' using errcode = 'check_violation';
    end if;
    if o.attempts >= 5 then
      raise exception 'OTP_LOCKED' using errcode = 'check_violation';
    end if;
    if p_otp is null or private.otp_hash(p.id, btrim(p_otp)) <> o.code_hash then
      update public.delivery_otps set attempts = attempts + 1 where id = o.id;
      return jsonb_build_object('ok', false, 'error', 'OTP_WRONG', 'tries_left', 4 - o.attempts);
    end if;
    update public.delivery_otps set used_at = now() where id = o.id;
    update public.parcels set pod_method = 'EMAIL_OTP', pod_photo_path = p_photo_path, pod_lat = p_lat,
      pod_lng = p_lng, pod_accuracy_m = p_accuracy_m, delivered_at = now(), state = 'DELIVERED'
    where id = p.id;
  elsif p_method = 'HUB_CALL' then
    select * into c from public.hub_calls
    where parcel_id = p.id and confirmed and created_at > now() - interval '3 hours'
    order by created_at desc limit 1;
    if not found then
      raise exception 'HUB_CALL_REQUIRED' using errcode = 'check_violation';
    end if;
    update public.parcels set pod_method = 'HUB_CALL', pod_call_log_id = c.id::text, pod_receiver_name = c.receiver_name,
      pod_photo_path = p_photo_path, pod_lat = p_lat, pod_lng = p_lng, pod_accuracy_m = p_accuracy_m,
      delivered_at = now(), state = 'DELIVERED'
    where id = p.id;
  else
    raise exception 'BAD_METHOD' using errcode = 'check_violation';
  end if;
  insert into public.parcel_events (parcel_id, event_type, actor_id, lat, lng, accuracy_m, occurred_at, payload)
  values (p.id, 'delivered', (select auth.uid()), p_lat, p_lng, p_accuracy_m, now(),
          jsonb_build_object('method', p_method));
  return jsonb_build_object('ok', true, 'awb', p.awb, 'cod_minor', p.cod_amount_minor);
end $$;

create or replace function public.seller_cancel_parcel(p_awb text, p_reason text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  p public.parcels := private.my_parcel(p_awb);
  why text := btrim(coalesce(p_reason, ''));
begin
  if char_length(why) not between 3 and 300 then
    raise exception 'REASON_REQUIRED' using errcode = 'check_violation';
  end if;
  -- Replay: this seller already cancelled it in the last 30 minutes. Report success again.
  if p.state = 'CANCELLED' and exists (
    select 1 from public.parcel_events e
    where e.parcel_id = p.id and e.event_type = 'seller_cancelled'
      and e.actor_id = (select auth.uid()) and e.occurred_at > now() - interval '30 minutes'
  ) then
    return jsonb_build_object('ok', true, 'awb', p.awb, 'repeat', true);
  end if;
  if p.state not in ('BOOKED', 'CONFIRMED', 'PICKUP_FAILED') then
    raise exception 'NOT_CANCELLABLE:%', p.state using errcode = 'check_violation';
  end if;
  update public.parcels set state = 'CANCELLED' where id = p.id;
  update public.buyer_links set expires_at = now() where parcel_id = p.id and expires_at > now();
  insert into public.parcel_events (parcel_id, event_type, from_state, to_state, actor_id, occurred_at, payload)
  values (p.id, 'seller_cancelled', p.state, 'CANCELLED', (select auth.uid()), now(), jsonb_build_object('reason', why));
  insert into public.audit_log (actor_id, action, entity_type, entity_id, old_value, new_value)
  values ((select auth.uid()), 'seller_cancel', 'parcel', p.id::text, jsonb_build_object('state', p.state),
    jsonb_build_object('state', 'CANCELLED', 'reason', why));
  return jsonb_build_object('ok', true, 'awb', p.awb);
end $$;

create or replace function public.rider_attempt_failed(p_awb text, p_reason text, p_lat numeric default null,
  p_lng numeric default null, p_accuracy_m numeric default null) returns void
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
  update public.parcels set state = 'ATTEMPT_FAILED' where id = p.id;
  insert into public.parcel_events (parcel_id, event_type, actor_id, reason_code, lat, lng, accuracy_m, occurred_at)
  values (p.id, 'attempt_failed', (select auth.uid()), p_reason, p_lat, p_lng, p_accuracy_m, now());
end $$;

create or replace function public.request_pickup(
  p_awbs text[], p_date date, p_slot public.pickup_slot, p_note text default null, p_seller uuid default null
) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  sid uuid := private.booking_seller(p_seller);
  s record;
  ids uuid[];
  n int;
  pid uuid;
  pref text;
  today date := private.pk_now()::date;
begin
  if p_awbs is null or cardinality(p_awbs) = 0 then
    raise exception 'NO_PARCELS' using errcode = 'check_violation';
  end if;
  if cardinality(p_awbs) > 200 then
    raise exception 'TOO_MANY_PARCELS' using errcode = 'check_violation';
  end if;
  if p_date is null or p_date < today or p_date > today + 7 then
    raise exception 'BAD_DATE' using errcode = 'check_violation';
  end if;
  if p_date = today and private.pk_now()::time >= time '12:00' then
    raise exception 'SAME_DAY_CUTOFF' using errcode = 'check_violation';
  end if;
  if p_slot is null then
    raise exception 'BAD_SLOT' using errcode = 'check_violation';
  end if;

  select business_name, pickup_address, phone into s from public.sellers where id = sid;
  if s.pickup_address is null or char_length(s.pickup_address) < 5 then
    raise exception 'NO_PICKUP_ADDRESS' using errcode = 'check_violation';
  end if;

  select array_agg(p.id), count(*) into ids, n
  from (select distinct unnest(p_awbs) as awb) w
  join public.parcels p on p.awb = w.awb and p.seller_id = sid and p.state in ('BOOKED', 'CONFIRMED');
  perform 1 from public.parcels where id = any (ids) for update;
  if n is null or n <> (select count(distinct x) from unnest(p_awbs) x) then
    raise exception 'PARCEL_NOT_READY' using errcode = 'check_violation';
  end if;
  -- Replay: exactly these parcels were already requested for the same day and slot in the last
  -- 30 minutes (double click, or a retry after a lost answer). Return that request again.
  select sp.id, sp.ref into pid, pref from public.seller_pickups sp
  where sp.seller_id = sid and sp.status <> 'CANCELLED' and sp.pickup_date = p_date and sp.slot = p_slot
    and sp.created_at > now() - interval '30 minutes'
    and (select count(*) from public.seller_pickup_parcels x where x.pickup_id = sp.id) = n
    and not exists (select 1 from unnest(ids) i
                    where not exists (select 1 from public.seller_pickup_parcels x where x.pickup_id = sp.id and x.parcel_id = i))
  order by sp.created_at desc limit 1;
  if pid is not null then
    return jsonb_build_object('id', pid, 'ref', pref, 'parcels', n, 'repeat', true);
  end if;
  if exists (
    select 1 from public.seller_pickup_parcels spp
    join public.seller_pickups sp on sp.id = spp.pickup_id
    where spp.parcel_id = any (ids) and sp.status <> 'CANCELLED'
  ) then
    raise exception 'ALREADY_IN_PICKUP' using errcode = 'unique_violation';
  end if;

  insert into public.seller_pickups (seller_id, pickup_date, slot, address, phone, note, parcel_count, created_by)
  values (sid, p_date, p_slot, s.pickup_address, s.phone, nullif(btrim(p_note), ''), n, (select auth.uid()))
  returning id, ref into pid, pref;
  insert into public.seller_pickup_parcels (pickup_id, parcel_id) select pid, unnest(ids);
  insert into public.audit_log (actor_id, action, entity_type, entity_id, new_value)
  values ((select auth.uid()), 'pickup.requested', 'seller_pickup', pid::text,
          jsonb_build_object('ref', pref, 'seller', sid, 'date', p_date, 'slot', p_slot, 'parcels', n));
  return jsonb_build_object('id', pid, 'ref', pref, 'parcels', n);
end $$;
