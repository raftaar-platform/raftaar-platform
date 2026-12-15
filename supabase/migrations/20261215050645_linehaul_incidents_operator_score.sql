-- T-134 (FL-13): destination incidents can be closed with a note by the hub manager, and a
-- per-operator scorecard of what arrived. The score itself is computed in packages/domain
-- (operator-score.ts) from these counts.

alter table public.linehaul_exceptions
  add column resolution_note text check (resolution_note is null or length(trim(resolution_note)) between 5 and 500),
  add column resolved_by uuid references public.profiles (id);

-- Hub manager at the node (or an admin) closes an incident once. Closed incidents stay forever.
create function public.resolve_linehaul_exception(p_id bigint, p_note text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  e public.linehaul_exceptions%rowtype;
begin
  select * into e from public.linehaul_exceptions where id = p_id for update;
  if not found then raise exception 'INCIDENT_NOT_FOUND' using errcode = 'no_data_found'; end if;
  if not (private.is_admin() or exists (
    select 1 from public.role_assignments ra
    where ra.profile_id = (select auth.uid()) and ra.revoked_at is null
      and ra.node_id = e.node_id and ra.role = 'hub_manager')) then
    raise exception 'NOT_HUB_MANAGER' using errcode = 'insufficient_privilege';
  end if;
  if e.resolved_at is not null then raise exception 'INCIDENT_ALREADY_RESOLVED' using errcode = 'check_violation'; end if;
  if p_note is null or length(trim(p_note)) < 5 then raise exception 'NOTE_REQUIRED' using errcode = 'check_violation'; end if;
  update public.linehaul_exceptions
  set resolved_at = now(), resolved_by = (select auth.uid()), resolution_note = trim(p_note)
  where id = e.id;
end $$;

-- Counts per bus operator over the last p_days, for staff of any hub and admins.
create function public.linehaul_operator_counts(p_days int default 30, p_grace_hours numeric default 2)
returns table (
  operator_id uuid, operator_name text, trips bigint, late_trips bigint,
  crates_received bigint, seal_problems bigint, parcels_expected bigint, parcels_missing bigint
)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not (private.is_admin() or exists (select 1 from private.my_node_ids())) then
    raise exception 'NOT_STAFF' using errcode = 'insufficient_privilege';
  end if;
  return query
  with m as (
    select mf.id, co.operator_id, co.planned_transit_hours, mf.locked_at, mf.arrived_at
    from public.manifests mf join public.corridors co on co.id = mf.corridor_id
    where mf.status = 'ARRIVED' and mf.arrived_at >= now() - make_interval(days => greatest(1, least(p_days, 365)))
  ),
  c as (
    select m.operator_id, cr.id as crate_id, cr.seal_intact
    from m join public.manifest_crates mc on mc.manifest_id = m.id join public.crates cr on cr.id = mc.crate_id
  )
  select op.id, op.name,
    (select count(*) from m where m.operator_id = op.id),
    (select count(*) from m where m.operator_id = op.id
       and extract(epoch from (m.arrived_at - m.locked_at)) / 3600 > m.planned_transit_hours + p_grace_hours),
    (select count(*) from c where c.operator_id = op.id),
    (select count(*) from c where c.operator_id = op.id and c.seal_intact is false),
    (select count(*) from c join public.crate_parcels cp on cp.crate_id = c.crate_id where c.operator_id = op.id),
    (select count(*) from public.linehaul_exceptions x join c on c.crate_id = x.crate_id
       where c.operator_id = op.id and x.kind = 'MISSING_PARCEL')
  from public.transport_operators op
  order by op.name;
end $$;

revoke all on function public.resolve_linehaul_exception(bigint, text), public.linehaul_operator_counts(int, numeric)
  from public, anon;
grant execute on function public.resolve_linehaul_exception(bigint, text), public.linehaul_operator_counts(int, numeric)
  to authenticated;
