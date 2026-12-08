-- T-063 part 2: pickup scans and failed pickups saved offline are applied with the same rules.
-- Always rolls back; success = ERROR: ALL_TESTS_PASSED.
do $$
declare
  hub_u uuid := gen_random_uuid(); rider uuid := gen_random_uuid(); owner uuid := gen_random_uuid();
  isb uuid; node uuid; sel uuid; pk1 uuid; pk2 uuid; a text[]; n int; x text; r jsonb; e1 uuid := gen_random_uuid();
  e2 uuid := gen_random_uuid(); e3 uuid := gen_random_uuid(); e4 uuid := gen_random_uuid();
begin
  select id into isb from public.cities where name = 'Islamabad';
  insert into auth.users (id, email) select u, 'pro' || i || '@example.test' from unnest(array[hub_u, rider, owner]) with ordinality t(u, i);
  insert into public.profiles (id, full_name) select u, 'Off ' || i from unnest(array[hub_u, rider, owner]) with ordinality t(u, i) on conflict (id) do nothing;
  insert into public.nodes (code, type, name, city_id, timezone, active) values ('TST-HUB-97', 'city_hub', 'Test hub G', isb, 'Asia/Karachi', true) returning id into node;
  insert into public.role_assignments (profile_id, role, node_id) values (hub_u, 'hub_staff', node);
  insert into public.riders (profile_id, home_node_id, kind) values (rider, node, 'employee');
  insert into public.rider_documents (rider_id, kind, file_path, expires_on, status, reviewed_by, reviewed_at)
  select rd.profile_id, k, rd.profile_id || '/' || k || '.jpg', current_date + 365, 'VERIFIED', hub_u, now()
  from public.riders rd cross join lateral unnest(private.required_rider_docs(rd.vehicle)) k where rd.profile_id = rider;
  update public.riders set active = true where profile_id = rider;
  insert into public.sellers (business_name, status, kyc_status, risk_tier, pickup_city_id, phone, pickup_address)
  values ('Offline Test Shop', 'active', 'approved', 'C', isb, '+923000000008', 'Shop 8, Sample Market, Blue Area') returning id into sel;
  for n in 1..3 loop
    insert into public.parcels (country_code, seller_id, booked_via, service, receiver_name, receiver_phone,
      receiver_address, receiver_city_id, weight_grams, currency, cod_amount_minor, delivery_fee_minor)
    values ('PK', sel, 'seller_portal', 'intra_city', 'Ahmed', '+923001234567', 'House 1, Street 2, G-9',
      isb, 500, 'PKR', 0, 15000) returning awb into x;
    a := array_append(a, x);
  end loop;
  insert into public.seller_pickups (seller_id, pickup_date, slot, address, parcel_count, created_by, status, assigned_rider_id)
  values (sel, private.pk_now()::date, 'morning', 'Shop 8, Sample Market, Blue Area', 2, owner, 'SCHEDULED', rider) returning id into pk1;
  insert into public.seller_pickup_parcels select pk1, id from public.parcels where awb = any (a[1:2]);
  insert into public.seller_pickups (seller_id, pickup_date, slot, address, parcel_count, created_by, status, assigned_rider_id)
  values (sel, private.pk_now()::date, 'evening', 'Shop 8, Sample Market, Blue Area', 1, owner, 'SCHEDULED', rider) returning id into pk2;
  insert into public.seller_pickup_parcels select pk2, id from public.parcels where awb = a[3];
  execute 'set local role authenticated';
  perform set_config('request.jwt.claims', json_build_object('sub', rider, 'role', 'authenticated', 'aal', 'aal1')::text, true);

  -- Phone was offline: two scans, one of them twice (resent), and a failed pickup.
  perform public.submit_offline_events('phone-test-1', jsonb_build_array(
    jsonb_build_object('client_event_id', e1, 'event_type', 'pickup_scan', 'client_created_at', now() - interval '5 minutes',
      'payload', jsonb_build_object('pickup', pk1, 'awb', a[1], 'lat', 33.69, 'lng', 73.05, 'accuracy_m', 12)),
    jsonb_build_object('client_event_id', e2, 'event_type', 'pickup_scan', 'client_created_at', now() - interval '4 minutes',
      'payload', jsonb_build_object('pickup', pk1, 'awb', a[1])),
    jsonb_build_object('client_event_id', e3, 'event_type', 'pickup_failed', 'client_created_at', now() - interval '3 minutes',
      'payload', jsonb_build_object('pickup', pk2, 'reason', 'seller_closed'))));
  r := public.apply_my_sync_events();
  assert (select count(*) from jsonb_array_elements(r) o where o ->> 'status' = 'APPLIED') = 3, 'A: all applied ' || r::text;
  execute 'reset role';
  assert (select state from public.parcels where awb = a[1]) = 'PICKED', 'A: scanned offline';
  assert (select state from public.parcels where awb = a[3]) = 'PICKUP_FAILED', 'A: failed offline';
  assert (select status from public.seller_pickups where id = pk2) = 'FAILED', 'A: pickup failed';
  execute 'set local role authenticated';

  -- B. a scan for a pickup that closed meanwhile comes back as CONFLICT, not lost silently
  perform public.submit_offline_events('phone-test-1', jsonb_build_array(
    jsonb_build_object('client_event_id', e4, 'event_type', 'pickup_scan', 'client_created_at', now(),
      'payload', jsonb_build_object('pickup', pk2, 'awb', a[3]))));
  r := public.apply_my_sync_events();
  assert r -> 0 ->> 'status' = 'CONFLICT' and r -> 0 -> 'result' ->> 'error' = 'PICKUP_CLOSED', 'B: conflict ' || r::text;

  raise exception 'ALL_TESTS_PASSED';
end $$;
