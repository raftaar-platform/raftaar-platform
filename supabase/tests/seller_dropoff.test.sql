-- T-061 seller drop-off at the counter. Always rolls back; success = ERROR: ALL_TESTS_PASSED.
do $$
declare
  a1 uuid := gen_random_uuid(); a2 uuid := gen_random_uuid(); agent uuid := gen_random_uuid(); other uuid := gen_random_uuid();
  ok_u uuid := gen_random_uuid(); s2_u uuid := gen_random_uuid();
  isb uuid; rs uuid; s1 uuid; s2 uuid; isb_node uuid; rwp_node uuid; r jsonb; j jsonb; w jsonb;
  awb1 text; awb2 text; awb3 text; awbw text; failed boolean; rno bigint;
begin
  select id into isb from public.cities where name = 'Islamabad';
  select id into isb_node from public.nodes where code = 'ISB-HUB-01';
  select id into rwp_node from public.nodes where code = 'RWP-HUB-01';
  insert into auth.users (id, email)
  select u, 'sd' || i || '@example.test' from unnest(array[a1, a2, agent, other, ok_u, s2_u]) with ordinality t(u, i);
  insert into public.profiles (id, full_name, email)
  select u, 'Dropoff Test ' || i, 'sd' || i || '@example.test' from unnest(array[a1, a2, agent, other, ok_u, s2_u]) with ordinality t(u, i)
  on conflict (id) do update set email = excluded.email;
  insert into public.role_assignments (profile_id, role) values (a1, 'admin'), (a2, 'admin');
  insert into public.role_assignments (profile_id, role, node_id) values (agent, 'counter_agent', isb_node), (other, 'counter_agent', rwp_node);
  insert into public.sellers (business_name, status, kyc_status, risk_tier, pickup_city_id) values ('Drop Shop', 'active', 'approved', 'C', isb) returning id into s1;
  insert into public.sellers (business_name, status, kyc_status, risk_tier, pickup_city_id) values ('Second Shop', 'active', 'approved', 'C', isb) returning id into s2;
  insert into public.role_assignments (profile_id, role, seller_id) values (ok_u, 'seller_owner', s1), (s2_u, 'seller_owner', s2);
  update public.pricing_rule_sets set status = 'RETIRED', retired_at = now() where country_code = 'PK' and status = 'ACTIVE';
  execute 'set local role authenticated';
  perform set_config('request.jwt.claims', json_build_object('sub', a1, 'role', 'authenticated', 'aal', 'aal2')::text, true);
  insert into public.pricing_rule_sets (country_code, version, name, created_by) values ('PK', 911, 'Dropoff test rates', a1) returning id into rs;
  insert into public.pricing_rates (rule_set_id, service, weight_from_g, weight_to_g, base_minor, per_extra_kg_minor, cod_fee_bps, cod_fee_min_minor, tier)
  values (rs, 'intra_city', 0, 1000, 15000, 3000, 100, 3000, 'account'), (rs, 'inter_city', 0, 1000, 22000, 5000, 100, 3000, 'account'),
         (rs, 'intra_city', 0, 1000, 25000, 4000, 150, 4000, 'walk_in'), (rs, 'inter_city', 0, 1000, 35000, 6000, 150, 4000, 'walk_in');
  perform set_config('request.jwt.claims', json_build_object('sub', a2, 'role', 'authenticated', 'aal', 'aal2')::text, true);
  perform public.activate_rule_set(rs);
  perform set_config('request.jwt.claims', json_build_object('sub', ok_u, 'role', 'authenticated', 'aal', 'aal1')::text, true);
  r := public.book_parcels_bulk('drop-batch-1', jsonb_build_array(
    jsonb_build_object('name', 'Ahmed', 'phone', '+923001234567', 'address', 'House 1, Street 7, F-7', 'city', isb, 'weight_g', 800),
    jsonb_build_object('name', 'Sana', 'phone', '+923111234567', 'address', 'Flat 3, Blue Area', 'city', isb, 'weight_g', 400)));
  awb1 := r -> 'rows' -> 0 ->> 'awb'; awb2 := r -> 'rows' -> 1 ->> 'awb';
  perform set_config('request.jwt.claims', json_build_object('sub', s2_u, 'role', 'authenticated', 'aal', 'aal1')::text, true);
  r := public.book_parcels_bulk('drop-batch-2', jsonb_build_array(
    jsonb_build_object('name', 'Bilal', 'phone', '+923221234567', 'address', 'Shop 5, Jinnah Super', 'city', isb, 'weight_g', 300)));
  awb3 := r -> 'rows' -> 0 ->> 'awb';
  perform set_config('request.jwt.claims', json_build_object('sub', agent, 'role', 'authenticated', 'aal', 'aal1')::text, true);
  w := public.counter_book(isb_node, 'Walk In', '+923221234567', 'Sana', '+923111234567', 'Flat 3, Blue Area', isb, 400, 0, 'cash', 'drop-test-walkin');
  awbw := w ->> 'awb';

  -- 1. other outlet cannot take drop-offs here
  perform set_config('request.jwt.claims', json_build_object('sub', other, 'role', 'authenticated', 'aal', 'aal1')::text, true);
  failed := false;
  begin perform public.counter_dropoff(isb_node, array[awb1]); exception when insufficient_privilege then failed := true; end;
  assert failed, 'other outlet blocked';

  -- 2. mixed scan: two sellers ok, walk-in refused, unknown refused, duplicates collapsed
  perform set_config('request.jwt.claims', json_build_object('sub', agent, 'role', 'authenticated', 'aal', 'aal1')::text, true);
  j := public.counter_dropoff(isb_node, array[awb1, lower(awb2), awb2, awb3, awbw, 'REPK9999999999']);
  assert (select count(*) from jsonb_array_elements(j -> 'rows') e where (e ->> 'ok')::boolean) = 3, 'three taken: ' || j::text;
  assert (select e ->> 'error' from jsonb_array_elements(j -> 'rows') e where e ->> 'awb' = awbw) = 'NOT_A_SELLER_PARCEL', 'walk-in refused';
  assert (select e ->> 'error' from jsonb_array_elements(j -> 'rows') e where e ->> 'awb' = 'REPK9999999999') = 'NOT_FOUND', 'unknown refused';
  assert jsonb_array_length(j -> 'receipts') = 2, 'one receipt per seller';
  assert (select (e ->> 'count')::int from jsonb_array_elements(j -> 'receipts') e where (e ->> 'seller_id')::uuid = s1) = 2, 'seller 1 count';
  select (e ->> 'receipt_no')::bigint into rno from jsonb_array_elements(j -> 'receipts') e where (e ->> 'seller_id')::uuid = s1;

  -- 3. parcels are IN_HUB at the outlet; seller emailed; second scan refused
  execute 'reset role';
  assert (select bool_and(state = 'IN_HUB' and current_node_id = isb_node) from public.parcels where awb in (awb1, awb2, awb3)), 'in hub';
  assert exists (select 1 from public.notifications where template = 'seller_dropoff' and recipient_email = 'sd5@example.test' and payload ->> 'count' = '2'), 'seller emailed';
  execute 'set local role authenticated';
  perform set_config('request.jwt.claims', json_build_object('sub', agent, 'role', 'authenticated', 'aal', 'aal1')::text, true);
  j := public.counter_dropoff(isb_node, array[awb1]);
  assert (j -> 'rows' -> 0 ->> 'error') = 'NOT_WAITING_FOR_PICKUP' and jsonb_array_length(j -> 'receipts') = 0, 'no double drop-off';

  -- 4. receipt: outlet and the seller can read; another seller cannot
  r := public.dropoff_receipt(rno);
  assert jsonb_array_length(r -> 'awbs') = 2 and r ->> 'seller' = 'Drop Shop', 'receipt';
  perform set_config('request.jwt.claims', json_build_object('sub', ok_u, 'role', 'authenticated', 'aal', 'aal1')::text, true);
  perform public.dropoff_receipt(rno);
  assert (select count(*) from public.seller_dropoffs) = 1, 'seller sees own drop-off only';
  perform set_config('request.jwt.claims', json_build_object('sub', s2_u, 'role', 'authenticated', 'aal', 'aal1')::text, true);
  failed := false;
  begin perform public.dropoff_receipt(rno); exception when check_violation then failed := true; end;
  assert failed, 'other seller blocked';

  raise exception 'ALL_TESTS_PASSED';
end $$;
