-- T-023: linehaul — crates with tamper seals, bus manifests, lock at departure,
-- seal check and piece count on arrival (FL-11..14, BR-03 manifest locks at departure).
--
-- Flow: parcels IN_HUB at the origin gateway -> packed into a crate -> crate sealed
-- (numbered tamper seal) -> sealed crates added to a manifest for one bus -> manifest
-- locked at departure (parcels IN_TRANSIT, nothing can be added or removed) -> at the
-- destination each crate's seal is checked and every parcel scanned out (DEST_HUB);
-- anything missing or extra is reported as an exception.

create table public.transport_operators (
  id            uuid primary key default gen_random_uuid(),
  name          text not null unique,
  contact_phone text check (contact_phone ~ '^\+[1-9][0-9]{7,14}$'),
  active        boolean not null default true,
  created_at    timestamptz not null default now()
);

create table public.corridors (
  id                    uuid primary key default gen_random_uuid(),
  origin_node_id        uuid not null references public.nodes (id),
  destination_node_id   uuid not null references public.nodes (id),
  operator_id           uuid references public.transport_operators (id),
  planned_transit_hours numeric(5, 1) not null check (planned_transit_hours > 0),
  active                boolean not null default true,
  unique (origin_node_id, destination_node_id, operator_id),
  check (origin_node_id <> destination_node_id)
);

create type public.crate_status as enum ('OPEN', 'SEALED', 'IN_TRANSIT', 'RECEIVED');

create sequence private.crate_seq;
create sequence private.manifest_seq;

create table public.crates (
  id                  uuid primary key default gen_random_uuid(),
  code                text not null unique,
  origin_node_id      uuid not null references public.nodes (id),
  destination_node_id uuid not null references public.nodes (id),
  status              public.crate_status not null default 'OPEN',
  seal_number         text check (seal_number ~ '^[A-Z0-9-]{4,30}$'),
  sealed_by           uuid references public.profiles (id),
  sealed_at           timestamptz,
  received_by         uuid references public.profiles (id),
  received_at         timestamptz,
  seal_intact         boolean,
  created_by          uuid references public.profiles (id),
  created_at          timestamptz not null default now(),
  check (origin_node_id <> destination_node_id),
  constraint sealed_has_seal check (status = 'OPEN' or (seal_number is not null and sealed_at is not null))
);
create index crates_origin_idx on public.crates (origin_node_id, status);
create index crates_destination_idx on public.crates (destination_node_id, status);

create table public.crate_parcels (
  crate_id   uuid not null references public.crates (id) on delete restrict,
  parcel_id  uuid not null references public.parcels (id) on delete restrict,
  added_by   uuid references public.profiles (id),
  added_at   timestamptz not null default now(),
  primary key (crate_id, parcel_id)
);
create index crate_parcels_parcel_idx on public.crate_parcels (parcel_id);

create type public.manifest_status as enum ('DRAFT', 'LOCKED', 'ARRIVED');

create table public.manifests (
  id                  uuid primary key default gen_random_uuid(),
  code                text not null unique,
  corridor_id         uuid not null references public.corridors (id),
  vehicle_number      text not null check (length(trim(vehicle_number)) between 3 and 20),
  driver_name         text,
  driver_phone        text check (driver_phone ~ '^\+[1-9][0-9]{7,14}$'),
  status              public.manifest_status not null default 'DRAFT',
  planned_departure   timestamptz,
  locked_by           uuid references public.profiles (id),
  locked_at           timestamptz,
  arrived_at          timestamptz,
  created_by          uuid references public.profiles (id),
  created_at          timestamptz not null default now(),
  constraint locked_has_time check (status = 'DRAFT' or locked_at is not null)
);

create table public.manifest_crates (
  manifest_id  uuid not null references public.manifests (id) on delete restrict,
  crate_id     uuid not null references public.crates (id) on delete restrict,
  added_at     timestamptz not null default now(),
  primary key (manifest_id, crate_id)
);
create unique index manifest_crates_crate_key on public.manifest_crates (crate_id);

create table public.linehaul_exceptions (
  id           bigint generated always as identity primary key,
  kind         text not null check (kind in ('SEAL_MISMATCH', 'MISSING_PARCEL', 'EXTRA_PARCEL')),
  crate_id     uuid references public.crates (id),
  parcel_id    uuid references public.parcels (id),
  node_id      uuid not null references public.nodes (id),
  details      jsonb not null default '{}'::jsonb,
  reported_by  uuid references public.profiles (id),
  resolved_at  timestamptz,
  created_at   timestamptz not null default now()
);
create index linehaul_exceptions_open_idx on public.linehaul_exceptions (node_id) where resolved_at is null;

-- ---------------------------------------------------------------------------
-- Guards: a sealed crate and a locked manifest cannot change (BR-03)
-- ---------------------------------------------------------------------------
create function private.crate_contents_guard() returns trigger
language plpgsql set search_path = '' as $$
declare
  st public.crate_status;
  cid uuid := coalesce(new.crate_id, old.crate_id);
begin
  select status into st from public.crates where id = cid;
  if st <> 'OPEN' then
    raise exception 'CRATE_SEALED: crate contents cannot change after sealing' using errcode = 'check_violation';
  end if;
  return coalesce(new, old);
end $$;
create trigger crate_parcels_guard before insert or update or delete on public.crate_parcels
  for each row execute function private.crate_contents_guard();

create function private.manifest_contents_guard() returns trigger
language plpgsql set search_path = '' as $$
declare
  st public.manifest_status;
  mid uuid := coalesce(new.manifest_id, old.manifest_id);
begin
  select status into st from public.manifests where id = mid;
  if st <> 'DRAFT' then
    raise exception 'MANIFEST_LOCKED: nothing can be added or removed after departure' using errcode = 'check_violation';
  end if;
  return coalesce(new, old);
end $$;
create trigger manifest_crates_guard before insert or update or delete on public.manifest_crates
  for each row execute function private.manifest_contents_guard();

create function private.manifest_header_guard() returns trigger
language plpgsql set search_path = '' as $$
begin
  if old.status <> 'DRAFT' and (
       new.corridor_id <> old.corridor_id or new.vehicle_number <> old.vehicle_number
       or new.driver_phone is distinct from old.driver_phone or new.locked_at is distinct from old.locked_at
     ) then
    raise exception 'MANIFEST_LOCKED: header cannot change after departure' using errcode = 'check_violation';
  end if;
  if old.status = 'ARRIVED' and new.status <> 'ARRIVED' then
    raise exception 'MANIFEST_ARRIVED is final' using errcode = 'check_violation';
  end if;
  return new;
end $$;
create trigger manifests_header_guard before update on public.manifests
  for each row execute function private.manifest_header_guard();

create trigger linehaul_exceptions_no_delete before delete on public.linehaul_exceptions
  for each row execute function private.forbid_update_delete();

-- ---------------------------------------------------------------------------
-- RPCs (staff only; every one checks the caller works at the right node)
-- ---------------------------------------------------------------------------
create function private.works_at(p_node uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.role_assignments ra
    where ra.profile_id = (select auth.uid()) and ra.revoked_at is null and ra.node_id = p_node
      and ra.role in ('hub_manager', 'hub_staff')
  );
$$;

create function public.create_crate(p_origin uuid, p_destination uuid) returns public.crates
language plpgsql security definer set search_path = '' as $$
declare
  c public.crates%rowtype;
  origin_code text;
begin
  if not private.works_at(p_origin) then
    raise exception 'NOT_STAFF_AT_THIS_NODE' using errcode = 'insufficient_privilege';
  end if;
  select split_part(code, '-', 1) into origin_code from public.nodes where id = p_origin;
  insert into public.crates (code, origin_node_id, destination_node_id, created_by)
  values ('CR-' || origin_code || '-' || lpad(nextval('private.crate_seq')::text, 6, '0'),
          p_origin, p_destination, (select auth.uid()))
  returning * into c;
  return c;
end $$;

create function public.add_parcel_to_crate(p_crate uuid, p_awb text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  c public.crates%rowtype;
  p public.parcels%rowtype;
begin
  select * into c from public.crates where id = p_crate for update;
  if not found then raise exception 'CRATE_NOT_FOUND' using errcode = 'no_data_found'; end if;
  if not private.works_at(c.origin_node_id) then
    raise exception 'NOT_STAFF_AT_THIS_NODE' using errcode = 'insufficient_privilege';
  end if;
  select * into p from public.parcels where awb = upper(replace(p_awb, ' ', ''));
  if not found then raise exception 'AWB_NOT_FOUND' using errcode = 'no_data_found'; end if;
  if p.state <> 'IN_HUB' or p.current_node_id is distinct from c.origin_node_id then
    raise exception 'PARCEL_NOT_IN_THIS_HUB: % is %', p.awb, p.state using errcode = 'check_violation';
  end if;
  if exists (select 1 from public.crate_parcels cp join public.crates x on x.id = cp.crate_id
             where cp.parcel_id = p.id and x.status <> 'RECEIVED') then
    raise exception 'PARCEL_ALREADY_IN_A_CRATE: %', p.awb using errcode = 'unique_violation';
  end if;
  insert into public.crate_parcels (crate_id, parcel_id, added_by) values (c.id, p.id, (select auth.uid()));
  insert into public.parcel_events (parcel_id, event_type, node_id, actor_id, occurred_at, payload)
  values (p.id, 'crated', c.origin_node_id, (select auth.uid()), now(), jsonb_build_object('crate', c.code));
  return p.id;
end $$;

create function public.seal_crate(p_crate uuid, p_seal_number text) returns public.crates
language plpgsql security definer set search_path = '' as $$
declare
  c public.crates%rowtype;
begin
  select * into c from public.crates where id = p_crate for update;
  if not found then raise exception 'CRATE_NOT_FOUND' using errcode = 'no_data_found'; end if;
  if not private.works_at(c.origin_node_id) then
    raise exception 'NOT_STAFF_AT_THIS_NODE' using errcode = 'insufficient_privilege';
  end if;
  if c.status <> 'OPEN' then raise exception 'CRATE_ALREADY_SEALED' using errcode = 'check_violation'; end if;
  if not exists (select 1 from public.crate_parcels where crate_id = c.id) then
    raise exception 'CRATE_EMPTY' using errcode = 'check_violation';
  end if;
  update public.crates
  set status = 'SEALED', seal_number = upper(trim(p_seal_number)), sealed_by = (select auth.uid()), sealed_at = now()
  where id = c.id returning * into c;
  return c;
end $$;

create function public.create_manifest(p_corridor uuid, p_vehicle text, p_driver_name text, p_driver_phone text)
returns public.manifests
language plpgsql security definer set search_path = '' as $$
declare
  co public.corridors%rowtype;
  m public.manifests%rowtype;
  origin_code text;
begin
  select * into co from public.corridors where id = p_corridor and active;
  if not found then raise exception 'CORRIDOR_NOT_FOUND' using errcode = 'no_data_found'; end if;
  if not private.works_at(co.origin_node_id) then
    raise exception 'NOT_STAFF_AT_THIS_NODE' using errcode = 'insufficient_privilege';
  end if;
  select split_part(code, '-', 1) into origin_code from public.nodes where id = co.origin_node_id;
  insert into public.manifests (code, corridor_id, vehicle_number, driver_name, driver_phone, created_by)
  values ('MF-' || origin_code || '-' || to_char(now(), 'YYMMDD') || '-' || lpad(nextval('private.manifest_seq')::text, 4, '0'),
          co.id, upper(trim(p_vehicle)), p_driver_name, p_driver_phone, (select auth.uid()))
  returning * into m;
  return m;
end $$;

create function public.add_crate_to_manifest(p_manifest uuid, p_crate uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  m public.manifests%rowtype;
  co public.corridors%rowtype;
  c public.crates%rowtype;
begin
  select * into m from public.manifests where id = p_manifest;
  select * into co from public.corridors where id = m.corridor_id;
  select * into c from public.crates where id = p_crate;
  if m.id is null or c.id is null then raise exception 'NOT_FOUND' using errcode = 'no_data_found'; end if;
  if not private.works_at(co.origin_node_id) then
    raise exception 'NOT_STAFF_AT_THIS_NODE' using errcode = 'insufficient_privilege';
  end if;
  if c.status <> 'SEALED' then raise exception 'CRATE_NOT_SEALED' using errcode = 'check_violation'; end if;
  if c.origin_node_id <> co.origin_node_id or c.destination_node_id <> co.destination_node_id then
    raise exception 'CRATE_WRONG_CORRIDOR' using errcode = 'check_violation';
  end if;
  insert into public.manifest_crates (manifest_id, crate_id) values (m.id, c.id);
end $$;

-- Departure: lock the manifest; crates and parcels go IN_TRANSIT.
create function public.lock_manifest(p_manifest uuid) returns public.manifests
language plpgsql security definer set search_path = '' as $$
declare
  m public.manifests%rowtype;
  co public.corridors%rowtype;
begin
  select * into m from public.manifests where id = p_manifest for update;
  if not found then raise exception 'MANIFEST_NOT_FOUND' using errcode = 'no_data_found'; end if;
  select * into co from public.corridors where id = m.corridor_id;
  if not private.works_at(co.origin_node_id) then
    raise exception 'NOT_STAFF_AT_THIS_NODE' using errcode = 'insufficient_privilege';
  end if;
  if m.status <> 'DRAFT' then raise exception 'MANIFEST_ALREADY_LOCKED' using errcode = 'check_violation'; end if;
  if not exists (select 1 from public.manifest_crates where manifest_id = m.id) then
    raise exception 'MANIFEST_EMPTY' using errcode = 'check_violation';
  end if;

  update public.parcels p set state = 'IN_TRANSIT'
  from public.crate_parcels cp join public.manifest_crates mc on mc.crate_id = cp.crate_id
  where mc.manifest_id = m.id and cp.parcel_id = p.id;

  update public.crates c set status = 'IN_TRANSIT'
  from public.manifest_crates mc where mc.manifest_id = m.id and mc.crate_id = c.id;

  update public.manifests set status = 'LOCKED', locked_by = (select auth.uid()), locked_at = now()
  where id = m.id returning * into m;
  return m;
end $$;

-- Arrival: check the seal and scan every parcel out of the crate.
create function public.receive_crate(p_crate uuid, p_seal_number text, p_scanned_awbs text[])
returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  c public.crates%rowtype;
  intact boolean;
  scanned text[] := array(select distinct upper(replace(a, ' ', '')) from unnest(p_scanned_awbs) a);
  expected text[];
  missing text[];
  extra text[];
  mid uuid;
begin
  select * into c from public.crates where id = p_crate for update;
  if not found then raise exception 'CRATE_NOT_FOUND' using errcode = 'no_data_found'; end if;
  if not private.works_at(c.destination_node_id) then
    raise exception 'NOT_STAFF_AT_THIS_NODE' using errcode = 'insufficient_privilege';
  end if;
  if c.status <> 'IN_TRANSIT' then raise exception 'CRATE_NOT_IN_TRANSIT' using errcode = 'check_violation'; end if;

  intact := upper(trim(p_seal_number)) = c.seal_number;
  select array_agg(p.awb order by p.awb) into expected
  from public.crate_parcels cp join public.parcels p on p.id = cp.parcel_id where cp.crate_id = c.id;
  missing := array(select unnest(expected) except select unnest(scanned));
  extra   := array(select unnest(scanned) except select unnest(expected));

  -- parcels that arrived move to the destination hub
  update public.parcels p set state = 'DEST_HUB', current_node_id = c.destination_node_id
  from public.crate_parcels cp
  where cp.crate_id = c.id and cp.parcel_id = p.id and p.awb = any (scanned) and p.state = 'IN_TRANSIT';

  if not intact then
    insert into public.linehaul_exceptions (kind, crate_id, node_id, details, reported_by)
    values ('SEAL_MISMATCH', c.id, c.destination_node_id,
            jsonb_build_object('expected_seal', c.seal_number, 'found_seal', upper(trim(p_seal_number))), (select auth.uid()));
  end if;
  insert into public.linehaul_exceptions (kind, crate_id, parcel_id, node_id, details, reported_by)
  select 'MISSING_PARCEL', c.id, p.id, c.destination_node_id, jsonb_build_object('awb', p.awb), (select auth.uid())
  from public.parcels p where p.awb = any (missing);
  insert into public.linehaul_exceptions (kind, crate_id, node_id, details, reported_by)
  select 'EXTRA_PARCEL', c.id, c.destination_node_id, jsonb_build_object('awb', e), (select auth.uid())
  from unnest(extra) e;

  update public.crates
  set status = 'RECEIVED', received_by = (select auth.uid()), received_at = now(), seal_intact = intact
  where id = c.id;

  -- manifest arrives when its last crate is received
  select manifest_id into mid from public.manifest_crates where crate_id = c.id;
  if mid is not null and not exists (
    select 1 from public.manifest_crates mc join public.crates x on x.id = mc.crate_id
    where mc.manifest_id = mid and x.status <> 'RECEIVED'
  ) then
    update public.manifests set status = 'ARRIVED', arrived_at = now() where id = mid;
  end if;

  return jsonb_build_object(
    'crate', c.code, 'seal_intact', intact,
    'expected', coalesce(array_length(expected, 1), 0),
    'received', coalesce(array_length(expected, 1), 0) - coalesce(array_length(missing, 1), 0),
    'missing', to_jsonb(missing), 'extra', to_jsonb(extra));
end $$;

revoke all on function public.create_crate(uuid, uuid), public.add_parcel_to_crate(uuid, text),
  public.seal_crate(uuid, text), public.create_manifest(uuid, text, text, text),
  public.add_crate_to_manifest(uuid, uuid), public.lock_manifest(uuid),
  public.receive_crate(uuid, text, text[]), private.works_at(uuid) from public, anon;
grant execute on function public.create_crate(uuid, uuid), public.add_parcel_to_crate(uuid, text),
  public.seal_crate(uuid, text), public.create_manifest(uuid, text, text, text),
  public.add_crate_to_manifest(uuid, uuid), public.lock_manifest(uuid),
  public.receive_crate(uuid, text, text[]), private.works_at(uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- RLS: staff at either end of the corridor see its crates and manifests.
-- ---------------------------------------------------------------------------
alter table public.transport_operators enable row level security;
alter table public.corridors           enable row level security;
alter table public.crates              enable row level security;
alter table public.crate_parcels       enable row level security;
alter table public.manifests           enable row level security;
alter table public.manifest_crates     enable row level security;
alter table public.linehaul_exceptions enable row level security;

grant select on public.transport_operators, public.corridors, public.crates, public.crate_parcels,
  public.manifests, public.manifest_crates, public.linehaul_exceptions to authenticated;

create policy operators_read on public.transport_operators for select to authenticated using (true);
create policy corridors_read on public.corridors for select to authenticated using (true);
create policy crates_read on public.crates for select to authenticated using (
  origin_node_id in (select private.my_node_ids()) or destination_node_id in (select private.my_node_ids())
  or (select private.is_admin())
);
create policy crate_parcels_read on public.crate_parcels for select to authenticated using (
  crate_id in (select c.id from public.crates c)
);
create policy manifests_read on public.manifests for select to authenticated using (
  corridor_id in (select co.id from public.corridors co
                  where co.origin_node_id in (select private.my_node_ids())
                     or co.destination_node_id in (select private.my_node_ids()))
  or (select private.is_admin())
);
create policy manifest_crates_read on public.manifest_crates for select to authenticated using (
  manifest_id in (select m.id from public.manifests m)
);
create policy linehaul_exceptions_read on public.linehaul_exceptions for select to authenticated using (
  node_id in (select private.my_node_ids()) or (select private.is_admin())
);

-- Seed: one gateway per pilot corridor end is created by admins; the ISB<->MUX
-- corridor below lets the first end-to-end test run on real seeded hubs.
insert into public.transport_operators (name) values ('Pilot bus operator (to be named)');
insert into public.corridors (origin_node_id, destination_node_id, operator_id, planned_transit_hours)
select o.id, d.id, op.id, 9
from public.nodes o, public.nodes d, public.transport_operators op
where o.code = 'ISB-HUB-01' and d.code = 'MUX-HUB-01' and op.name = 'Pilot bus operator (to be named)';
