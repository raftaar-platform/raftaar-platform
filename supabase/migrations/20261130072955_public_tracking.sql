-- T-068 public tracking. Anyone with a tracking number sees the journey, never personal data.
--
-- Returned: state, origin and destination city names, delivery time, and a timeline of state
-- changes (state, time, city of the hub). Never: buyer name, phone, address, email, COD amount,
-- delivery code, rider or seller. Tracking numbers are checked (Luhn digit) before any lookup.
-- Rate limits: 30 lookups a minute per tracking number, 300 a minute per caller (IP as seen by
-- the API gateway; calls from our own website share one key, hence the generous limit).

create table private.track_rate (
  bucket        text not null,
  window_start  timestamptz not null,
  hits          int not null default 0,
  primary key (bucket, window_start)
);

create function private.track_hit(p_bucket text, p_limit int) returns boolean
language plpgsql security definer set search_path = '' as $$
declare
  w timestamptz := date_trunc('minute', now());
  n int;
begin
  insert into private.track_rate (bucket, window_start, hits) values (p_bucket, w, 1)
  on conflict (bucket, window_start) do update set hits = private.track_rate.hits + 1
  returning hits into n;
  if random() < 0.01 then
    delete from private.track_rate where window_start < now() - interval '1 hour';
  end if;
  return n <= p_limit;
end $$;

create function public.track_parcel(p_awb text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  awb text := upper(regexp_replace(coalesce(p_awb, ''), '[^0-9A-Za-z]', '', 'g'));
  hdrs jsonb := coalesce(nullif(current_setting('request.headers', true), '')::jsonb, '{}'::jsonb);
  caller text := coalesce(hdrs ->> 'cf-connecting-ip', split_part(hdrs ->> 'x-forwarded-for', ',', 1), 'unknown');
  p public.parcels%rowtype;
begin
  if awb !~ '^RE[A-Z]{2}[0-9]{10}$'
     or private.luhn_check_digit(substr(awb, 5, 9))::text <> substr(awb, 14, 1) then
    return jsonb_build_object('found', false, 'error', 'INVALID_AWB');
  end if;
  if not private.track_hit('caller:' || md5(caller), 300) or not private.track_hit('awb:' || awb, 30) then
    return jsonb_build_object('found', false, 'error', 'RATE_LIMITED');
  end if;

  select * into p from public.parcels where parcels.awb = track_parcel.awb;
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

revoke all on function public.track_parcel(text) from public;
grant execute on function public.track_parcel(text) to anon, authenticated;
revoke all on function private.track_hit(text, int) from public, anon, authenticated;
