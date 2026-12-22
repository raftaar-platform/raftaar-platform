-- T-119 "How would a real user break this?" Double clicks, retries after a lost answer, two
-- staff at once. Money and stock must never move twice; a repeat press must not show an error.
-- Always rolls back; success = ERROR: ALL_TESTS_PASSED.
do $$
declare
  a1 uuid := gen_random_uuid(); a2 uuid := gen_random_uuid(); ok_u uuid := gen_random_uuid();
  hub_u uuid := gen_random_uuid(); rider_u uuid := gen_random_uuid(); rider2 uuid := gen_random_uuid(); agent uuid := gen_random_uuid();
  isb uuid; rs uuid; s_ok uuid; isb_node uuid; r jsonb; j jsonb; awb1 text; awb2 text; awb3 text; pid uuid; x jsonb; failed boolean;
begin
  -- COD income tax withholding (T-175) is tested in cod_withholding.test.sql; this test checks the amounts without it (rolled back).
  update public.withholding_rules set effective_from = date '2000-01-01', effective_to = date '2000-01-02';
  select id into isb from public.cities where name = 'Islamabad';
  select id into isb_node from public.nodes where code = 'ISB-HUB-01';
  insert into auth.users (id, email) select u, 'rq' || i || '@example.test' from unnest(array[a1, a2, ok_u, hub_u, rider_u, rider2, agent]) with ordinality t(u, i);
  insert into public.profiles (id, full_name) select u, 'Real ' || i from unnest(array[a1, a2, ok_u, hub_u, rider_u, rider2, agent]) with ordinality t(u, i) on conflict (id) do nothing;
  insert into public.role_assignments (profile_id, role) values (a1, 'admin'), (a2, 'admin');
  insert into public.role_assignments (profile_id, role, node_id) values (hub_u, 'hub_staff', isb_node), (agent, 'counter_agent', isb_node);
  insert into public.riders (profile_id, home_node_id, kind) values (rider_u, isb_node, 'employee'), (rider2, isb_node, 'employee');
  insert into public.rider_documents (rider_id, kind, file_path, expires_on, status, reviewed_by, reviewed_at)
  select rd.profile_id, k, rd.profile_id || '/' || k || '.jpg', current_date + 365, 'VERIFIED', hub_u, now()
  from public.riders rd cross join lateral unnest(private.required_rider_docs(rd.vehicle)) k where rd.profile_id in (rider_u, rider2);
  update public.riders set active = true where profile_id in (rider_u, rider2);
  insert into public.sellers (business_name, status, kyc_status, risk_tier, pickup_city_id, phone, pickup_address)
  values ('Real Shop', 'active', 'approved', 'C', isb, '+923000000001', 'Shop 12, Blue Area, Islamabad') returning id into s_ok;
  insert into public.role_assignments (profile_id, role, seller_id) values (ok_u, 'seller_owner', s_ok);
  update public.pricing_rule_sets set status = 'RETIRED', retired_at = now() where country_code = 'PK' and status = 'ACTIVE';
  execute 'set local role authenticated';
  perform set_config('request.jwt.claims', json_build_object('sub', a1, 'role', 'authenticated', 'aal', 'aal2')::text, true);
  insert into public.pricing_rule_sets (country_code, version, name, created_by) values ('PK', 914, 'Real user test', a1) returning id into rs;
  insert into public.pricing_rates (rule_set_id, service, weight_from_g, weight_to_g, base_minor, per_extra_kg_minor, cod_fee_bps, cod_fee_min_minor, tier)
  values (rs, 'intra_city', 0, 1000, 15000, 3000, 100, 3000, 'account'), (rs, 'inter_city', 0, 1000, 22000, 5000, 100, 3000, 'account'),
         (rs, 'intra_city', 0, 1000, 25000, 4000, 150, 4000, 'walk_in'), (rs, 'inter_city', 0, 1000, 35000, 6000, 150, 4000, 'walk_in');
  perform set_config('request.jwt.claims', json_build_object('sub', a2, 'role', 'authenticated', 'aal', 'aal2')::text, true);
  perform public.activate_rule_set(rs);

  -- A. seller double-clicks "Book now": one parcel
  perform set_config('request.jwt.claims', json_build_object('sub', ok_u, 'role', 'authenticated', 'aal', 'aal1')::text, true);
  r := public.book_parcel('Ahmed', '+923001234567', 'House 1, Street 7, F-7', isb, 800, 300000, 0, 'real-key-0001');
  x := public.book_parcel('Ahmed', '+923001234567', 'House 1, Street 7, F-7', isb, 800, 300000, 0, 'real-key-0001');
  assert r ->> 'awb' = x ->> 'awb', 'A: same parcel';
  awb1 := r ->> 'awb';
  awb2 := public.book_parcel('Sana', '+923111234567', 'Flat 3, Blue Area', isb, 400, 0, 0, 'real-key-0002') ->> 'awb';
  awb3 := public.book_parcel('Bilal', '+923221234567', 'Shop 5, Jinnah Super', isb, 300, 0, 0, 'real-key-0003') ->> 'awb';

  -- B. pickup request clicked twice: same request, no error
  j := public.request_pickup(array[awb3], current_date + 1, 'morning');
  x := public.request_pickup(array[awb3], current_date + 1, 'morning');
  assert x ->> 'id' = j ->> 'id' and (x ->> 'repeat')::boolean, 'B: same pickup request';
  execute 'reset role';
  assert (select count(*) from public.seller_pickups where seller_id = s_ok) = 1, 'B: one request';
  execute 'set local role authenticated';
  perform set_config('request.jwt.claims', json_build_object('sub', ok_u, 'role', 'authenticated', 'aal', 'aal1')::text, true);
  -- a different slot for the same parcel is still refused
  failed := false;
  begin perform public.request_pickup(array[awb3], current_date + 1, 'evening'); exception when unique_violation then failed := true; end;
  assert failed, 'B: different request still refused';

  -- C. cancel clicked twice: no error, one event
  perform public.seller_cancel_parcel(awb3, 'buyer changed mind');
  x := public.seller_cancel_parcel(awb3, 'buyer changed mind');
  assert (x ->> 'repeat')::boolean, 'C: repeat';
  execute 'reset role';
  assert (select count(*) from public.parcel_events e join public.parcels p on p.id = e.parcel_id
          where p.awb = awb3 and e.event_type = 'seller_cancelled') = 1, 'C: one cancel event';
  execute 'set local role authenticated';

  -- D. two hub staff send the same parcel to two riders: second refused
  perform set_config('request.jwt.claims', json_build_object('sub', hub_u, 'role', 'authenticated', 'aal', 'aal1')::text, true);
  perform public.hub_receive(isb_node, array[awb1, awb2]);
  perform public.dispatch_for_delivery(isb_node, rider_u, array[awb1, awb2]);
  x := public.dispatch_for_delivery(isb_node, rider2, array[awb1]);
  assert x -> 0 ->> 'ok' = 'false', 'D: second rider refused';
  perform public.record_hub_call(awb1, 'Ahmed', true, null);

  -- E. rider taps Delivered twice: success both times, COD and money once
  execute 'reset role';
  select id into pid from public.parcels where awb = awb1;
  insert into storage.objects (bucket_id, name) values ('pod-photos', pid || '/p1.jpg');
  execute 'set local role authenticated';
  perform set_config('request.jwt.claims', json_build_object('sub', rider_u, 'role', 'authenticated', 'aal', 'aal1')::text, true);
  x := public.rider_deliver(awb1, pid || '/p1.jpg', 33.7, 73.05, 10, 'HUB_CALL');
  assert (x ->> 'ok')::boolean, 'E: delivered';
  x := public.rider_deliver(awb1, pid || '/p1.jpg', 33.7, 73.05, 10, 'HUB_CALL');
  assert (x ->> 'ok')::boolean and (x ->> 'repeat')::boolean and (x ->> 'cod_minor')::bigint = 300000, 'E: repeat ok';
  -- another rider replaying it gets no success
  perform set_config('request.jwt.claims', json_build_object('sub', rider2, 'role', 'authenticated', 'aal', 'aal1')::text, true);
  failed := false;
  begin perform public.rider_deliver(awb1, pid || '/p1.jpg', 33.7, 73.05, 10, 'HUB_CALL'); exception when insufficient_privilege then failed := true; end;
  assert failed, 'E: other rider refused';
  execute 'reset role';
  assert (select count(*) from public.journals where parcel_id = pid) = 1, 'E: money posted once';
  assert (select count(*) from public.parcel_events where parcel_id = pid and event_type = 'delivered') = 1, 'E: one delivered event';
  execute 'set local role authenticated';

  -- F. rider taps Failed attempt twice: no error, one event; a different reason is not a replay
  perform set_config('request.jwt.claims', json_build_object('sub', rider_u, 'role', 'authenticated', 'aal', 'aal1')::text, true);
  perform public.rider_attempt_failed(awb2, 'buyer_unreachable');
  perform public.rider_attempt_failed(awb2, 'buyer_unreachable');
  failed := false;
  begin perform public.rider_attempt_failed(awb2, 'buyer_refused'); exception when check_violation then failed := true; end;
  assert failed, 'F: different reason not a replay';
  execute 'reset role';
  assert (select count(*) from public.parcel_events e join public.parcels p on p.id = e.parcel_id
          where p.awb = awb2 and e.event_type = 'attempt_failed') = 1, 'F: one failed event';
  execute 'set local role authenticated';

  -- G. counter double-clicks "Book and take payment": one parcel, one cash row
  perform set_config('request.jwt.claims', json_build_object('sub', agent, 'role', 'authenticated', 'aal', 'aal1')::text, true);
  r := public.counter_book(isb_node, 'Walk In', '+923221234567', 'Sana', '+923111234567', 'Flat 3, Blue Area', isb, 400, 0, 'cash', 'real-counter-01');
  x := public.counter_book(isb_node, 'Walk In', '+923221234567', 'Sana', '+923111234567', 'Flat 3, Blue Area', isb, 400, 0, 'cash', 'real-counter-01');
  assert r ->> 'awb' = x ->> 'awb', 'G: same parcel';
  execute 'reset role';
  assert (select count(*) from public.counter_transactions ct join public.parcels p on p.id = ct.parcel_id where p.awb = r ->> 'awb') = 1, 'G: cash once';

  raise exception 'ALL_TESTS_PASSED';
end $$;
