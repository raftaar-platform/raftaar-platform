-- T-144 (TRD 3.11): network admin without code — cities, nodes (hubs, gateways, outlets),
-- transport operators and corridors. Admin or super admin with 2FA; every change is audited.
-- Rules mirror packages/domain/src/network.ts. Delivery zones stay on /hub/zones (T-135).

create function private.require_network_admin() returns uuid
language plpgsql stable security definer set search_path = '' as $$
begin
  if not private.has_any_role(array['super_admin', 'admin']::public.app_role[]) then
    raise exception 'ADMIN_ONLY' using errcode = 'insufficient_privilege';
  end if;
  return (select auth.uid());
end $$;

-- Cities (Pakistan for now). Returns the city id.
create function public.save_city(
  p_id uuid, p_name text, p_district text, p_province text, p_is_pilot boolean, p_active boolean
) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := private.require_network_admin();
  cid uuid;
  nm text := btrim(coalesce(p_name, ''));
begin
  if char_length(nm) < 2 or char_length(nm) > 60 then
    raise exception 'CITY_NAME' using errcode = 'check_violation';
  end if;
  if p_id is null then
    insert into public.cities (country_code, name, district, province, timezone, is_pilot, active)
    values ('PK', nm, nullif(btrim(p_district), ''), nullif(btrim(p_province), ''), 'Asia/Karachi',
            coalesce(p_is_pilot, false), coalesce(p_active, true))
    returning id into cid;
  else
    if not coalesce(p_active, true) and exists (select 1 from public.nodes where city_id = p_id and active) then
      raise exception 'CITY_HAS_ACTIVE_NODES' using errcode = 'check_violation';
    end if;
    update public.cities set name = nm, district = nullif(btrim(p_district), ''), province = nullif(btrim(p_province), ''),
      is_pilot = coalesce(p_is_pilot, false), active = coalesce(p_active, true)
    where id = p_id returning id into cid;
    if cid is null then raise exception 'NOT_FOUND' using errcode = 'no_data_found'; end if;
  end if;
  insert into public.audit_log (actor_id, action, entity_type, entity_id, new_value)
  values (me, case when p_id is null then 'city_created' else 'city_updated' end, 'city', cid::text,
    jsonb_build_object('name', nm, 'pilot', p_is_pilot, 'active', p_active));
  return cid;
end $$;

-- Nodes. Outlets hang under a hub or gateway in the same city. A node cannot be closed while
-- parcels are at it or it holds cash. Returns the node id.
create function public.save_node(
  p_id uuid, p_code text, p_type public.node_type, p_name text, p_city uuid, p_parent uuid,
  p_address text, p_lat numeric, p_lng numeric, p_phone text, p_active boolean
) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := private.require_network_admin();
  v_code text := upper(btrim(coalesce(p_code, '')));
  nm text := btrim(coalesce(p_name, ''));
  ph text := nullif(btrim(coalesce(p_phone, '')), '');
  par public.nodes;
  tz text;
  nid uuid;
  v_old public.nodes;
begin
  if v_code !~ '^[A-Z]{2,4}-[A-Z]{2,4}-[0-9]{2}$' then raise exception 'NODE_CODE' using errcode = 'check_violation'; end if;
  if char_length(nm) < 3 or char_length(nm) > 80 then raise exception 'NODE_NAME' using errcode = 'check_violation'; end if;
  select timezone into tz from public.cities where id = p_city and active;
  if tz is null then raise exception 'CITY_NOT_ACTIVE' using errcode = 'check_violation'; end if;
  if p_type in ('outlet', 'franchise_outlet') and p_parent is null then
    raise exception 'PARENT_REQUIRED' using errcode = 'check_violation';
  end if;
  if p_parent is not null then
    select * into par from public.nodes where id = p_parent;
    if par.type not in ('city_hub', 'gateway') then raise exception 'PARENT_TYPE' using errcode = 'check_violation'; end if;
    if par.city_id <> p_city then raise exception 'PARENT_CITY' using errcode = 'check_violation'; end if;
    if p_id is not null and p_parent = p_id then raise exception 'PARENT_TYPE' using errcode = 'check_violation'; end if;
  end if;
  if ph is not null and ph !~ '^\+[1-9][0-9]{7,14}$' then raise exception 'NODE_PHONE' using errcode = 'check_violation'; end if;
  if (p_lat is null) <> (p_lng is null) then raise exception 'NODE_LOCATION' using errcode = 'check_violation'; end if;

  if p_id is null then
    insert into public.nodes (code, type, name, city_id, parent_node_id, address, lat, lng, phone, timezone, active)
    values (v_code, p_type, nm, p_city, p_parent, nullif(btrim(p_address), ''), p_lat, p_lng, ph, tz, coalesce(p_active, false))
    returning id into nid;
  else
    select * into v_old from public.nodes where id = p_id for update;
    if not found then raise exception 'NOT_FOUND' using errcode = 'no_data_found'; end if;
    if v_old.type <> p_type and (exists (select 1 from public.parcels where current_node_id = p_id)
        or exists (select 1 from public.nodes where parent_node_id = p_id)) then
      raise exception 'TYPE_IN_USE' using errcode = 'check_violation';
    end if;
    if v_old.active and not coalesce(p_active, false) then
      if exists (select 1 from public.parcels where current_node_id = p_id
                 and state not in ('DELIVERED', 'RTO_DELIVERED', 'CANCELLED', 'LOST_DAMAGED')) then
        raise exception 'NODE_HAS_PARCELS' using errcode = 'check_violation';
      end if;
      if private.node_cash_minor(p_id) <> 0 then
        raise exception 'NODE_HOLDS_CASH' using errcode = 'check_violation';
      end if;
      if exists (select 1 from public.nodes where parent_node_id = p_id and active) then
        raise exception 'NODE_HAS_ACTIVE_OUTLETS' using errcode = 'check_violation';
      end if;
    end if;
    update public.nodes set code = v_code, type = p_type, name = nm, city_id = p_city, parent_node_id = p_parent,
      address = nullif(btrim(p_address), ''), lat = p_lat, lng = p_lng, phone = ph, timezone = tz,
      active = coalesce(p_active, false)
    where id = p_id returning id into nid;
  end if;
  insert into public.audit_log (actor_id, action, entity_type, entity_id, old_value, new_value)
  values (me, case when p_id is null then 'node_created' else 'node_updated' end, 'node', nid::text,
    case when v_old.id is null then null else to_jsonb(v_old) end,
    jsonb_build_object('code', v_code, 'type', p_type, 'name', nm, 'city', p_city, 'parent', p_parent, 'active', p_active));
  return nid;
exception when unique_violation then
  raise exception 'NODE_CODE_TAKEN' using errcode = 'unique_violation';
end $$;

create function public.save_transport_operator(p_id uuid, p_name text, p_phone text, p_active boolean) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := private.require_network_admin();
  nm text := btrim(coalesce(p_name, ''));
  ph text := nullif(btrim(coalesce(p_phone, '')), '');
  oid uuid;
begin
  if char_length(nm) < 2 or char_length(nm) > 80 then raise exception 'OPERATOR_NAME' using errcode = 'check_violation'; end if;
  if ph is not null and ph !~ '^\+[1-9][0-9]{7,14}$' then raise exception 'OPERATOR_PHONE' using errcode = 'check_violation'; end if;
  if p_id is null then
    insert into public.transport_operators (name, contact_phone, active) values (nm, ph, coalesce(p_active, true))
    returning id into oid;
  else
    update public.transport_operators set name = nm, contact_phone = ph, active = coalesce(p_active, true)
    where id = p_id returning id into oid;
    if oid is null then raise exception 'NOT_FOUND' using errcode = 'no_data_found'; end if;
  end if;
  insert into public.audit_log (actor_id, action, entity_type, entity_id, new_value)
  values (me, case when p_id is null then 'operator_created' else 'operator_updated' end, 'transport_operator', oid::text,
    jsonb_build_object('name', nm, 'active', p_active));
  return oid;
exception when unique_violation then
  raise exception 'OPERATOR_NAME_TAKEN' using errcode = 'unique_violation';
end $$;

-- Corridors run between hubs or gateways, with 0-72 planned transit hours.
create function public.save_corridor(
  p_id uuid, p_origin uuid, p_destination uuid, p_operator uuid, p_hours numeric, p_active boolean
) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := private.require_network_admin();
  ot public.node_type;
  dt public.node_type;
  cid uuid;
begin
  if p_origin = p_destination then raise exception 'CORRIDOR_SAME_NODE' using errcode = 'check_violation'; end if;
  select type into ot from public.nodes where id = p_origin;
  select type into dt from public.nodes where id = p_destination;
  if ot is null or dt is null or ot not in ('city_hub', 'gateway') or dt not in ('city_hub', 'gateway') then
    raise exception 'CORRIDOR_ENDPOINT' using errcode = 'check_violation';
  end if;
  if p_hours is null or p_hours <= 0 or p_hours > 72 then raise exception 'CORRIDOR_HOURS' using errcode = 'check_violation'; end if;
  if p_id is null then
    insert into public.corridors (origin_node_id, destination_node_id, operator_id, planned_transit_hours, active)
    values (p_origin, p_destination, p_operator, p_hours, coalesce(p_active, true)) returning id into cid;
  else
    update public.corridors set origin_node_id = p_origin, destination_node_id = p_destination, operator_id = p_operator,
      planned_transit_hours = p_hours, active = coalesce(p_active, true)
    where id = p_id returning id into cid;
    if cid is null then raise exception 'NOT_FOUND' using errcode = 'no_data_found'; end if;
  end if;
  insert into public.audit_log (actor_id, action, entity_type, entity_id, new_value)
  values (me, case when p_id is null then 'corridor_created' else 'corridor_updated' end, 'corridor', cid::text,
    jsonb_build_object('origin', p_origin, 'destination', p_destination, 'operator', p_operator, 'hours', p_hours, 'active', p_active));
  return cid;
exception when unique_violation then
  raise exception 'CORRIDOR_EXISTS' using errcode = 'unique_violation';
end $$;

revoke all on function private.require_network_admin() from public, anon, authenticated;
revoke all on function public.save_city(uuid, text, text, text, boolean, boolean),
  public.save_node(uuid, text, public.node_type, text, uuid, uuid, text, numeric, numeric, text, boolean),
  public.save_transport_operator(uuid, text, text, boolean),
  public.save_corridor(uuid, uuid, uuid, uuid, numeric, boolean) from public, anon;
grant execute on function public.save_city(uuid, text, text, text, boolean, boolean),
  public.save_node(uuid, text, public.node_type, text, uuid, uuid, text, numeric, numeric, text, boolean),
  public.save_transport_operator(uuid, text, text, boolean),
  public.save_corridor(uuid, uuid, uuid, uuid, numeric, boolean) to authenticated;
