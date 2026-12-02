-- T-111 (FL-06/FL-07): hub receive and dispatch for delivery.
-- Uses the existing parcel state machine unchanged: every hop is an allowed edge, checked by
-- parcels_guard_state, and logged by parcels_log_state_change. Nothing here touches money or
-- proof of delivery (that is the rider's delivery step, T-112).

-- Staff working at this node (hub manager, hub staff, counter agent), or an admin with 2FA.
create function private.can_work_node(p_node uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.role_assignments ra
    where ra.profile_id = (select auth.uid()) and ra.revoked_at is null and ra.node_id = p_node
      and ra.role in ('hub_manager', 'hub_staff', 'counter_agent')
  ) or private.has_any_role(array['super_admin', 'admin']::public.app_role[])
$$;

-- The node that delivers in a city: its city hub, else an outlet.
create function private.delivery_node_for_city(p_city uuid) returns uuid
language sql stable security definer set search_path = '' as $$
  select id from public.nodes where city_id = p_city
  order by (type = 'city_hub') desc, code limit 1
$$;

-- Receive scanned parcels at a hub. Per parcel:
--   BOOKED          -> CONFIRMED -> PICKED -> IN_HUB   (seller drop-off or pickup handed over)
--   CONFIRMED       -> PICKED -> IN_HUB
--   PICKED, ON_HOLD -> IN_HUB
--   IN_TRANSIT      -> DEST_HUB (only at the parcel's destination hub)
-- The first hub becomes the origin; the destination is the delivery node of the buyer's city.
create function public.hub_receive(p_node uuid, p_awbs text[]) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  a text;
  p public.parcels;
  out jsonb := '[]'::jsonb;
  steps public.parcel_state[];
  s public.parcel_state;
  dest uuid;
begin
  if not private.can_work_node(p_node) then
    raise exception 'NOT_STAFF_AT_THIS_NODE' using errcode = 'insufficient_privilege';
  end if;
  if p_awbs is null or cardinality(p_awbs) = 0 or cardinality(p_awbs) > 200 then
    raise exception 'ONE_TO_200_PARCELS' using errcode = 'check_violation';
  end if;
  foreach a in array (select array_agg(distinct upper(btrim(x))) from unnest(p_awbs) x) loop
    p := null;
    begin
      select * into p from public.parcels where awb = a for update;
      if not found then
        raise exception 'NOT_FOUND';
      end if;
      steps := case p.state
        when 'BOOKED' then array['CONFIRMED', 'PICKED', 'IN_HUB']::public.parcel_state[]
        when 'CONFIRMED' then array['PICKED', 'IN_HUB']::public.parcel_state[]
        when 'PICKED' then array['IN_HUB']::public.parcel_state[]
        when 'ON_HOLD' then array['IN_HUB']::public.parcel_state[]
        when 'IN_TRANSIT' then array['DEST_HUB']::public.parcel_state[]
        else null end;
      if steps is null then
        raise exception 'NOT_RECEIVABLE:%', p.state;
      end if;
      if p.state = 'IN_TRANSIT' and p.destination_node_id is distinct from p_node then
        raise exception 'WRONG_HUB';
      end if;
      dest := coalesce(p.destination_node_id, private.delivery_node_for_city(p.receiver_city_id));
      update public.parcels
      set origin_node_id = coalesce(origin_node_id, p_node), destination_node_id = dest,
          current_node_id = p_node
      where id = p.id;
      foreach s in array steps loop
        update public.parcels set state = s where id = p.id;
      end loop;
      insert into public.parcel_events (parcel_id, event_type, from_state, to_state, node_id, actor_id, occurred_at)
      values (p.id, 'hub_scan_in', p.state, steps[cardinality(steps)], p_node, (select auth.uid()), now());
      out := out || jsonb_build_object('awb', a, 'ok', true, 'from', p.state, 'to', steps[cardinality(steps)],
        'local', dest = p_node);
    exception when others then
      out := out || jsonb_build_object('awb', a, 'ok', false, 'error', split_part(sqlerrm, ':', 1),
        'state', p.state);
    end;
  end loop;
  return out;
end $$;

-- Hand parcels to a rider for delivery: IN_HUB / DEST_HUB / ON_HOLD / ATTEMPT_FAILED -> OUT_FOR_DELIVERY.
-- Only parcels sitting at this node whose destination is this node; the rider must be active and
-- based here. The 3-attempt limit is enforced by parcels_guard_state.
create function public.dispatch_for_delivery(p_node uuid, p_rider uuid, p_awbs text[]) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  a text;
  p public.parcels;
  out jsonb := '[]'::jsonb;
begin
  if not private.can_work_node(p_node) then
    raise exception 'NOT_STAFF_AT_THIS_NODE' using errcode = 'insufficient_privilege';
  end if;
  if not exists (select 1 from public.riders where profile_id = p_rider and active and home_node_id = p_node) then
    raise exception 'RIDER_NOT_ACTIVE_HERE' using errcode = 'check_violation';
  end if;
  if p_awbs is null or cardinality(p_awbs) = 0 or cardinality(p_awbs) > 100 then
    raise exception 'ONE_TO_100_PARCELS' using errcode = 'check_violation';
  end if;
  foreach a in array (select array_agg(distinct upper(btrim(x))) from unnest(p_awbs) x) loop
    p := null;
    begin
      select * into p from public.parcels where awb = a for update;
      if not found then
        raise exception 'NOT_FOUND';
      end if;
      if p.current_node_id is distinct from p_node or p.destination_node_id is distinct from p_node then
        raise exception 'NOT_AT_THIS_HUB';
      end if;
      if p.state not in ('IN_HUB', 'DEST_HUB', 'ON_HOLD', 'ATTEMPT_FAILED') then
        raise exception 'NOT_READY:%', p.state;
      end if;
      update public.parcels set state = 'OUT_FOR_DELIVERY', assigned_rider_id = p_rider where id = p.id;
      insert into public.parcel_events (parcel_id, event_type, node_id, actor_id, occurred_at, payload)
      values (p.id, 'dispatched', p_node, (select auth.uid()), now(), jsonb_build_object('rider', p_rider));
      out := out || jsonb_build_object('awb', a, 'ok', true, 'attempt', p.attempts + 1);
    exception when others then
      out := out || jsonb_build_object('awb', a, 'ok', false,
        'error', case when sqlerrm like 'Maximum 3 delivery attempts%' then 'MAX_ATTEMPTS' else split_part(sqlerrm, ':', 1) end);
    end;
  end loop;
  return out;
end $$;

-- What a hub screen needs: parcels here (by stage) and the riders based here.
create function public.hub_board(p_node uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  if not private.can_work_node(p_node) then
    raise exception 'NOT_STAFF_AT_THIS_NODE' using errcode = 'insufficient_privilege';
  end if;
  return jsonb_build_object(
    'node', (select jsonb_build_object('id', n.id, 'code', n.code, 'city', c.name)
             from public.nodes n join public.cities c on c.id = n.city_id where n.id = p_node),
    'ready', coalesce((select jsonb_agg(jsonb_build_object('awb', p.awb, 'state', p.state, 'attempts', p.attempts,
        'area', left(p.receiver_address, 60), 'cod_minor', p.cod_amount_minor) order by p.updated_at)
      from public.parcels p
      where p.current_node_id = p_node and p.destination_node_id = p_node
        and p.state in ('IN_HUB', 'DEST_HUB', 'ON_HOLD', 'ATTEMPT_FAILED')), '[]'::jsonb),
    'outbound', (select count(*) from public.parcels p
      where p.current_node_id = p_node and p.destination_node_id is distinct from p_node and p.state = 'IN_HUB'),
    'out_for_delivery', (select count(*) from public.parcels p
      where p.current_node_id = p_node and p.state = 'OUT_FOR_DELIVERY'),
    'riders', coalesce((select jsonb_agg(jsonb_build_object('id', r.profile_id, 'name', pr.full_name,
        'out_now', (select count(*) from public.parcels x where x.assigned_rider_id = r.profile_id and x.state = 'OUT_FOR_DELIVERY'))
        order by pr.full_name)
      from public.riders r join public.profiles pr on pr.id = r.profile_id
      where r.home_node_id = p_node and r.active), '[]'::jsonb)
  );
end $$;

-- Nodes the signed-in staff member can work (for the node picker).
create function public.my_hub_nodes() returns table (id uuid, code text, city text)
language sql stable security definer set search_path = '' as $$
  select n.id, n.code, c.name from public.nodes n join public.cities c on c.id = n.city_id
  where n.id in (select private.my_node_ids())
     or private.has_any_role(array['super_admin', 'admin']::public.app_role[])
  order by n.code
$$;

revoke all on function private.can_work_node(uuid), private.delivery_node_for_city(uuid) from public, anon;
grant execute on function private.can_work_node(uuid), private.delivery_node_for_city(uuid) to authenticated;
revoke all on function public.hub_receive(uuid, text[]), public.dispatch_for_delivery(uuid, uuid, text[]),
  public.hub_board(uuid), public.my_hub_nodes() from public, anon;
grant execute on function public.hub_receive(uuid, text[]), public.dispatch_for_delivery(uuid, uuid, text[]),
  public.hub_board(uuid), public.my_hub_nodes() to authenticated;
