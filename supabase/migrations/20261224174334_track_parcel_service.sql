-- T-545: /track shows the buyer an expected delivery day (packages/domain/src/expected-delivery.ts).
-- Before pickup that needs the service (intra-city, inter-city, ...), so track_parcel now returns it.
-- Same function as in 20261224093943_delivery_promise.sql plus one field. Read-only.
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
    -- T-545: service type, for the expected-day estimate before pickup
    'service', p.service,
    -- T-520: the promised delivery date, and whether the fee was credited for lateness
    'promised_on', private.delivery_promise_on(p.id),
    'late_credited', exists (select 1 from public.late_delivery_credits l where l.parcel_id = p.id),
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
