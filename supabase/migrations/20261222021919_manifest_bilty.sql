-- T-156: the bus or truck company's bilty (waybill) number on each manifest, set by the origin
-- hub before arrival, searchable by hub staff and shown on public tracking with the carrier.
alter table public.manifests
  add column bilty_number text check (bilty_number is null or bilty_number ~ '^[A-Za-z0-9/-]{3,30}$');
create index manifests_bilty_idx on public.manifests (upper(bilty_number)) where bilty_number is not null;

create function public.set_manifest_bilty(p_manifest uuid, p_bilty text) returns text
language plpgsql security definer set search_path = '' as $$
declare
  m public.manifests;
  v text := nullif(upper(regexp_replace(coalesce(p_bilty, ''), '\s', '', 'g')), '');
begin
  select * into m from public.manifests where id = p_manifest for update;
  if not found then return 'not_found'; end if;
  if not private.works_at((select origin_node_id from public.corridors where id = m.corridor_id)) then
    raise exception 'NOT_YOUR_HUB' using errcode = 'insufficient_privilege';
  end if;
  if m.status = 'ARRIVED' then return 'arrived'; end if;
  if v is not null and v !~ '^[A-Z0-9/-]{3,30}$' then return 'bilty'; end if;
  update public.manifests set bilty_number = v where id = m.id;
  insert into public.audit_log (actor_id, action, entity_type, entity_id, old_value, new_value)
  values ((select auth.uid()), 'manifest.bilty', 'manifest', m.id::text,
    jsonb_build_object('bilty', m.bilty_number), jsonb_build_object('bilty', v));
  return 'ok';
end $$;
revoke all on function public.set_manifest_bilty(uuid, text) from public, anon;
grant execute on function public.set_manifest_bilty(uuid, text) to authenticated;

-- Public tracking now includes the linehaul leg (bilty, carrier).
create or replace function public.track_parcel(p_awb text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_awb text := upper(regexp_replace(coalesce(p_awb, ''), '[^0-9A-Za-z]', '', 'g'));
  hdrs jsonb := coalesce(nullif(current_setting('request.headers', true), '')::jsonb, '{}'::jsonb);
  caller text := coalesce(hdrs ->> 'cf-connecting-ip', split_part(hdrs ->> 'x-forwarded-for', ',', 1), 'unknown');
  p public.parcels%rowtype;
begin
  if v_awb !~ '^RE[A-Z]{2}[0-9]{10}$'
     or private.luhn_check_digit(substr(v_awb, 5, 9))::text <> substr(v_awb, 14, 1) then
    return jsonb_build_object('found', false, 'error', 'INVALID_AWB');
  end if;
  if not private.track_hit('caller:' || md5(caller), 300) or not private.track_hit('awb:' || v_awb, 30) then
    return jsonb_build_object('found', false, 'error', 'RATE_LIMITED');
  end if;

  select * into p from public.parcels x where x.awb = v_awb;
  if p.id is null then
    return jsonb_build_object('found', false);
  end if;

  return jsonb_build_object(
    'found', true,
    'awb', p.awb,
    'state', p.state,
    'origin_city', (select c.name from public.nodes n join public.cities c on c.id = n.city_id where n.id = p.origin_node_id),
    'destination_city', (select c.name from public.cities c where c.id = p.receiver_city_id),
    'delivered_at', p.delivered_at,
    -- T-156: the bus or truck leg, once the parcel is on a manifest (bilty and carrier name only)
    'linehaul', (
      select jsonb_build_object('bilty', m.bilty_number, 'carrier', o.name, 'status', m.status)
      from public.crate_parcels cp
      join public.manifest_crates mc on mc.crate_id = cp.crate_id
      join public.manifests m on m.id = mc.manifest_id and m.status <> 'DRAFT'
      left join public.carrier_contracts cc on cc.id = m.carrier_contract_id
      left join public.transport_operators o on o.id = cc.operator_id
      where cp.parcel_id = p.id
      order by m.locked_at desc nulls last limit 1),
    'events', coalesce((
      select jsonb_agg(jsonb_build_object('state', e.to_state, 'at', e.occurred_at, 'city', c.name) order by e.occurred_at, e.id)
      from public.parcel_events e
      left join public.nodes n on n.id = e.node_id
      left join public.cities c on c.id = n.city_id
      where e.parcel_id = p.id and e.to_state is not null
    ), '[]'::jsonb));
end $$;

