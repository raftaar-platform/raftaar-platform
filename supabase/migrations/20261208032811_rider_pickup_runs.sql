-- T-063 (FL pickup runs): the rider's seller-pickup run.
-- Assign: admin, or hub staff at the rider's home hub. The rider sees his pickups, scans each
-- parcel (BOOKED/CONFIRMED/PICKUP_FAILED -> CONFIRMED -> PICKED, existing transitions only), and
-- the seller signs on the phone. Parcels not handed over go to PICKUP_FAILED; a pickup where the
-- seller was closed or not ready is FAILED and the seller can ask again (request_pickup now
-- accepts PICKUP_FAILED parcels).

alter table public.seller_pickups
  add column assigned_rider_id uuid references public.riders (profile_id),
  add column assigned_at timestamptz,
  add column signer_name text check (signer_name is null or char_length(signer_name) between 2 and 80),
  add column signature_path text,
  add column collected_at timestamptz,
  add column failed_reason text,
  add column failed_at timestamptz;
create index seller_pickups_rider_idx on public.seller_pickups (assigned_rider_id, pickup_date)
  where status = 'SCHEDULED';

create policy seller_pickups_rider_read on public.seller_pickups for select to authenticated using (
  assigned_rider_id = (select auth.uid()));

-- Seller signatures: private; only the assigned rider of a scheduled pickup uploads, once.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('pickup-signatures', 'pickup-signatures', false, 1048576, array['image/png'])
on conflict (id) do nothing;
create policy pickup_signatures_upload on storage.objects for insert to authenticated with check (
  bucket_id = 'pickup-signatures' and exists (
    select 1 from public.seller_pickups sp
    where sp.id::text = (storage.foldername(name))[1]
      and sp.assigned_rider_id = (select auth.uid()) and sp.status = 'SCHEDULED'));
create policy pickup_signatures_read on storage.objects for select to authenticated using (
  bucket_id = 'pickup-signatures' and exists (
    select 1 from public.seller_pickups sp
    where sp.id::text = (storage.foldername(name))[1]
      and (sp.assigned_rider_id = (select auth.uid()) or sp.seller_id in (select private.my_seller_ids())
           or (select private.has_any_role(array['super_admin', 'admin']::public.app_role[])))));

-- The pickup, locked, if the caller is its rider and it is still open.
create function private.my_open_pickup(p_pickup uuid) returns public.seller_pickups
language plpgsql security definer set search_path = '' as $$
declare
  sp public.seller_pickups;
begin
  select * into sp from public.seller_pickups where id = p_pickup for update;
  if not found or sp.assigned_rider_id is distinct from (select auth.uid()) then
    raise exception 'NOT_FOUND' using errcode = 'no_data_found';
  end if;
  return sp;
end $$;

-- Move a parcel to PICKUP_FAILED through the existing transitions.
create function private.parcel_pickup_failed(p_parcel uuid, p_reason text, p_lat numeric, p_lng numeric, p_acc numeric)
returns void language plpgsql security definer set search_path = '' as $$
declare
  st public.parcel_state;
begin
  select state into st from public.parcels where id = p_parcel for update;
  if st = 'BOOKED' then
    update public.parcels set state = 'CONFIRMED' where id = p_parcel;
    st := 'CONFIRMED';
  end if;
  if st = 'CONFIRMED' then
    update public.parcels set state = 'PICKUP_FAILED' where id = p_parcel;
    insert into public.parcel_events (parcel_id, event_type, actor_id, reason_code, lat, lng, accuracy_m, occurred_at)
    values (p_parcel, 'pickup_failed', (select auth.uid()), p_reason, p_lat, p_lng, p_acc, now());
  end if;
end $$;

create function public.assign_pickup_rider(p_pickup uuid, p_rider uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  sp public.seller_pickups;
  home uuid;
  me uuid := (select auth.uid());
begin
  select home_node_id into home from public.riders where profile_id = p_rider and active;
  if home is null then
    raise exception 'RIDER_NOT_ACTIVE' using errcode = 'check_violation';
  end if;
  if not (private.has_any_role(array['super_admin', 'admin']::public.app_role[]) or private.can_work_node(home)) then
    raise exception 'NOT_ALLOWED' using errcode = 'insufficient_privilege';
  end if;
  select * into sp from public.seller_pickups where id = p_pickup for update;
  if not found then
    raise exception 'NOT_FOUND' using errcode = 'no_data_found';
  end if;
  if sp.status = 'SCHEDULED' and sp.assigned_rider_id = p_rider then
    return jsonb_build_object('ref', sp.ref, 'repeat', true);
  end if;
  if sp.status not in ('REQUESTED', 'SCHEDULED') then
    raise exception 'PICKUP_CLOSED' using errcode = 'check_violation';
  end if;
  if exists (select 1 from public.parcel_events e join public.seller_pickup_parcels spp on spp.parcel_id = e.parcel_id
             where spp.pickup_id = sp.id and e.event_type = 'picked_up') then
    raise exception 'PICKUP_STARTED' using errcode = 'check_violation';
  end if;
  update public.seller_pickups set status = 'SCHEDULED', assigned_rider_id = p_rider, assigned_at = now(), updated_at = now()
  where id = sp.id;
  insert into public.audit_log (actor_id, action, entity_type, entity_id, old_value, new_value)
  values (me, 'pickup.assign', 'seller_pickup', sp.id::text,
    jsonb_build_object('status', sp.status, 'rider', sp.assigned_rider_id), jsonb_build_object('status', 'SCHEDULED', 'rider', p_rider));
  return jsonb_build_object('ref', sp.ref, 'repeat', false);
end $$;

-- The rider's pickups for today and earlier days still open (and tomorrow, to plan), with parcels.
create function public.rider_my_pickups() returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object(
      'id', sp.id, 'ref', sp.ref, 'date', sp.pickup_date, 'slot', sp.slot, 'seller', s.business_name,
      'address', sp.address, 'phone', sp.phone, 'note', sp.note,
      'parcels', (select coalesce(jsonb_agg(jsonb_build_object('awb', p.awb, 'state', p.state,
                    'picked', p.state not in ('BOOKED', 'CONFIRMED', 'PICKUP_FAILED')) order by p.awb), '[]'::jsonb)
                  from public.seller_pickup_parcels spp join public.parcels p on p.id = spp.parcel_id
                  where spp.pickup_id = sp.id))
    order by sp.pickup_date, sp.slot), '[]'::jsonb)
  from public.seller_pickups sp join public.sellers s on s.id = sp.seller_id
  where sp.assigned_rider_id = (select auth.uid()) and sp.status = 'SCHEDULED'
    and sp.pickup_date <= private.pk_now()::date + 1
$$;

create function public.rider_pickup_scan(p_pickup uuid, p_awb text, p_lat numeric default null,
  p_lng numeric default null, p_accuracy_m numeric default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  sp public.seller_pickups := private.my_open_pickup(p_pickup);
  p public.parcels;
begin
  if sp.status <> 'SCHEDULED' then
    raise exception 'PICKUP_CLOSED' using errcode = 'check_violation';
  end if;
  select p2.* into p from public.parcels p2 join public.seller_pickup_parcels spp on spp.parcel_id = p2.id
  where spp.pickup_id = sp.id and p2.awb = upper(btrim(coalesce(p_awb, ''))) for update of p2;
  if not found then
    raise exception 'NOT_IN_THIS_PICKUP' using errcode = 'check_violation';
  end if;
  if p.state = 'PICKED' then
    return jsonb_build_object('awb', p.awb, 'repeat', true);
  end if;
  if p.state not in ('BOOKED', 'CONFIRMED', 'PICKUP_FAILED') then
    raise exception 'NOT_PICKABLE' using errcode = 'check_violation';
  end if;
  if p.state in ('BOOKED', 'PICKUP_FAILED') then
    update public.parcels set state = 'CONFIRMED' where id = p.id;
  end if;
  update public.parcels set state = 'PICKED' where id = p.id;
  insert into public.parcel_events (parcel_id, event_type, actor_id, lat, lng, accuracy_m, occurred_at, payload)
  values (p.id, 'picked_up', (select auth.uid()), p_lat, p_lng, p_accuracy_m, now(), jsonb_build_object('pickup', sp.id));
  return jsonb_build_object('awb', p.awb, 'repeat', false,
    'left', (select count(*) from public.seller_pickup_parcels spp join public.parcels x on x.id = spp.parcel_id
             where spp.pickup_id = sp.id and x.state in ('BOOKED', 'CONFIRMED', 'PICKUP_FAILED')));
end $$;

-- Seller signs; unscanned parcels go to PICKUP_FAILED ('not_handed_over'); the pickup is COLLECTED.
create function public.rider_complete_pickup(p_pickup uuid, p_signer_name text, p_signature_path text,
  p_lat numeric default null, p_lng numeric default null, p_accuracy_m numeric default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  sp public.seller_pickups := private.my_open_pickup(p_pickup);
  picked int;
  missing int := 0;
  x uuid;
begin
  if sp.status = 'COLLECTED' then
    return jsonb_build_object('ref', sp.ref, 'repeat', true);
  end if;
  if sp.status <> 'SCHEDULED' then
    raise exception 'PICKUP_CLOSED' using errcode = 'check_violation';
  end if;
  if char_length(btrim(coalesce(p_signer_name, ''))) < 2 then
    raise exception 'SIGNER_NAME_REQUIRED' using errcode = 'check_violation';
  end if;
  if p_signature_path is null or split_part(p_signature_path, '/', 1) <> sp.id::text
     or not exists (select 1 from storage.objects where bucket_id = 'pickup-signatures' and name = p_signature_path) then
    raise exception 'SIGNATURE_REQUIRED' using errcode = 'check_violation';
  end if;
  select count(*) into picked from public.seller_pickup_parcels spp join public.parcels p on p.id = spp.parcel_id
  where spp.pickup_id = sp.id and p.state not in ('BOOKED', 'CONFIRMED', 'PICKUP_FAILED');
  if picked = 0 then
    raise exception 'NOTHING_SCANNED' using errcode = 'check_violation';
  end if;
  for x in select spp.parcel_id from public.seller_pickup_parcels spp join public.parcels p on p.id = spp.parcel_id
           where spp.pickup_id = sp.id and p.state in ('BOOKED', 'CONFIRMED') loop
    perform private.parcel_pickup_failed(x, 'not_handed_over', p_lat, p_lng, p_accuracy_m);
    missing := missing + 1;
  end loop;
  update public.seller_pickups set status = 'COLLECTED', signer_name = btrim(p_signer_name),
    signature_path = p_signature_path, collected_at = now(), updated_at = now() where id = sp.id;
  insert into public.audit_log (actor_id, action, entity_type, entity_id, new_value)
  values ((select auth.uid()), 'pickup.collected', 'seller_pickup', sp.id::text,
    jsonb_build_object('picked', picked, 'not_handed_over', missing, 'signer', btrim(p_signer_name)));
  return jsonb_build_object('ref', sp.ref, 'repeat', false, 'picked', picked, 'not_handed_over', missing);
end $$;

-- Nothing could be collected: every parcel goes to PICKUP_FAILED and the pickup is FAILED.
create function public.rider_pickup_failed(p_pickup uuid, p_reason text, p_lat numeric default null,
  p_lng numeric default null, p_accuracy_m numeric default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  sp public.seller_pickups := private.my_open_pickup(p_pickup);
  x uuid;
begin
  if sp.status = 'FAILED' then
    return jsonb_build_object('ref', sp.ref, 'repeat', true);
  end if;
  if sp.status <> 'SCHEDULED' then
    raise exception 'PICKUP_CLOSED' using errcode = 'check_violation';
  end if;
  if p_reason not in ('seller_closed', 'not_ready', 'seller_unreachable', 'address_wrong', 'seller_refused', 'other') then
    raise exception 'REASON_REQUIRED' using errcode = 'check_violation';
  end if;
  if exists (select 1 from public.seller_pickup_parcels spp join public.parcels p on p.id = spp.parcel_id
             where spp.pickup_id = sp.id and p.state not in ('BOOKED', 'CONFIRMED', 'PICKUP_FAILED')) then
    raise exception 'ALREADY_SCANNED_COMPLETE_INSTEAD' using errcode = 'check_violation';
  end if;
  for x in select parcel_id from public.seller_pickup_parcels where pickup_id = sp.id loop
    perform private.parcel_pickup_failed(x, p_reason, p_lat, p_lng, p_accuracy_m);
  end loop;
  update public.seller_pickups set status = 'FAILED', failed_reason = p_reason, failed_at = now(), updated_at = now()
  where id = sp.id;
  insert into public.audit_log (actor_id, action, entity_type, entity_id, new_value)
  values ((select auth.uid()), 'pickup.failed', 'seller_pickup', sp.id::text, jsonb_build_object('reason', p_reason));
  return jsonb_build_object('ref', sp.ref, 'repeat', false);
end $$;

revoke all on function private.my_open_pickup(uuid), private.parcel_pickup_failed(uuid, text, numeric, numeric, numeric)
  from public, anon, authenticated;
revoke all on function public.assign_pickup_rider(uuid, uuid), public.rider_my_pickups(),
  public.rider_pickup_scan(uuid, text, numeric, numeric, numeric),
  public.rider_complete_pickup(uuid, text, text, numeric, numeric, numeric),
  public.rider_pickup_failed(uuid, text, numeric, numeric, numeric) from public, anon;
grant execute on function public.assign_pickup_rider(uuid, uuid), public.rider_my_pickups(),
  public.rider_pickup_scan(uuid, text, numeric, numeric, numeric),
  public.rider_complete_pickup(uuid, text, text, numeric, numeric, numeric),
  public.rider_pickup_failed(uuid, text, numeric, numeric, numeric) to authenticated;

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
  join public.parcels p on p.awb = w.awb and p.seller_id = sid and p.state in ('BOOKED', 'CONFIRMED', 'PICKUP_FAILED');
  perform 1 from public.parcels where id = any (ids) for update;
  if n is null or n <> (select count(distinct x) from unnest(p_awbs) x) then
    raise exception 'PARCEL_NOT_READY' using errcode = 'check_violation';
  end if;
  -- Replay: exactly these parcels were already requested for the same day and slot in the last
  -- 30 minutes (double click, or a retry after a lost answer). Return that request again.
  select sp.id, sp.ref into pid, pref from public.seller_pickups sp
  where sp.seller_id = sid and sp.status not in ('CANCELLED', 'FAILED') and sp.pickup_date = p_date and sp.slot = p_slot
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
    where spp.parcel_id = any (ids) and sp.status not in ('CANCELLED', 'FAILED')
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
