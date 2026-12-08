-- T-065: buyer asks for another day: date required (tomorrow..+7), hub cannot send before it,
-- board shows it, offline event carries it, cleared when the parcel goes out again.
-- Always rolls back; success = ERROR: ALL_TESTS_PASSED.
do $$
declare
  hub_u uuid := gen_random_uuid(); rider uuid := gen_random_uuid();
  isb uuid; node uuid; sel uuid; a text[]; n int; x text; r jsonb; failed boolean; today date := private.pk_now()::date;
begin
  select id into isb from public.cities where name = 'Islamabad';
  insert into auth.users (id, email) select u, 'rs' || i || '@example.test' from unnest(array[hub_u, rider]) with ordinality t(u, i);
  insert into public.profiles (id, full_name) select u, 'Re ' || i from unnest(array[hub_u, rider]) with ordinality t(u, i) on conflict (id) do nothing;
  insert into public.nodes (code, type, name, city_id, timezone, active) values ('TST-HUB-98', 'city_hub', 'Test hub H', isb, 'Asia/Karachi', true) returning id into node;
  insert into public.role_assignments (profile_id, role, node_id) values (hub_u, 'hub_staff', node);
  insert into public.riders (profile_id, home_node_id, kind) values (rider, node, 'employee');
  insert into public.rider_documents (rider_id, kind, file_path, expires_on, status, reviewed_by, reviewed_at)
  select rd.profile_id, k, rd.profile_id || '/' || k || '.jpg', current_date + 365, 'VERIFIED', hub_u, now()
  from public.riders rd cross join lateral unnest(private.required_rider_docs(rd.vehicle)) k where rd.profile_id = rider;
  update public.riders set active = true where profile_id = rider;
  insert into public.sellers (business_name, status, kyc_status, risk_tier, pickup_city_id)
  values ('Reschedule Shop', 'active', 'approved', 'C', isb) returning id into sel;
  for n in 1..2 loop
    insert into public.parcels (country_code, seller_id, booked_via, service, receiver_name, receiver_phone,
      receiver_address, receiver_city_id, weight_grams, currency, cod_amount_minor, delivery_fee_minor,
      origin_node_id, destination_node_id, current_node_id)
    values ('PK', sel, 'seller_portal', 'intra_city', 'Ahmed', '+923001234567', 'House 1, Street 2, G-9',
      isb, 500, 'PKR', 0, 15000, node, node, node) returning awb into x;
    update public.parcels set state = 'CONFIRMED' where awb = x;
    update public.parcels set state = 'PICKED' where awb = x;
    update public.parcels set state = 'IN_HUB' where awb = x;
    a := array_append(a, x);
  end loop;
  execute 'set local role authenticated';
  perform set_config('request.jwt.claims', json_build_object('sub', hub_u, 'role', 'authenticated', 'aal', 'aal1')::text, true);
  perform public.dispatch_for_delivery(node, rider, a);
  perform set_config('request.jwt.claims', json_build_object('sub', rider, 'role', 'authenticated', 'aal', 'aal1')::text, true);

  -- A. the date is required and must be tomorrow to 7 days ahead
  failed := false;
  begin perform public.rider_attempt_failed(a[1], 'buyer_rescheduled');
  exception when check_violation then failed := sqlerrm = 'RETRY_DATE_REQUIRED'; end;
  assert failed, 'A: date needed';
  failed := false;
  begin perform public.rider_attempt_failed(a[1], 'buyer_rescheduled', null, null, null, today);
  exception when check_violation then failed := sqlerrm = 'RETRY_DATE_REQUIRED'; end;
  assert failed, 'A: not today';
  failed := false;
  begin perform public.rider_attempt_failed(a[1], 'buyer_rescheduled', null, null, null, today + 8);
  exception when check_violation then failed := sqlerrm = 'RETRY_DATE_REQUIRED'; end;
  assert failed, 'A: not more than 7 days';
  perform public.rider_attempt_failed(a[1], 'buyer_rescheduled', 33.69, 73.05, 15, today + 2);

  -- B. offline: the second parcel's rescheduled attempt arrives through the outbox with its date
  perform public.submit_offline_events('phone-rs-1', jsonb_build_array(jsonb_build_object(
    'client_event_id', gen_random_uuid(), 'event_type', 'attempt_failed', 'client_created_at', now(),
    'payload', jsonb_build_object('awb', a[2], 'reason', 'buyer_rescheduled', 'retry_on', (today + 1)::text))));
  r := public.apply_my_sync_events();
  assert r -> 0 ->> 'status' = 'APPLIED', 'B: offline applied ' || r::text;

  -- C. the hub cannot send them before their dates; the board shows the dates
  perform set_config('request.jwt.claims', json_build_object('sub', hub_u, 'role', 'authenticated', 'aal', 'aal1')::text, true);
  r := public.dispatch_for_delivery(node, rider, a);
  assert (select count(*) from jsonb_array_elements(r) e where e ->> 'error' = 'NOT_BEFORE') = 2, 'C: not before ' || r::text;
  r := public.hub_board(node);
  assert (select count(*) from jsonb_array_elements(r -> 'ready') e where e ->> 'retry_on' is not null) = 2, 'C: board dates';

  -- D. on the day (simulated), it goes out and the date is cleared; other reasons never set a date
  execute 'reset role';
  update public.parcels set retry_on = today where awb = a[1];
  execute 'set local role authenticated';
  r := public.dispatch_for_delivery(node, rider, array[a[1]]);
  assert (r -> 0 ->> 'ok')::boolean, 'D: goes out on the day ' || r::text;
  perform set_config('request.jwt.claims', json_build_object('sub', rider, 'role', 'authenticated', 'aal', 'aal1')::text, true);
  perform public.rider_attempt_failed(a[1], 'buyer_unreachable', null, null, null, today + 3);
  execute 'reset role';
  assert (select retry_on from public.parcels where awb = a[1]) is null, 'D: no date for other reasons';

  raise exception 'ALL_TESTS_PASSED';
end $$;
