-- T-126 slice 1: anyone can apply to ride (founder request 7 Dec; pay terms ADR 0015).
-- Signed in with the email code. Creates an inactive gig rider at the delivery node of the
-- chosen city; documents then go through the existing T-073 check (submit -> review -> activate).

create function public.apply_as_rider(p_full_name text, p_phone text, p_city uuid, p_vehicle text)
returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := (select auth.uid());
  node uuid;
  r public.riders;
begin
  if me is null then
    raise exception 'SIGN_IN_REQUIRED' using errcode = 'insufficient_privilege';
  end if;
  select * into r from public.riders where profile_id = me;
  if found then
    -- Second press or coming back later: show the same application.
    return jsonb_build_object('repeat', true, 'vehicle', r.vehicle, 'active', r.active);
  end if;
  if char_length(btrim(coalesce(p_full_name, ''))) not between 2 and 120 then
    raise exception 'NAME_REQUIRED' using errcode = 'check_violation';
  end if;
  if coalesce(p_phone, '') !~ '^\+923[0-9]{9}$' then
    raise exception 'PHONE_REQUIRED' using errcode = 'check_violation';
  end if;
  if exists (select 1 from public.profiles where phone = p_phone and id <> me) then
    raise exception 'PHONE_IN_USE' using errcode = 'check_violation';
  end if;
  if p_vehicle is null or p_vehicle not in ('on_foot', 'bicycle', 'motorcycle', 'car', 'van', 'public_transport') then
    raise exception 'BAD_VEHICLE' using errcode = 'check_violation';
  end if;
  node := private.delivery_node_for_city(p_city);
  if node is null then
    raise exception 'AREA_NOT_SERVED' using errcode = 'check_violation';
  end if;
  update public.profiles set full_name = btrim(p_full_name), phone = p_phone where id = me;
  insert into public.riders (profile_id, home_node_id, kind, vehicle, active)
  values (me, node, 'gig', p_vehicle, false) returning * into r;
  insert into public.audit_log (actor_id, action, entity_type, entity_id, new_value)
  values (me, 'rider_applied', 'rider', me::text, jsonb_build_object('vehicle', p_vehicle, 'node', node));
  return jsonb_build_object('repeat', false, 'vehicle', r.vehicle, 'active', false);
end $$;

-- The applicant's own progress: which documents are needed, their latest status, and whether active.
create function public.my_rider_application() returns jsonb
language sql stable security definer set search_path = '' as $$
  select case when r.profile_id is null then null else jsonb_build_object(
    'vehicle', r.vehicle, 'active', r.active, 'city', c.name,
    'documents', (
      select jsonb_agg(jsonb_build_object('kind', k, 'status', d.status, 'reason', d.reject_reason) order by o)
      from unnest(private.required_rider_docs(r.vehicle)) with ordinality as t(k, o)
      left join lateral (
        select x.status, x.reject_reason from public.rider_documents x
        where x.rider_id = r.profile_id and x.kind = k and x.status <> 'SUPERSEDED'
        order by x.created_at desc limit 1) d on true)) end
  from (select (select auth.uid()) as me) s
  left join public.riders r on r.profile_id = s.me
  left join public.nodes n on n.id = r.home_node_id
  left join public.cities c on c.id = n.city_id
$$;

revoke all on function public.apply_as_rider(text, text, uuid, text), public.my_rider_application() from public, anon;
grant execute on function public.apply_as_rider(text, text, uuid, text), public.my_rider_application() to authenticated;
