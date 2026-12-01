-- T-055 bulk booking tests (FL-05). Always rolls back; success = ERROR: ALL_TESTS_PASSED.

do $$
declare
  a1 uuid := gen_random_uuid(); a2 uuid := gen_random_uuid();
  ok_u uuid := gen_random_uuid(); new_u uuid := gen_random_uuid();
  isb uuid; rwp uuid; rs uuid; s_ok uuid; s_new uuid;
  rows jsonb; r jsonb; r2 jsonb; failed boolean; msg text; n int;
begin
  select id into isb from public.cities where name = 'Islamabad';
  select id into rwp from public.cities where name = 'Rawalpindi';
  insert into auth.users (id, email)
  select u, 'bulk' || i || '@example.test' from unnest(array[a1, a2, ok_u, new_u]) with ordinality t(u, i);
  insert into public.profiles (id, full_name)
  select u, 'Bulk Person ' || i from unnest(array[a1, a2, ok_u, new_u]) with ordinality t(u, i)
  on conflict (id) do nothing;
  insert into public.role_assignments (profile_id, role) values (a1, 'admin'), (a2, 'admin');
  insert into public.sellers (business_name, status, kyc_status, risk_tier, pickup_city_id)
  values ('Bulk Shop', 'active', 'approved', 'C', isb) returning id into s_ok;
  insert into public.sellers (business_name, status, kyc_status, pickup_city_id)
  values ('Waiting Bulk Shop', 'pending', 'submitted', isb) returning id into s_new;
  insert into public.role_assignments (profile_id, role, seller_id)
  values (ok_u, 'seller_owner', s_ok), (new_u, 'seller_owner', s_new);

  -- an active rate card, made by one admin and switched on by another
  execute 'reset role';
  update public.pricing_rule_sets set status = 'RETIRED', retired_at = now() where country_code = 'PK' and status = 'ACTIVE';
  execute 'set local role authenticated';
  perform set_config('request.jwt.claims', json_build_object('sub', a1, 'role', 'authenticated', 'aal', 'aal2')::text, true);
  insert into public.pricing_rule_sets (country_code, version, name, created_by)
  values ('PK', 902, 'Bulk test rates', a1) returning id into rs;
  insert into public.pricing_rates (rule_set_id, service, weight_from_g, weight_to_g, base_minor,
      per_extra_kg_minor, cod_fee_bps, cod_fee_min_minor, tier)
  values (rs, 'intra_city', 0, 1000, 15000, 3000, 100, 3000, 'account'),
         (rs, 'inter_city', 0, 1000, 22000, 5000, 100, 3000, 'account'),
         (rs, 'intra_city', 0, 1000, 25000, 4000, 150, 4000, 'walk_in'),
         (rs, 'inter_city', 0, 1000, 35000, 6000, 150, 4000, 'walk_in');
  perform set_config('request.jwt.claims', json_build_object('sub', a2, 'role', 'authenticated', 'aal', 'aal2')::text, true);
  perform public.activate_rule_set(rs);

  -- 1. three good rows and two bad ones: good rows book, bad rows report their reason
  perform set_config('request.jwt.claims', json_build_object('sub', ok_u, 'role', 'authenticated', 'aal', 'aal1')::text, true);
  rows := jsonb_build_array(
    jsonb_build_object('name', 'Ahmed', 'phone', '+923001234567', 'address', 'House 1, Street 2, Saddar', 'city', rwp, 'weight_g', 800, 'cod_minor', 300000),
    jsonb_build_object('name', 'Sana', 'phone', '+923111234567', 'address', 'Flat 3, Blue Area', 'city', isb, 'weight_g', 400),
    jsonb_build_object('name', 'Bilal', 'phone', '+923221234567', 'address', 'Shop 5, Main Bazaar', 'city', rwp, 'weight_g', 500, 'cod_minor', 2000000),
    jsonb_build_object('name', 'Hina', 'phone', '03001234567', 'address', 'House 9, Model Town', 'city', rwp, 'weight_g', 500),
    jsonb_build_object('name', 'Zara', 'phone', '+923331234567', 'address', 'House 4, F-7', 'city', isb, 'weight_g', 1200, 'cod_minor', 150000));
  r := public.book_parcels_bulk('bulk-test-batch-1', rows);
  assert (r ->> 'booked')::int = 3 and (r ->> 'failed')::int = 2, 'three booked, two failed: ' || r::text;
  assert (r -> 'rows' -> 2 ->> 'error') = 'COD_OVER_LIMIT:1000000', 'row 3 over the tier limit';
  assert (r -> 'rows' -> 3 ->> 'ok')::boolean = false, 'row 4 bad phone';
  assert (r -> 'rows' -> 0 ->> 'awb') ~ '^REPK[0-9]{10}$', 'row 1 has an AWB';
  assert (select count(*) from public.parcels where seller_id = s_ok and booked_via = 'bulk_upload') = 3,
    'only good rows saved, marked as bulk';

  -- 2. the same file again books nothing new
  r2 := public.book_parcels_bulk('bulk-test-batch-1', rows);
  assert (r2 -> 'rows' -> 0 ->> 'awb') = (r -> 'rows' -> 0 ->> 'awb') and (r2 -> 'rows' -> 0 ->> 'repeat')::boolean,
    'upload again returns the same parcel';
  select count(*) into n from public.parcels where seller_id = s_ok;
  assert n = 3, 'no duplicates after a repeat upload';

  -- 3. limits on the batch itself
  failed := false;
  begin perform public.book_parcels_bulk('bulk-test-batch-2', '[]'::jsonb);
  exception when check_violation then failed := true; msg := sqlerrm; end;
  assert failed and msg = 'NO_ROWS', 'empty file refused';
  failed := false;
  begin perform public.book_parcels_bulk('bulk-test-batch-3',
    (select jsonb_agg(rows -> 1) from generate_series(1, 201)));
  exception when check_violation then failed := true; msg := sqlerrm; end;
  assert failed and msg = 'TOO_MANY_ROWS', 'more than 200 rows refused';

  -- 4. sellers still in review cannot bulk book
  perform set_config('request.jwt.claims', json_build_object('sub', new_u, 'role', 'authenticated', 'aal', 'aal1')::text, true);
  failed := false;
  begin perform public.book_parcels_bulk('bulk-test-batch-4', rows);
  exception when insufficient_privilege then failed := true; msg := sqlerrm; end;
  assert failed and msg = 'SELLER_NOT_APPROVED', 'unapproved seller refused';

  -- 5. single booking still works through the shared rules
  perform set_config('request.jwt.claims', json_build_object('sub', ok_u, 'role', 'authenticated', 'aal', 'aal1')::text, true);
  r := public.book_parcel('Omar', '+923451234567', 'House 7, G-9', rwp, 600, 0, 0, 'single-after-bulk');
  assert r ->> 'service' = 'inter_city' and (r -> 'quote' ->> 'tier') = 'account', 'single booking unchanged';
  assert (select booked_via from public.parcels where id = (r ->> 'parcel_id')::uuid) = 'seller_portal', 'single = portal';

  -- 6. privileges
  execute 'reset role';
  assert not has_function_privilege('anon', 'public.book_parcels_bulk(text, jsonb, uuid)', 'execute'), 'anon cannot bulk book';
  assert not has_function_privilege('authenticated',
    'private.book_parcel_for(uuid, text, text, text, uuid, int, bigint, bigint, text, text, public.booking_channel)', 'execute'),
    'shared booking rules are internal';

  raise exception 'ALL_TESTS_PASSED';
end $$;
