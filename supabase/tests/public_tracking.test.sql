-- T-068 public tracking. Always rolls back; success = ERROR: ALL_TESTS_PASSED.
do $$
declare
  u_seller uuid := gen_random_uuid(); s_id uuid; isb uuid; isb_city uuid; p1 uuid; a text;
  r jsonb; txt text; i int;
begin
  select id, city_id into isb, isb_city from public.nodes where code = 'ISB-HUB-01';
  insert into auth.users (id, email) values (u_seller, 'track1@example.test');
  insert into public.profiles (id, full_name) values (u_seller, 'Track Person');
  insert into public.sellers (business_name, status) values ('Shop Track', 'active') returning id into s_id;
  insert into public.parcels (country_code, seller_id, booked_via, service, origin_node_id, destination_node_id,
      receiver_name, receiver_phone, receiver_email, receiver_address, receiver_city_id, weight_grams,
      cod_amount_minor, delivery_fee_minor)
  values ('PK', s_id, 'seller_portal', 'intra_city', isb, isb, 'Ahmed Secret', '+923001234567', 'secret@example.test',
      'House 99, Secret Street', isb_city, 500, 777700, 30000)
  returning id, awb into p1, a;
  update public.parcels set state = 'CONFIRMED' where id = p1;
  update public.parcels set state = 'PICKED' where id = p1;
  update public.parcels set state = 'IN_HUB', current_node_id = isb where id = p1;

  r := public.track_parcel(lower(substr(a, 1, 6)) || '-' || substr(a, 7));
  assert (r ->> 'found')::boolean and r ->> 'awb' = a, 'found, even when typed loosely';
  assert r ->> 'state' = 'IN_HUB', 'current state shown';
  assert jsonb_array_length(r -> 'events') >= 4, 'timeline lists every step (booked, confirmed, picked, in hub)';
  assert r ->> 'destination_city' is not null, 'destination city shown';
  assert r ->> 'service' in ('intra_city', 'inter_city', 'partner', 'on_demand'), 'T-545: service shown for the expected day';

  txt := r::text;
  assert txt not like '%Ahmed Secret%' and txt not like '%+923001234567%' and txt not like '%secret@example%'
     and txt not like '%Secret Street%' and txt not like '%777700%' and not (r ? 'cod_amount_minor'),
     'no buyer name, phone, email, address or COD amount';

  r := public.track_parcel(substr(a, 1, 13) || ((substr(a, 14, 1)::int + 1) % 10)::text);
  assert r ->> 'error' = 'INVALID_AWB', 'a wrong check digit is refused before any lookup';
  r := public.track_parcel(private.format_awb('PK', 999999999));
  assert not (r ->> 'found')::boolean and r ->> 'error' is null, 'valid but unknown number: not found';

  for i in 1..30 loop r := public.track_parcel(a); end loop;   -- 31 lookups so far for this number
  assert r ->> 'error' = 'RATE_LIMITED', 'more than 30 lookups a minute for one number are stopped';

  assert has_function_privilege('anon', 'public.track_parcel(text)', 'execute'), 'visitors can track';
  assert not has_function_privilege('anon', 'private.track_hit(text, integer)', 'execute'), 'the limiter is private';

  raise exception 'ALL_TESTS_PASSED';
end $$;
