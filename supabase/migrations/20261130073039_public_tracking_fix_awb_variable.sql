-- T-068 follow-up: the variable "awb" clashed with the column name; renamed to v_awb.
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
    'events', coalesce((
      select jsonb_agg(jsonb_build_object('state', e.to_state, 'at', e.occurred_at, 'city', c.name) order by e.occurred_at, e.id)
      from public.parcel_events e
      left join public.nodes n on n.id = e.node_id
      left join public.cities c on c.id = n.city_id
      where e.parcel_id = p.id and e.to_state is not null
    ), '[]'::jsonb));
end $$;
