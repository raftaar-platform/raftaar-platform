-- T-135 (FL-14): hub delivery zones (keywords + usual rider) and each rider's room right now
-- (cash and parcel count), so the hub can sort parcels by zone and fill runs without going over
-- limits. Sorting is done in packages/domain (sort-plan.ts); dispatch_to_rider checks again.

create table public.delivery_zones (
  id            uuid primary key default gen_random_uuid(),
  node_id       uuid not null references public.nodes (id),
  name          text not null check (length(trim(name)) between 2 and 60),
  keywords      text[] not null default '{}' check (cardinality(keywords) <= 30),
  usual_rider_id uuid references public.profiles (id),
  sort_order    int not null default 0,
  active        boolean not null default true,
  created_by    uuid references public.profiles (id),
  created_at    timestamptz not null default now(),
  unique (node_id, name)
);

alter table public.delivery_zones enable row level security;
grant select on public.delivery_zones to authenticated;
create policy delivery_zones_read on public.delivery_zones for select to authenticated using (
  node_id in (select private.my_node_ids()) or (select private.is_admin())
);

-- Hub manager (or admin) adds or edits a zone. Keywords are trimmed, de-duplicated, 2–40 chars.
create function public.save_delivery_zone(
  p_node uuid, p_id uuid, p_name text, p_keywords text[], p_usual_rider uuid, p_active boolean
) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  zid uuid;
  kw text[] := array(
    select distinct trim(k) from unnest(coalesce(p_keywords, '{}')) k
    where length(trim(k)) between 2 and 40);
begin
  if not (private.is_admin() or exists (
    select 1 from public.role_assignments ra
    where ra.profile_id = (select auth.uid()) and ra.revoked_at is null
      and ra.node_id = p_node and ra.role = 'hub_manager')) then
    raise exception 'NOT_HUB_MANAGER' using errcode = 'insufficient_privilege';
  end if;
  if p_name is null or length(trim(p_name)) not between 2 and 60 then
    raise exception 'ZONE_NAME' using errcode = 'check_violation';
  end if;
  if p_usual_rider is not null and not exists (
    select 1 from public.riders where profile_id = p_usual_rider and home_node_id = p_node) then
    raise exception 'RIDER_NOT_AT_THIS_HUB' using errcode = 'check_violation';
  end if;
  if p_id is null then
    insert into public.delivery_zones (node_id, name, keywords, usual_rider_id, active, created_by)
    values (p_node, trim(p_name), kw, p_usual_rider, coalesce(p_active, true), (select auth.uid()))
    returning id into zid;
  else
    update public.delivery_zones
    set name = trim(p_name), keywords = kw, usual_rider_id = p_usual_rider, active = coalesce(p_active, active)
    where id = p_id and node_id = p_node
    returning id into zid;
    if zid is null then raise exception 'ZONE_NOT_FOUND' using errcode = 'no_data_found'; end if;
  end if;
  return zid;
end $$;

-- Each active rider of the hub: cash status and how much more they may take right now.
create function public.hub_rider_room(p_node uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  v_out jsonb := '[]'::jsonb;
  r record;
  lim jsonb;
  old_cash bigint;
begin
  if not private.can_work_node(p_node) then
    raise exception 'NOT_STAFF_AT_THIS_NODE' using errcode = 'insufficient_privilege';
  end if;
  for r in
    select rd.profile_id from public.riders rd where rd.home_node_id = p_node and rd.active
  loop
    lim := private.rider_limits(r.profile_id);
    old_cash := coalesce(private.rider_old_cash_minor(r.profile_id), 0);
    v_out := v_out || jsonb_build_array(jsonb_build_object(
      'id', r.profile_id,
      'cash_status', case when old_cash > 0 then 'OVERDUE'
                          else coalesce(private.rider_cash_status(r.profile_id), 'OK') end,
      'limit_minor', lim ->> 'cash_limit_minor',
      'parcel_cap', lim ->> 'parcel_cap',
      'exposure_minor', coalesce((select sum(x.cod_amount_minor) from public.parcels x
                                  where x.assigned_rider_id = r.profile_id and x.state = 'OUT_FOR_DELIVERY'), 0)
                        + coalesce(private.rider_cash_minor(r.profile_id), 0),
      'parcels_out', (select count(*) from public.parcels x
                      where x.assigned_rider_id = r.profile_id and x.state = 'OUT_FOR_DELIVERY')));
  end loop;
  return v_out;
end $$;

revoke all on function public.save_delivery_zone(uuid, uuid, text, text[], uuid, boolean),
  public.hub_rider_room(uuid) from public, anon;
grant execute on function public.save_delivery_zone(uuid, uuid, text, text[], uuid, boolean),
  public.hub_rider_room(uuid) to authenticated;
