-- T-105 follow-up: a parcel in a COLLECTED pickup cannot be asked for again (until the
-- rider scan moves it to PICKED, its state is still BOOKED, so the pickup itself is the guard).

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

  -- lock the parcels so two requests cannot claim the same parcel at once
  select array_agg(p.id), count(*) into ids, n
  from (select distinct unnest(p_awbs) as awb) w
  join public.parcels p on p.awb = w.awb and p.seller_id = sid and p.state in ('BOOKED', 'CONFIRMED');
  perform 1 from public.parcels where id = any (ids) for update;
  if n is null or n <> (select count(distinct x) from unnest(p_awbs) x) then
    raise exception 'PARCEL_NOT_READY' using errcode = 'check_violation';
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

-- Seller cancels while not yet scheduled; admins may cancel any open pickup.
