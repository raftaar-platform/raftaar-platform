-- T-302 (ADR 0039): seller API keys. Only the owner makes and revokes keys; the hash is never
-- readable; a key books and tracks only its own seller's parcels; idempotent; revoked keys stop;
-- 60 requests a minute. Always rolls back; success = ERROR: ALL_TESTS_PASSED.
do $$
declare
  u_own uuid := gen_random_uuid(); u_staff uuid := gen_random_uuid(); u_other uuid := gen_random_uuid();
  a1 uuid := gen_random_uuid(); a2 uuid := gen_random_uuid(); rs uuid;
  sa uuid; sb uuid; isb uuid; city uuid; k jsonb; k2 jsonb; key text; key_b text; r jsonb; r2 jsonb; failed boolean; i int;
begin
  update public.withholding_rules set effective_from = date '2000-01-01', effective_to = date '2000-01-02';
  select id, city_id into isb, city from public.nodes where code = 'ISB-HUB-01';
  insert into auth.users (id, email) values (u_own, 'api-own@example.test'), (u_staff, 'api-staff@example.test'),
    (u_other, 'api-other@example.test'), (a1, 'api-a1@example.test'), (a2, 'api-a2@example.test');
  insert into public.profiles (id, full_name) values (u_own, 'Ahmed'), (u_staff, 'Bilal'), (u_other, 'Sana'), (a1, 'Admin One'), (a2, 'Admin Two')
  on conflict (id) do nothing;
  insert into public.sellers (business_name, status, kyc_status, pickup_city_id, phone, pickup_address)
  values ('Ahmed Store', 'active', 'approved', city, '+923004440001', 'House 1, Street 2, G-9') returning id into sa;
  insert into public.sellers (business_name, status, kyc_status, pickup_city_id, phone, pickup_address)
  values ('Sana Store', 'active', 'approved', city, '+923004440002', 'Shop 4, Street 5, F-7') returning id into sb;
  insert into public.role_assignments (profile_id, role, seller_id)
  values (u_own, 'seller_owner', sa), (u_staff, 'seller_staff', sa), (u_other, 'seller_owner', sb);

  insert into public.role_assignments (profile_id, role) values (a1, 'admin'), (a2, 'admin');
  delete from public.tax_rules;
  update public.pricing_rule_sets set status = 'RETIRED', retired_at = now() where country_code = 'PK' and status = 'ACTIVE';
  execute 'set local role authenticated';
  perform set_config('request.jwt.claims', json_build_object('sub', a1, 'role', 'authenticated', 'aal', 'aal2')::text, true);
  insert into public.pricing_rule_sets (country_code, version, name, created_by) values ('PK', 926, 'API test', a1) returning id into rs;
  insert into public.pricing_rates (rule_set_id, service, weight_from_g, weight_to_g, base_minor, per_extra_kg_minor, cod_fee_bps, cod_fee_min_minor, tier)
  values (rs, 'intra_city', 0, 1000, 15000, 3000, 100, 3000, 'account'), (rs, 'inter_city', 0, 1000, 22000, 5000, 100, 3000, 'account'),
         (rs, 'intra_city', 0, 1000, 25000, 4000, 150, 4000, 'walk_in'), (rs, 'inter_city', 0, 1000, 35000, 6000, 150, 4000, 'walk_in');
  perform set_config('request.jwt.claims', json_build_object('sub', a2, 'role', 'authenticated', 'aal', 'aal2')::text, true);
  perform public.activate_rule_set(rs);
  -- A. only the owner makes a key; it is shown once and only its hash is stored
  perform set_config('request.jwt.claims', json_build_object('sub', u_staff, 'role', 'authenticated')::text, true);
  failed := false;
  begin perform public.create_seller_api_key(sa, 'Shop system'); exception when insufficient_privilege then failed := true; end;
  assert failed, 'A: staff cannot make keys';
  perform set_config('request.jwt.claims', json_build_object('sub', u_own, 'role', 'authenticated')::text, true);
  k := public.create_seller_api_key(sa, 'Shop system');
  key := k ->> 'key';
  assert key ~ '^rx_live_[A-Za-z0-9]{40}$' and k ->> 'prefix' = left(key, 12), 'A: key format';
  failed := false;
  begin perform key_hash from public.seller_api_keys; exception when insufficient_privilege then failed := true; end;
  assert failed, 'A: hash not readable';
  assert (select count(*) from public.seller_api_keys) = 1, 'A: owner sees own key';
  perform set_config('request.jwt.claims', json_build_object('sub', u_other, 'role', 'authenticated')::text, true);
  assert (select count(*) from public.seller_api_keys) = 0, 'A: other seller sees none';
  key_b := public.create_seller_api_key(sb, 'Other shop') ->> 'key';

  -- B. booking through the key (no signed-in user), by city name; retry returns the same parcel
  execute 'set local role anon';
  perform set_config('request.jwt.claims', '{}', true);
  r := public.api_book_parcel(key, jsonb_build_object('receiver_name', 'Ali', 'receiver_phone', '+923001234569',
    'receiver_address', 'House 5, Street 6, G-10', 'city', 'islamabad', 'weight_grams', 500,
    'cod_amount_minor', 0, 'idempotency_key', 'api-test-0001'));
  assert r ->> 'awb' ~ '^REPK' and (r ->> 'repeat')::boolean = false, 'B: booked ' || r::text;
  r2 := public.api_book_parcel(key, jsonb_build_object('receiver_name', 'Ali', 'receiver_phone', '+923001234569',
    'receiver_address', 'House 5, Street 6, G-10', 'city', 'Islamabad', 'weight_grams', 500,
    'cod_amount_minor', 0, 'idempotency_key', 'api-test-0001'));
  assert r2 ->> 'awb' = r ->> 'awb' and (r2 ->> 'repeat')::boolean, 'B: idempotent';
  execute 'reset role';
  assert (select booked_via::text = 'api' and seller_id = sa from public.parcels where awb = r ->> 'awb'), 'B: api channel, own seller';
  execute 'set local role anon';

  -- C. tracking: own parcel yes, another seller's no; bad key refused
  assert public.api_get_parcel(key, lower(r ->> 'awb')) ->> 'state' is not null, 'C: track own';
  failed := false;
  begin perform public.api_get_parcel(key_b, r ->> 'awb'); exception when no_data_found then failed := true; end;
  assert failed, 'C: not another seller''s parcel';
  failed := false;
  begin perform public.api_get_parcel('rx_live_' || repeat('A', 40), r ->> 'awb'); exception when insufficient_privilege then failed := true; end;
  assert failed, 'C: wrong key';

  -- D. rate limit: the 61st request in a minute is refused
  for i in 1..57 loop perform public.api_get_parcel(key, r ->> 'awb'); end loop;
  failed := false;
  begin perform public.api_get_parcel(key, r ->> 'awb'); exception when check_violation then failed := sqlerrm = 'RATE_LIMITED'; end;
  assert failed, 'D: rate limited';

  -- E. revoked keys stop at once
  execute 'set local role authenticated';
  perform set_config('request.jwt.claims', json_build_object('sub', u_own, 'role', 'authenticated')::text, true);
  assert public.revoke_seller_api_key((k ->> 'id')::uuid) = 'ok', 'E: revoked';
  execute 'set local role anon';
  failed := false;
  begin perform public.api_get_parcel(key, r ->> 'awb'); exception when insufficient_privilege then failed := true; end;
  assert failed, 'E: revoked key refused';

  raise exception 'ALL_TESTS_PASSED';
end $$;
