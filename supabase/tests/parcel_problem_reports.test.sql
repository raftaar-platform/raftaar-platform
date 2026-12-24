-- T-548: a buyer reports a problem from /track. Phone must match; nothing personal returned;
-- seller sees own reports only; ops close them; never touches disputes (so no payout hold).
-- Always rolls back; success = ERROR: ALL_TESTS_PASSED.
do $$
declare
  u_s uuid := gen_random_uuid(); u_o uuid := gen_random_uuid(); u_a uuid := gen_random_uuid();
  sid uuid; sid2 uuid; isb uuid; city uuid; p uuid; p2 uuid; p3 uuid;
  a1 text; a2 text; a3 text; j jsonb; ref1 text; rid uuid;
begin
  execute 'set constraints all immediate';
  select id, city_id into isb, city from public.nodes where code = 'ISB-HUB-01';
  insert into auth.users (id, email) values (u_s, 'pp-s@example.test'), (u_o, 'pp-o@example.test'), (u_a, 'pp-a@example.test');
  insert into public.profiles (id, full_name) values (u_s, 'Ahmed'), (u_o, 'Other'), (u_a, 'Admin') on conflict (id) do nothing;
  insert into public.sellers (business_name, status, kyc_status, pickup_city_id, phone, pickup_address)
  values ('Problem Shop', 'active', 'approved', city, '+923004470001', 'Shop 1, Street 2, G-9') returning id into sid;
  insert into public.sellers (business_name, status, kyc_status, pickup_city_id, phone, pickup_address)
  values ('Other Shop', 'active', 'approved', city, '+923004470002', 'Shop 3, Street 4, G-9') returning id into sid2;
  insert into public.role_assignments (profile_id, role, seller_id) values (u_s, 'seller_owner', sid), (u_o, 'seller_owner', sid2);
  insert into public.role_assignments (profile_id, role) values (u_a, 'admin');
  insert into public.parcels (country_code, seller_id, booked_via, service, origin_node_id, destination_node_id,
      receiver_name, receiver_phone, receiver_address, receiver_city_id, weight_grams, cod_amount_minor, delivery_fee_minor)
  values ('PK', sid, 'seller_portal', 'intra_city', isb, isb, 'Ali', '+923001234569', 'House 5, Street 6, G-10', city, 400, 0, 15000)
  returning id, awb into p, a1;
  insert into public.parcels (country_code, seller_id, booked_via, service, origin_node_id, destination_node_id,
      receiver_name, receiver_phone, receiver_address, receiver_city_id, weight_grams, cod_amount_minor, delivery_fee_minor)
  values ('PK', sid, 'seller_portal', 'intra_city', isb, isb, 'Bilal', '+923001234570', 'House 7, Street 6, G-10', city, 400, 0, 15000)
  returning id, awb into p2, a2;
  insert into public.parcels (country_code, seller_id, booked_via, service, origin_node_id, destination_node_id,
      receiver_name, receiver_phone, receiver_address, receiver_city_id, weight_grams, cod_amount_minor, delivery_fee_minor)
  values ('PK', sid, 'seller_portal', 'intra_city', isb, isb, 'Sana', '+923001234571', 'House 9, Street 6, G-10', city, 400, 0, 15000)
  returning id, awb into p3, a3;
  insert into private.problem_report_fails (awb) select a2 from generate_series(1, 10);

  -- A. anonymous buyer
  execute 'set local role anon';
  perform set_config('request.jwt.claims', json_build_object('role', 'anon')::text, true);
  j := public.report_parcel_problem(a1, '03009999999', 'LATE', 'Still waiting');
  assert j ->> 'error' = 'NOT_MATCHED', 'A: wrong phone refused';
  assert j - 'ok' - 'error' = '{}'::jsonb, 'A: nothing else returned';
  j := public.report_parcel_problem(a1, '0300 1234569', 'BAD', null);
  assert j ->> 'error' = 'BAD_REASON', 'A: reason checked';
  j := public.report_parcel_problem(a1, '0300 1234569', 'DAMAGED', 'Box was torn');
  assert (j ->> 'ok')::boolean and j ->> 'ref' like 'RXP-%' and not (j ->> 'already')::boolean, 'A: report opened';
  ref1 := j ->> 'ref';
  j := public.report_parcel_problem(a1, '+92 300 1234569', 'LATE', null);
  assert j ->> 'ref' = ref1 and (j ->> 'already')::boolean, 'A: one open report per parcel';
  j := public.report_parcel_problem(a2, '03001234570', 'LATE', null);
  assert j ->> 'error' = 'RATE_LIMITED', 'A: locked after 10 wrong phones a day';
  begin
    perform 1 from public.parcel_problem_reports;
    raise exception 'A: table readable by anon';
  exception when insufficient_privilege then null;
  end;
  execute 'reset role';
  assert not exists (select 1 from public.disputes where parcel_id = p), 'A: no dispute opened (no payout hold)';
  assert exists (select 1 from public.parcel_events where parcel_id = p and event_type = 'buyer_problem_reported'), 'A: event logged';

  -- B. sellers see only their own
  execute 'set local role authenticated';
  perform set_config('request.jwt.claims', json_build_object('sub', u_s, 'role', 'authenticated', 'aal', 'aal1')::text, true);
  j := public.my_parcel_problems();
  assert jsonb_array_length(j) = 1 and j -> 0 ->> 'awb' = a1 and j -> 0 ->> 'reason' = 'DAMAGED', 'B: seller sees report';
  begin
    perform public.parcel_problem_queue();
    raise exception 'B: seller reached ops queue';
  exception when insufficient_privilege then null;
  end;
  perform set_config('request.jwt.claims', json_build_object('sub', u_o, 'role', 'authenticated', 'aal', 'aal1')::text, true);
  assert jsonb_array_length(public.my_parcel_problems()) = 0, 'B: other seller sees nothing';

  -- C. ops close it; then a new report is possible
  perform set_config('request.jwt.claims', json_build_object('sub', u_a, 'role', 'authenticated', 'aal', 'aal2')::text, true);
  j := public.parcel_problem_queue();
  select (x ->> 'id')::uuid into rid from jsonb_array_elements(j) x where x ->> 'ref' = ref1;
  assert rid is not null, 'C: in ops queue';
  begin
    perform public.close_parcel_problem(rid, 'ok');
    raise exception 'C: short note accepted';
  exception when check_violation then null;
  end;
  perform public.close_parcel_problem(rid, 'Called the buyer; seller resending the item.');
  execute 'reset role';
  assert (select status from public.parcel_problem_reports where id = rid) = 'CLOSED', 'C: closed';
  execute 'set local role anon';
  perform set_config('request.jwt.claims', json_build_object('role', 'anon')::text, true);
  j := public.report_parcel_problem(a1, '03001234569', 'OTHER', null);
  assert (j ->> 'ok')::boolean and j ->> 'ref' <> ref1, 'C: new report after close';

  -- D. a parcel still on its way can be reported (the 14-day limit starts at delivery or return)
  execute 'reset role';
  assert private.parcel_closed_at(p3) is null, 'D: not closed';
  execute 'set local role anon';
  j := public.report_parcel_problem(a3, '923001234571', 'RIDER_BEHAVIOUR', null);
  assert (j ->> 'ok')::boolean, 'D: open parcel reported (92... form)';
  execute 'reset role';

  raise exception 'ALL_TESTS_PASSED';
end $$;
