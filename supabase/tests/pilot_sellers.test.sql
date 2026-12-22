-- T-201: pilot seller list and funnel. Always rolls back; success = ERROR: ALL_TESTS_PASSED.
do $$
declare
  v_adm uuid := gen_random_uuid(); v_u1 uuid := gen_random_uuid(); v_u2 uuid := gen_random_uuid();
  v_u3 uuid := gen_random_uuid(); v_city uuid; v_node uuid; v_s1 uuid; v_s2 uuid; v_f jsonb; v_failed boolean;
begin
  select id into v_node from public.nodes where code = 'ISB-HUB-01';
  select id into v_city from public.cities where name = 'Islamabad' and country_code = 'PK';
  insert into auth.users (id, email) values (v_adm, 'pa@example.test'), (v_u1, 'pilot1@example.test'),
    (v_u2, 'pilot2@example.test'), (v_u3, 'pilot3@example.test');
  insert into public.profiles (id, full_name) values (v_adm, 'Admin'), (v_u1, 'Ahmed'), (v_u2, 'Sana'), (v_u3, 'Bilal')
  on conflict (id) do nothing;
  update public.profiles set email = u.email from auth.users u where u.id = profiles.id and u.id in (v_u1, v_u2, v_u3);
  insert into public.role_assignments (profile_id, role) values (v_adm, 'admin');
  insert into public.sellers (business_name, status, kyc_status, pickup_city_id)
  values ('Pilot Shop One', 'pending', 'submitted', v_city) returning id into v_s1;
  insert into public.sellers (business_name, status, kyc_status, risk_tier, pickup_city_id)
  values ('Pilot Shop Two', 'active', 'approved', 'C', v_city) returning id into v_s2;
  insert into public.role_assignments (profile_id, role, seller_id) values (v_u1, 'seller_owner', v_s1), (v_u2, 'seller_owner', v_s2);
  insert into public.parcels (country_code, seller_id, booked_via, service, receiver_name, receiver_phone,
    receiver_address, receiver_city_id, weight_grams, currency, cod_amount_minor, delivery_fee_minor,
    origin_node_id, destination_node_id, current_node_id)
  values ('PK', v_s2, 'seller_portal', 'intra_city', 'Ahmed', '+923001234567', 'House 1, Street 2, G-9',
    v_city, 500, 'PKR', 0, 15000, v_node, v_node, v_node);

  execute 'set local role authenticated';
  -- A. a seller cannot add or list pilots
  perform set_config('request.jwt.claims', json_build_object('sub', v_u1, 'role', 'authenticated', 'aal', 'aal2')::text, true);
  v_failed := false;
  begin perform public.add_pilot_seller('x@example.test', 'X Shop');
  exception when insufficient_privilege then v_failed := true; end;
  assert v_failed, 'A: seller refused';
  assert (select count(*) from public.pilot_sellers) = 0, 'A: table hidden';

  -- B. admin adds; validation
  perform set_config('request.jwt.claims', json_build_object('sub', v_adm, 'role', 'authenticated', 'aal', 'aal2')::text, true);
  assert public.add_pilot_seller('not-an-email', 'Shop') = 'email', 'B: email';
  assert public.add_pilot_seller('new@example.test', 'S') = 'business', 'B: business';
  assert public.add_pilot_seller('new@example.test', 'New Shop', '12345') = 'phone', 'B: phone';
  assert public.add_pilot_seller('new@example.test', 'New Shop', '0300-1234567', v_city) = 'ok', 'B: new';
  assert public.add_pilot_seller('PILOT1@example.test', 'Pilot Shop One') = 'ok', 'B: p1';
  assert public.add_pilot_seller('pilot1@example.test', 'Again') = 'exists', 'B: duplicate';
  assert public.add_pilot_seller('pilot2@example.test', 'Pilot Shop Two') = 'ok', 'B: p2';
  assert public.add_pilot_seller('pilot3@example.test', 'Pilot Shop Three') = 'ok', 'B: p3';
  assert (select contact_phone from public.pilot_sellers where email = 'new@example.test') = '03001234567', 'B: phone cleaned';

  -- C. funnel stages
  v_f := public.pilot_funnel();
  assert jsonb_array_length(v_f) = 4, 'C: four';
  assert (select x ->> 'stage' from jsonb_array_elements(v_f) x where x ->> 'email' = 'new@example.test') = 'invited', 'C: invited';
  assert (select x ->> 'stage' from jsonb_array_elements(v_f) x where x ->> 'email' = 'pilot1@example.test') = 'kyc_submitted', 'C: kyc';
  assert (select x ->> 'stage' from jsonb_array_elements(v_f) x where x ->> 'email' = 'pilot2@example.test') = 'live', 'C: live';
  assert (select x ->> 'stage' from jsonb_array_elements(v_f) x where x ->> 'email' = 'pilot3@example.test') = 'signed_up', 'C: signed up';

  -- D. remove, then the email can be added again; audit
  assert public.remove_pilot_seller((select id from public.pilot_sellers where email = 'new@example.test')) = 'ok', 'D: remove';
  assert jsonb_array_length(public.pilot_funnel()) = 3, 'D: three';
  assert public.add_pilot_seller('new@example.test', 'New Shop') = 'ok', 'D: re-add';
  execute 'reset role';
  assert (select count(*) from public.audit_log where action like 'pilot.%' and actor_id = v_adm) = 6, 'D: audit';

  raise exception 'ALL_TESTS_PASSED';
end $$;
