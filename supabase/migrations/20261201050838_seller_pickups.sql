-- T-105 (FL-08): sellers ask us to collect booked parcels; admins see and work the queue.
-- Parcel states are NOT changed here: a parcel becomes PICKED only when a rider scans it (T-07x).

create type public.seller_pickup_status as enum ('REQUESTED', 'SCHEDULED', 'COLLECTED', 'CANCELLED');
create type public.pickup_slot as enum ('morning', 'afternoon', 'evening');

create table public.seller_pickups (
  id           uuid primary key default gen_random_uuid(),
  pickup_no    bigint generated always as identity unique,
  ref          text generated always as ('RXP-' || lpad(pickup_no::text, 6, '0')) stored,
  seller_id    uuid not null references public.sellers (id),
  pickup_date  date not null,
  slot         public.pickup_slot not null,
  address      text not null check (char_length(address) between 5 and 500),
  phone        text,
  note         text check (note is null or char_length(note) <= 300),
  status       public.seller_pickup_status not null default 'REQUESTED',
  parcel_count integer not null check (parcel_count between 1 and 200),
  created_by   uuid not null references public.profiles (id),
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now()
);
create index seller_pickups_seller_idx on public.seller_pickups (seller_id, created_at desc);
create index seller_pickups_open_idx on public.seller_pickups (pickup_date, slot) where status in ('REQUESTED', 'SCHEDULED');

create table public.seller_pickup_parcels (
  pickup_id uuid not null references public.seller_pickups (id) on delete cascade,
  parcel_id uuid not null references public.parcels (id),
  primary key (pickup_id, parcel_id)
);
create index seller_pickup_parcels_parcel_idx on public.seller_pickup_parcels (parcel_id);

alter table public.seller_pickups enable row level security;
alter table public.seller_pickup_parcels enable row level security;

-- Read: the seller's own people and admins. All writes go through the functions below.
create policy seller_pickups_read on public.seller_pickups for select to authenticated using (
  seller_id in (select private.my_seller_ids())
  or (select private.has_any_role(array['super_admin', 'admin']::public.app_role[]))
);
create policy seller_pickup_parcels_read on public.seller_pickup_parcels for select to authenticated using (
  pickup_id in (select id from public.seller_pickups)
);
revoke insert, update, delete on public.seller_pickups, public.seller_pickup_parcels from anon, authenticated;

-- Pakistan "today" and the same-day cut-off (12:00 PKT) live in one place.
create function private.pk_now() returns timestamp
language sql stable set search_path = '' as $$ select (now() at time zone 'Asia/Karachi') $$;

create function public.request_pickup(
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
    where spp.parcel_id = any (ids) and sp.status in ('REQUESTED', 'SCHEDULED')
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
create function public.cancel_pickup(p_pickup uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  r public.seller_pickups;
  admin boolean := private.has_any_role(array['super_admin', 'admin']::public.app_role[]);
begin
  if (select auth.uid()) is null then
    raise exception 'NOT_SIGNED_IN' using errcode = 'insufficient_privilege';
  end if;
  select * into r from public.seller_pickups where id = p_pickup for update;
  if not found or not (admin or r.seller_id in (select private.my_seller_ids())) then
    raise exception 'NOT_FOUND' using errcode = 'no_data_found';
  end if;
  if not (r.status = 'REQUESTED' or (admin and r.status = 'SCHEDULED')) then
    raise exception 'CANNOT_CANCEL' using errcode = 'check_violation';
  end if;
  update public.seller_pickups set status = 'CANCELLED', updated_at = now() where id = p_pickup;
  insert into public.audit_log (actor_id, action, entity_type, entity_id, old_value, new_value)
  values ((select auth.uid()), 'pickup.cancelled', 'seller_pickup', p_pickup::text,
          jsonb_build_object('status', r.status), jsonb_build_object('status', 'CANCELLED'));
end $$;

-- Admin moves a pickup forward: REQUESTED → SCHEDULED → COLLECTED. No skipping, no going back.
create function public.set_pickup_status(p_pickup uuid, p_status public.seller_pickup_status) returns void
language plpgsql security definer set search_path = '' as $$
declare
  r public.seller_pickups;
begin
  if not private.has_any_role(array['super_admin', 'admin']::public.app_role[]) then
    raise exception 'NOT_ALLOWED' using errcode = 'insufficient_privilege';
  end if;
  select * into r from public.seller_pickups where id = p_pickup for update;
  if not found then
    raise exception 'NOT_FOUND' using errcode = 'no_data_found';
  end if;
  if p_status = 'CANCELLED' then
    perform public.cancel_pickup(p_pickup);
    return;
  end if;
  if not ((r.status = 'REQUESTED' and p_status = 'SCHEDULED') or (r.status = 'SCHEDULED' and p_status = 'COLLECTED')) then
    raise exception 'BAD_STEP' using errcode = 'check_violation';
  end if;
  update public.seller_pickups set status = p_status, updated_at = now() where id = p_pickup;
  insert into public.audit_log (actor_id, action, entity_type, entity_id, old_value, new_value)
  values ((select auth.uid()), 'pickup.status', 'seller_pickup', p_pickup::text,
          jsonb_build_object('status', r.status), jsonb_build_object('status', p_status));
end $$;

revoke all on function public.request_pickup(text[], date, public.pickup_slot, text, uuid) from public, anon;
revoke all on function public.cancel_pickup(uuid) from public, anon;
revoke all on function public.set_pickup_status(uuid, public.seller_pickup_status) from public, anon;
revoke all on function private.pk_now() from public, anon;
grant execute on function public.request_pickup(text[], date, public.pickup_slot, text, uuid) to authenticated;
grant execute on function public.cancel_pickup(uuid) to authenticated;
grant execute on function public.set_pickup_status(uuid, public.seller_pickup_status) to authenticated;
grant execute on function private.pk_now() to authenticated;
