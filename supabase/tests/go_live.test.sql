-- T-202: go-live readiness and pilot daily updates. Always rolls back; success = ERROR: ALL_TESTS_PASSED.
do $$
declare
  v_adm uuid := gen_random_uuid(); v_u uuid := gen_random_uuid(); v_isb uuid; v_rwp uuid; v_city uuid; v_s uuid;
  v_r jsonb; v_c jsonb; v_before bigint; v_failed boolean;
begin
  select id into v_isb from public.nodes where code = 'ISB-HUB-01';
  select id into v_rwp from public.nodes where code = 'RWP-HUB-01';
  select id into v_city from public.cities where name = 'Islamabad' and country_code = 'PK';
  insert into auth.users (id, email) values (v_adm, 'gl1@example.test'), (v_u, 'glseller@example.test');
  insert into public.profiles (id, full_name) values (v_adm, 'Admin'), (v_u, 'Ahmed') on conflict (id) do nothing;
  update public.profiles set email = 'glseller@example.test' where id = v_u;
  insert into public.role_assignments (profile_id, role) values (v_adm, 'admin');
  insert into public.sellers (business_name, status, kyc_status, risk_tier, pickup_city_id)
  values ('Go Live Shop', 'active', 'approved', 'C', v_city) returning id into v_s;
  insert into public.role_assignments (profile_id, role, seller_id) values (v_u, 'seller_owner', v_s);
  insert into public.pilot_sellers (email, business_name, contact_phone, invited_by)
  values ('glseller@example.test', 'Go Live Shop', '03001234567', v_adm);

  execute 'set local role authenticated';
  -- A. sellers cannot read either view
  perform set_config('request.jwt.claims', json_build_object('sub', v_u, 'role', 'authenticated', 'aal', 'aal2')::text, true);
  v_failed := false;
  begin perform public.go_live_readiness(); exception when insufficient_privilege then v_failed := true; end;
  assert v_failed, 'A: readiness admin only';
  v_failed := false;
  begin perform public.pilot_daily_updates(); exception when insufficient_privilege then v_failed := true; end;
  assert v_failed, 'A: updates admin only';

  -- B. readiness lists the seeded ISB->RWP corridor and counts parcels in flight on it
  perform set_config('request.jwt.claims', json_build_object('sub', v_adm, 'role', 'authenticated', 'aal', 'aal2')::text, true);
  v_r := public.go_live_readiness();
  select x into v_c from jsonb_array_elements(v_r -> 'corridors') x where x ->> 'origin' = 'ISB-HUB-01' and x ->> 'destination' = 'RWP-HUB-01';
  assert v_c is not null, 'B: corridor listed';
  v_before := (v_c ->> 'in_flight')::bigint;
  assert v_r ? 'finance_users' and v_r ? 'riders_active' and v_r ? 'active_rate_card' and v_r ? 'open_alerts', 'B: keys';
  execute 'reset role';
  insert into public.parcels (country_code, seller_id, booked_via, service, receiver_name, receiver_phone,
    receiver_address, receiver_city_id, weight_grams, currency, cod_amount_minor, delivery_fee_minor,
    origin_node_id, destination_node_id, current_node_id)
  values ('PK', v_s, 'seller_portal', 'inter_city', 'Ahmed', '+923001234567', 'House 1, Street 2, Saddar',
    v_city, 500, 'PKR', 350000, 25000, v_isb, v_rwp, v_isb);
  execute 'set local role authenticated';
  perform set_config('request.jwt.claims', json_build_object('sub', v_adm, 'role', 'authenticated', 'aal', 'aal2')::text, true);
  select x into v_c from jsonb_array_elements(public.go_live_readiness() -> 'corridors') x
  where x ->> 'origin' = 'ISB-HUB-01' and x ->> 'destination' = 'RWP-HUB-01';
  assert (v_c ->> 'in_flight')::bigint = v_before + 1, 'B: in flight counted';

  -- C. daily update for the pilot seller
  select x into v_c from jsonb_array_elements(public.pilot_daily_updates()) x where x ->> 'business_name' = 'Go Live Shop';
  assert v_c is not null, 'C: listed';
  assert (v_c ->> 'booked')::int = 1 and (v_c ->> 'open')::int = 1 and (v_c ->> 'delivered')::int = 0, 'C: counts';
  select x into v_c from jsonb_array_elements(public.pilot_daily_updates(current_date - 30)) x where x ->> 'business_name' = 'Go Live Shop';
  assert (v_c ->> 'booked')::int = 0, 'C: other day';

  raise exception 'ALL_TESTS_PASSED';
end $$;
