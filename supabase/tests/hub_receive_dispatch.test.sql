-- T-111 hub receive and dispatch tests. Always rolls back; success = ERROR: ALL_TESTS_PASSED.

do $$
declare
  a1 uuid := gen_random_uuid(); a2 uuid := gen_random_uuid();
  ok_u uuid := gen_random_uuid(); other_u uuid := gen_random_uuid();
  hub_u uuid := gen_random_uuid(); rwp_u uuid := gen_random_uuid(); rider_u uuid := gen_random_uuid();
  isb uuid; rwp uuid; rs uuid; s_ok uuid; s_other uuid;
  r jsonb; awb1 text; awb2 text; awb3 text; n int; failed boolean; msg text; isb_node uuid; rwp_node uuid; j jsonb;
begin
  select id into isb from public.cities where name = 'Islamabad';
  select id into rwp from public.cities where name = 'Rawalpindi';
  insert into auth.users (id, email)
  select u, 'hub' || i || '@example.test' from unnest(array[a1, a2, ok_u, other_u, hub_u, rwp_u, rider_u]) with ordinality t(u, i);
  insert into public.profiles (id, full_name)
  select u, 'Hub Person ' || i from unnest(array[a1, a2, ok_u, other_u, hub_u, rwp_u, rider_u]) with ordinality t(u, i)
  on conflict (id) do nothing;
  insert into public.role_assignments (profile_id, role) values (a1, 'admin'), (a2, 'admin');
  select id into isb_node from public.nodes where code = 'ISB-HUB-01';
  select id into rwp_node from public.nodes where code = 'RWP-HUB-01';
  insert into public.role_assignments (profile_id, role, node_id) values (hub_u, 'hub_staff', isb_node), (rwp_u, 'hub_staff', rwp_node);
  insert into public.riders (profile_id, home_node_id, kind) values (rider_u, isb_node, 'employee');
  insert into public.rider_documents (rider_id, kind, file_path, expires_on, status, reviewed_by, reviewed_at)
  select rd.profile_id, k, rd.profile_id || '/' || k || '.jpg', current_date + 365, 'VERIFIED', hub_u, now()
  from public.riders rd cross join lateral unnest(private.required_rider_docs(rd.vehicle)) k
  where rd.profile_id = rider_u;
  update public.riders set active = true where profile_id = rider_u;
  insert into public.sellers (business_name, status, kyc_status, risk_tier, pickup_city_id, phone)
  values ('Hub Shop', 'active', 'approved', 'C', isb, '+923000000001') returning id into s_ok;
  insert into public.sellers (business_name, status, kyc_status, risk_tier, pickup_city_id)
  values ('Other Shop', 'active', 'approved', 'C', isb) returning id into s_other;
  insert into public.role_assignments (profile_id, role, seller_id)
  values (ok_u, 'seller_owner', s_ok), (other_u, 'seller_owner', s_other);

  execute 'reset role';
  update public.pricing_rule_sets set status = 'RETIRED', retired_at = now() where country_code = 'PK' and status = 'ACTIVE';
  execute 'set local role authenticated';
  perform set_config('request.jwt.claims', json_build_object('sub', a1, 'role', 'authenticated', 'aal', 'aal2')::text, true);
  insert into public.pricing_rule_sets (country_code, version, name, created_by)
  values ('PK', 906, 'Hub test rates', a1) returning id into rs;
  insert into public.pricing_rates (rule_set_id, service, weight_from_g, weight_to_g, base_minor,
      per_extra_kg_minor, cod_fee_bps, cod_fee_min_minor, tier)
  values (rs, 'intra_city', 0, 1000, 15000, 3000, 100, 3000, 'account'),
         (rs, 'inter_city', 0, 1000, 22000, 5000, 100, 3000, 'account'),
         (rs, 'intra_city', 0, 1000, 25000, 4000, 150, 4000, 'walk_in'),
         (rs, 'inter_city', 0, 1000, 35000, 6000, 150, 4000, 'walk_in');
  perform set_config('request.jwt.claims', json_build_object('sub', a2, 'role', 'authenticated', 'aal', 'aal2')::text, true);
  perform public.activate_rule_set(rs);

  perform set_config('request.jwt.claims', json_build_object('sub', ok_u, 'role', 'authenticated', 'aal', 'aal1')::text, true);
  r := public.book_parcels_bulk('hub-test-batch', jsonb_build_array(
    jsonb_build_object('name', 'Ahmed', 'phone', '+923001234567', 'address', 'House 1, Street 2, Saddar', 'city', rwp, 'weight_g', 800, 'cod_minor', 300000),
    jsonb_build_object('name', 'Sana', 'phone', '+923111234567', 'address', 'Flat 3, Blue Area', 'city', isb, 'weight_g', 400),
    jsonb_build_object('name', 'Bilal', 'phone', '+923221234567', 'address', 'Shop 5, Jinnah Super', 'city', isb, 'weight_g', 300)));
  awb1 := r -> 'rows' -> 0 ->> 'awb';
  awb2 := r -> 'rows' -> 1 ->> 'awb';
  awb3 := r -> 'rows' -> 2 ->> 'awb';

  -- 1. hub staff receive all three at Islamabad: every hop is an allowed edge and logged
  perform set_config('request.jwt.claims', json_build_object('sub', hub_u, 'role', 'authenticated', 'aal', 'aal1')::text, true);
  j := public.hub_receive(isb_node, array[awb1, lower(awb2), awb3, 'REPK0000000000']);
  assert (select count(*) from jsonb_array_elements(j) e where (e ->> 'ok')::boolean) = 3, 'three received: ' || j::text;
  assert (select e ->> 'error' from jsonb_array_elements(j) e where e ->> 'awb' = 'REPK0000000000') = 'NOT_FOUND', 'unknown AWB reported';
  assert (select (e ->> 'local')::boolean from jsonb_array_elements(j) e where e ->> 'awb' = awb1) = false, 'Rawalpindi parcel is outbound';
  execute 'reset role';
  assert (select state from public.parcels where awb = awb2) = 'IN_HUB', 'in hub';
  assert (select count(*) from public.parcel_events e join public.parcels p on p.id = e.parcel_id
          where p.awb = awb2 and e.event_type = 'state_changed') = 3, 'BOOKED->CONFIRMED->PICKED->IN_HUB logged';
  assert (select destination_node_id from public.parcels where awb = awb1) = rwp_node, 'destination set from buyer city';
  execute 'set local role authenticated';

  -- 2. scanning again is reported, not applied twice
  j := public.hub_receive(isb_node, array[awb2]);
  assert j -> 0 ->> 'error' = 'NOT_RECEIVABLE', 'second scan refused';

  -- 3. staff of another hub and sellers cannot work this hub
  perform set_config('request.jwt.claims', json_build_object('sub', rwp_u, 'role', 'authenticated', 'aal', 'aal1')::text, true);
  failed := false;
  begin perform public.hub_board(isb_node);
  exception when insufficient_privilege then failed := true; end;
  assert failed, 'other hub refused';
  perform set_config('request.jwt.claims', json_build_object('sub', ok_u, 'role', 'authenticated', 'aal', 'aal1')::text, true);
  failed := false;
  begin perform public.hub_receive(isb_node, array[awb2]);
  exception when insufficient_privilege then failed := true; end;
  assert failed, 'seller refused';

  -- 4. the board shows two ready for local delivery, one outbound, and the rider
  perform set_config('request.jwt.claims', json_build_object('sub', hub_u, 'role', 'authenticated', 'aal', 'aal1')::text, true);
  j := public.hub_board(isb_node);
  assert jsonb_array_length(j -> 'ready') = 2 and (j ->> 'outbound')::int = 1, 'board: ' || j::text;
  assert j -> 'riders' -> 0 ->> 'id' = rider_u::text, 'rider listed';

  -- 5. dispatch local parcels to the rider; the outbound one is refused
  j := public.dispatch_for_delivery(isb_node, rider_u, array[awb2, awb3, awb1]);
  assert (select count(*) from jsonb_array_elements(j) e where (e ->> 'ok')::boolean) = 2, 'two dispatched: ' || j::text;
  assert (select e ->> 'error' from jsonb_array_elements(j) e where e ->> 'awb' = awb1) = 'NOT_AT_THIS_HUB', 'outbound not dispatched';
  execute 'reset role';
  assert (select state || '|' || attempts || '|' || assigned_rider_id from public.parcels where awb = awb2)
    = 'OUT_FOR_DELIVERY|1|' || rider_u, 'out for delivery, attempt 1, rider set';
  update public.riders set active = false where profile_id = rider_u;
  execute 'set local role authenticated';

  -- 6. an inactive rider cannot take parcels
  failed := false;
  begin perform public.dispatch_for_delivery(isb_node, rider_u, array[awb3]);
  exception when check_violation then failed := true; msg := sqlerrm; end;
  assert failed and msg = 'RIDER_NOT_ACTIVE_HERE', 'inactive rider refused';

  raise exception 'ALL_TESTS_PASSED';
end $$;
