-- T-149 part 1 (FL-31, ADR 0031): carrier contracts. Buses and trucks carry our crates between our
-- hubs (each hub sits near the bus terminal, so they unload at our hub; freelance riders collect from
-- there). Three ways we pay a carrier: MONTHLY_HOLD rent, PER_BOX rate per crate, PER_TRIP agreed
-- amount. A contract is made by one admin/finance person and approved by another. Phase 1 records
-- what we owe each carrier per month; paying it (ledger posting) comes with a later founder decision.
-- Rules mirror packages/domain/src/carrier-cost.ts.

alter table public.transport_operators
  add column kind text not null default 'bus_company'
    check (kind in ('bus_company', 'truck_owner', 'van_owner', 'other'));

-- Operators now carry a kind (bus company, truck owner, ...).
drop function public.save_transport_operator(uuid, text, text, boolean);
create function public.save_transport_operator(p_id uuid, p_name text, p_phone text, p_active boolean,
  p_kind text default 'bus_company') returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := private.require_network_admin();
  nm text := btrim(coalesce(p_name, ''));
  ph text := nullif(btrim(coalesce(p_phone, '')), '');
  oid uuid;
begin
  if char_length(nm) < 2 or char_length(nm) > 80 then raise exception 'OPERATOR_NAME' using errcode = 'check_violation'; end if;
  if ph is not null and ph !~ '^\+[1-9][0-9]{7,14}$' then raise exception 'OPERATOR_PHONE' using errcode = 'check_violation'; end if;
  if coalesce(p_kind, '') not in ('bus_company', 'truck_owner', 'van_owner', 'other') then
    raise exception 'OPERATOR_KIND' using errcode = 'check_violation';
  end if;
  if p_id is null then
    insert into public.transport_operators (name, contact_phone, active, kind) values (nm, ph, coalesce(p_active, true), p_kind)
    returning id into oid;
  else
    update public.transport_operators set name = nm, contact_phone = ph, active = coalesce(p_active, true), kind = p_kind
    where id = p_id returning id into oid;
    if oid is null then raise exception 'NOT_FOUND' using errcode = 'no_data_found'; end if;
  end if;
  insert into public.audit_log (actor_id, action, entity_type, entity_id, new_value)
  values (me, case when p_id is null then 'operator_created' else 'operator_updated' end, 'transport_operator', oid::text,
    jsonb_build_object('name', nm, 'kind', p_kind, 'active', p_active));
  return oid;
exception when unique_violation then
  raise exception 'OPERATOR_NAME_TAKEN' using errcode = 'unique_violation';
end $$;
revoke all on function public.save_transport_operator(uuid, text, text, boolean, text) from public, anon;
grant execute on function public.save_transport_operator(uuid, text, text, boolean, text) to authenticated;

create table public.carrier_contracts (
  id                 uuid primary key default gen_random_uuid(),
  operator_id        uuid not null references public.transport_operators (id),
  corridor_id        uuid references public.corridors (id),
  type               text not null check (type in ('MONTHLY_HOLD', 'PER_BOX', 'PER_TRIP')),
  monthly_rent_minor bigint check (monthly_rent_minor is null or monthly_rent_minor between 1 and 100000000),
  box_rate_minor     bigint check (box_rate_minor is null or box_rate_minor between 1 and 100000000),
  currency           char(3) not null default 'PKR',
  terms              text check (terms is null or char_length(terms) <= 500),
  valid_from         date not null,
  valid_to           date,
  status             text not null default 'DRAFT' check (status in ('DRAFT', 'ACTIVE', 'ENDED')),
  created_by         uuid not null references public.profiles (id),
  approved_by        uuid references public.profiles (id),
  approved_at        timestamptz,
  ended_by           uuid references public.profiles (id),
  ended_at           timestamptz,
  created_at         timestamptz not null default now(),
  constraint terms_by_type check (
    (type = 'MONTHLY_HOLD' and monthly_rent_minor is not null and box_rate_minor is null)
    or (type = 'PER_BOX' and box_rate_minor is not null and monthly_rent_minor is null)
    or (type = 'PER_TRIP' and monthly_rent_minor is null and box_rate_minor is null)),
  constraint dates check (valid_to is null or valid_to >= valid_from),
  constraint two_people check (approved_by is null or approved_by <> created_by)
);
alter table public.carrier_contracts enable row level security;
grant select on public.carrier_contracts to authenticated;
create policy carrier_contracts_read on public.carrier_contracts for select to authenticated using (
  (select private.has_any_role(array['super_admin', 'admin', 'finance', 'hub_manager', 'hub_staff']::public.app_role[])));

alter table public.manifests
  add column carrier_contract_id uuid references public.carrier_contracts (id),
  add column trip_amount_minor bigint check (trip_amount_minor is null or trip_amount_minor between 1 and 100000000);

create function private.require_contract_admin() returns uuid
language plpgsql stable security definer set search_path = '' as $$
begin
  if not private.has_any_role(array['super_admin', 'admin', 'finance']::public.app_role[]) then
    raise exception 'ADMIN_OR_FINANCE_ONLY' using errcode = 'insufficient_privilege';
  end if;
  return (select auth.uid());
end $$;

create function public.save_carrier_contract(
  p_operator uuid, p_corridor uuid, p_type text, p_monthly_rent_minor bigint, p_box_rate_minor bigint,
  p_terms text, p_valid_from date, p_valid_to date
) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := private.require_contract_admin();
  cid uuid;
begin
  if not exists (select 1 from public.transport_operators where id = p_operator and active) then
    raise exception 'OPERATOR_NOT_ACTIVE' using errcode = 'check_violation';
  end if;
  if p_corridor is not null and not exists (select 1 from public.corridors where id = p_corridor) then
    raise exception 'NOT_FOUND' using errcode = 'no_data_found';
  end if;
  if p_type = 'MONTHLY_HOLD' and p_corridor is null then
    raise exception 'CORRIDOR_REQUIRED' using errcode = 'check_violation';
  end if;
  insert into public.carrier_contracts (operator_id, corridor_id, type, monthly_rent_minor, box_rate_minor, terms,
    valid_from, valid_to, created_by)
  values (p_operator, p_corridor, p_type, p_monthly_rent_minor, p_box_rate_minor, nullif(btrim(coalesce(p_terms, '')), ''),
    coalesce(p_valid_from, current_date), p_valid_to, me)
  returning id into cid;
  insert into public.audit_log (actor_id, action, entity_type, entity_id, new_value)
  values (me, 'carrier_contract_drafted', 'carrier_contract', cid::text,
    jsonb_build_object('operator', p_operator, 'type', p_type, 'rent', p_monthly_rent_minor, 'box', p_box_rate_minor));
  return cid;
exception when check_violation then
  if sqlerrm in ('OPERATOR_NOT_ACTIVE', 'CORRIDOR_REQUIRED') then raise; end if;
  raise exception 'CONTRACT_TERMS' using errcode = 'check_violation';
end $$;

create function public.approve_carrier_contract(p_contract uuid) returns text
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := private.require_contract_admin();
  c public.carrier_contracts;
begin
  select * into c from public.carrier_contracts where id = p_contract for update;
  if not found then return 'not_found'; end if;
  if c.status <> 'DRAFT' then return 'not_draft'; end if;
  if c.created_by = me then return 'same_person'; end if;
  update public.carrier_contracts set status = 'ACTIVE', approved_by = me, approved_at = now() where id = c.id;
  insert into public.audit_log (actor_id, action, entity_type, entity_id, new_value)
  values (me, 'carrier_contract_approved', 'carrier_contract', c.id::text, jsonb_build_object('type', c.type));
  return 'ok';
end $$;

create function public.end_carrier_contract(p_contract uuid, p_last_day date) returns text
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := private.require_contract_admin();
  c public.carrier_contracts;
begin
  select * into c from public.carrier_contracts where id = p_contract for update;
  if not found then return 'not_found'; end if;
  if c.status = 'ENDED' then return 'ended'; end if;
  if c.status = 'ACTIVE' and coalesce(p_last_day, current_date) < c.valid_from then return 'date'; end if;
  update public.carrier_contracts
  set status = 'ENDED', ended_by = me, ended_at = now(),
      valid_to = case when c.status = 'ACTIVE' then coalesce(p_last_day, current_date) else c.valid_to end
  where id = c.id;
  insert into public.audit_log (actor_id, action, entity_type, entity_id, new_value)
  values (me, 'carrier_contract_ended', 'carrier_contract', c.id::text, jsonb_build_object('last_day', p_last_day));
  return 'ok';
end $$;

-- Hub staff at the origin tie a draft manifest to the carrier contract it travels under.
create function public.set_manifest_carrier(p_manifest uuid, p_contract uuid, p_trip_amount_minor bigint) returns text
language plpgsql security definer set search_path = '' as $$
declare
  m public.manifests;
  co public.corridors;
  c public.carrier_contracts;
begin
  select * into m from public.manifests where id = p_manifest for update;
  if not found then return 'not_found'; end if;
  select * into co from public.corridors where id = m.corridor_id;
  if not private.works_at(co.origin_node_id) then
    raise exception 'NOT_YOUR_HUB' using errcode = 'insufficient_privilege';
  end if;
  if m.status <> 'DRAFT' then return 'locked'; end if;
  select * into c from public.carrier_contracts where id = p_contract;
  if not found or c.status <> 'ACTIVE' or current_date < c.valid_from or (c.valid_to is not null and current_date > c.valid_to) then
    return 'contract_not_active';
  end if;
  if c.corridor_id is not null and c.corridor_id <> m.corridor_id then return 'other_corridor'; end if;
  if c.type = 'PER_TRIP' and (p_trip_amount_minor is null or p_trip_amount_minor < 1) then return 'trip_amount'; end if;
  if c.type <> 'PER_TRIP' and p_trip_amount_minor is not null then return 'trip_amount'; end if;
  update public.manifests set carrier_contract_id = c.id, trip_amount_minor = p_trip_amount_minor where id = m.id;
  return 'ok';
end $$;

-- What we owe each carrier for a month: pro-rated hold rent, crates carried at the box rate, agreed trips.
-- Trips count in the month the manifest left (locked_at, Pakistan time).
create function public.carrier_cost_report(p_month date) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  m0 date := date_trunc('month', p_month)::date;
  m1 date := (date_trunc('month', p_month) + interval '1 month')::date;
  days int := m1 - m0;
begin
  perform private.require_contract_admin();
  return coalesce((
    select jsonb_agg(jsonb_build_object('operator', o.name, 'kind', o.kind,
      'rent_minor', x.rent, 'box_minor', x.box, 'trip_minor', x.trip, 'crates', x.crates, 'trips', x.trips,
      'total_minor', x.rent + x.box + x.trip) order by o.name)
    from public.transport_operators o
    join lateral (
      select
        coalesce((select sum(round(c.monthly_rent_minor::numeric
            * greatest(0, least(coalesce(c.valid_to, m1 - 1), m1 - 1) - greatest(c.valid_from, m0) + 1) / days))
          from public.carrier_contracts c
          where c.operator_id = o.id and c.type = 'MONTHLY_HOLD' and c.approved_at is not null), 0)::bigint as rent,
        coalesce((select sum(c.box_rate_minor * (select count(*) from public.manifest_crates mc where mc.manifest_id = mf.id))
          from public.manifests mf join public.carrier_contracts c on c.id = mf.carrier_contract_id
          where c.operator_id = o.id and c.type = 'PER_BOX' and mf.status <> 'DRAFT'
            and (mf.locked_at at time zone 'Asia/Karachi')::date >= m0 and (mf.locked_at at time zone 'Asia/Karachi')::date < m1), 0)::bigint as box,
        coalesce((select sum(mf.trip_amount_minor)
          from public.manifests mf join public.carrier_contracts c on c.id = mf.carrier_contract_id
          where c.operator_id = o.id and c.type = 'PER_TRIP' and mf.status <> 'DRAFT'
            and (mf.locked_at at time zone 'Asia/Karachi')::date >= m0 and (mf.locked_at at time zone 'Asia/Karachi')::date < m1), 0)::bigint as trip,
        (select count(*) from public.manifest_crates mc join public.manifests mf on mf.id = mc.manifest_id
          join public.carrier_contracts c on c.id = mf.carrier_contract_id
          where c.operator_id = o.id and mf.status <> 'DRAFT'
            and (mf.locked_at at time zone 'Asia/Karachi')::date >= m0 and (mf.locked_at at time zone 'Asia/Karachi')::date < m1) as crates,
        (select count(*) from public.manifests mf join public.carrier_contracts c on c.id = mf.carrier_contract_id
          where c.operator_id = o.id and mf.status <> 'DRAFT'
            and (mf.locked_at at time zone 'Asia/Karachi')::date >= m0 and (mf.locked_at at time zone 'Asia/Karachi')::date < m1) as trips
    ) x on true
    where x.rent + x.box + x.trip > 0 or exists (select 1 from public.carrier_contracts c where c.operator_id = o.id and c.status = 'ACTIVE')
  ), '[]'::jsonb);
end $$;

revoke all on function private.require_contract_admin() from public, anon, authenticated;
revoke all on function public.save_carrier_contract(uuid, uuid, text, bigint, bigint, text, date, date),
  public.approve_carrier_contract(uuid), public.end_carrier_contract(uuid, date),
  public.set_manifest_carrier(uuid, uuid, bigint), public.carrier_cost_report(date) from public, anon;
grant execute on function public.save_carrier_contract(uuid, uuid, text, bigint, bigint, text, date, date),
  public.approve_carrier_contract(uuid), public.end_carrier_contract(uuid, date),
  public.set_manifest_carrier(uuid, uuid, bigint), public.carrier_cost_report(date) to authenticated;
