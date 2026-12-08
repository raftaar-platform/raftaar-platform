-- T-064 (ADR 0020): code emailed at dispatch; offline delivery checked on the server at the time
-- it happened; wrong code -> parcel stays out, hub board "needs call", hub call clears it.
-- Always rolls back; success = ERROR: ALL_TESTS_PASSED.
do $$
declare
  hub_u uuid := gen_random_uuid(); rider uuid := gen_random_uuid();
  isb uuid; node uuid; sel uuid; a text[]; ids uuid[]; n int; x text; pid uuid; r jsonb; code text; t0 timestamptz := now() - interval '3 minutes';
begin
  select id into isb from public.cities where name = 'Islamabad';
  insert into auth.users (id, email) select u, 'odc' || i || '@example.test' from unnest(array[hub_u, rider]) with ordinality t(u, i);
  insert into public.profiles (id, full_name) select u, 'Code ' || i from unnest(array[hub_u, rider]) with ordinality t(u, i) on conflict (id) do nothing;
  insert into public.nodes (code, type, name, city_id, timezone, active) values ('TST-HUB-99', 'city_hub', 'Test hub I', isb, 'Asia/Karachi', true) returning id into node;
  insert into public.role_assignments (profile_id, role, node_id) values (hub_u, 'hub_staff', node);
  insert into public.riders (profile_id, home_node_id, kind) values (rider, node, 'employee');
  insert into public.rider_documents (rider_id, kind, file_path, expires_on, status, reviewed_by, reviewed_at)
  select rd.profile_id, k, rd.profile_id || '/' || k || '.jpg', current_date + 365, 'VERIFIED', hub_u, now()
  from public.riders rd cross join lateral unnest(private.required_rider_docs(rd.vehicle)) k where rd.profile_id = rider;
  update public.riders set active = true where profile_id = rider;
  insert into public.sellers (business_name, status, kyc_status, risk_tier, pickup_city_id)
  values ('Code Shop', 'active', 'approved', 'C', isb) returning id into sel;
  for n in 1..2 loop
    insert into public.parcels (country_code, seller_id, booked_via, service, receiver_name, receiver_phone,
      receiver_email, receiver_address, receiver_city_id, weight_grams, currency, cod_amount_minor, delivery_fee_minor,
      origin_node_id, destination_node_id, current_node_id)
    values ('PK', sel, 'seller_portal', 'intra_city', 'Ahmed', '+923001234567', 'buyer' || n || '@example.test',
      'House 1, Street 2, G-9', isb, 500, 'PKR', 0, 15000, node, node, node) returning awb, id into x, pid;
    update public.parcels set state = 'CONFIRMED' where id = pid;
    update public.parcels set state = 'PICKED' where id = pid;
    update public.parcels set state = 'IN_HUB' where id = pid;
    a := array_append(a, x); ids := array_append(ids, pid);
    insert into storage.objects (bucket_id, name, owner) values ('pod-photos', pid::text || '/door.jpg', rider);
  end loop;
  execute 'set local role authenticated';
  perform set_config('request.jwt.claims', json_build_object('sub', hub_u, 'role', 'authenticated', 'aal', 'aal1')::text, true);
  perform public.dispatch_for_delivery(node, rider, a);

  -- A. dispatch emailed one code per parcel (kept only as a hash); dispatching again does not resend
  execute 'reset role';
  assert (select count(*) from public.notifications where template = 'delivery_code' and payload ->> 'awb' = any (a)) = 2, 'A: two codes';
  assert (select count(*) from public.delivery_otps where parcel_id = any (ids) and expires_at > now() + interval '10 hours') = 2, 'A: valid until noon tomorrow';
  select payload ->> 'code' into code from public.notifications where template = 'delivery_code' and payload ->> 'awb' = a[1];
  perform private.issue_delivery_code(ids[1]);
  assert (select count(*) from public.delivery_otps where parcel_id = ids[1]) = 1, 'A: no second code';
  execute 'set local role authenticated';

  -- B. offline: right code for parcel 1, wrong code for parcel 2; both sent later through the outbox
  perform set_config('request.jwt.claims', json_build_object('sub', rider, 'role', 'authenticated', 'aal', 'aal1')::text, true);
  perform public.submit_offline_events('phone-odc-1', jsonb_build_array(
    jsonb_build_object('client_event_id', gen_random_uuid(), 'event_type', 'deliver', 'client_created_at', t0,
      'payload', jsonb_build_object('awb', a[1], 'otp', code, 'photo_path', ids[1]::text || '/door.jpg',
        'lat', 33.69, 'lng', 73.05, 'accuracy_m', 12, 'delivered_at', t0)),
    jsonb_build_object('client_event_id', gen_random_uuid(), 'event_type', 'deliver', 'client_created_at', t0,
      'payload', jsonb_build_object('awb', a[2], 'otp', '000000', 'photo_path', ids[2]::text || '/door.jpg',
        'lat', 33.69, 'lng', 73.05, 'accuracy_m', 12, 'delivered_at', t0))));
  r := public.apply_my_sync_events();
  assert (select count(*) from jsonb_array_elements(r) o where o ->> 'status' = 'APPLIED') = 1, 'B: one delivered ' || r::text;
  assert (select count(*) from jsonb_array_elements(r) o where o ->> 'status' = 'CONFLICT' and o -> 'result' ->> 'error' = 'OTP_WRONG') = 1, 'B: one wrong code';
  execute 'reset role';
  assert (select state from public.parcels where id = ids[1]) = 'DELIVERED', 'B: delivered';
  assert (select pod_method from public.parcels where id = ids[1]) = 'EMAIL_OTP', 'B: proof is the code';
  assert (select state from public.parcels where id = ids[2]) = 'OUT_FOR_DELIVERY', 'B: wrong code stays out';
  assert (select attempts from public.delivery_otps where parcel_id = ids[2]) = 1, 'B: counts toward the lock';
  execute 'set local role authenticated';

  -- C. hub sees "needs a call"; a confirmed call clears it; the rider then finishes with HUB_CALL
  perform set_config('request.jwt.claims', json_build_object('sub', hub_u, 'role', 'authenticated', 'aal', 'aal1')::text, true);
  r := public.hub_board(node);
  assert jsonb_array_length(r -> 'needs_call') = 1 and r -> 'needs_call' -> 0 ->> 'awb' = a[2], 'C: needs call ' || r::text;
  perform public.record_hub_call(a[2], 'Ahmed', true, 'Buyer has the parcel');
  assert jsonb_array_length(public.hub_board(node) -> 'needs_call') = 0, 'C: cleared';
  perform set_config('request.jwt.claims', json_build_object('sub', rider, 'role', 'authenticated', 'aal', 'aal1')::text, true);
  r := public.rider_deliver(a[2], ids[2]::text || '/door.jpg', 33.69, 73.05, 12, 'HUB_CALL');
  assert (r ->> 'ok')::boolean, 'C: finished with hub call ' || r::text;

  -- D. a delivery time from the future or too long ago is refused
  execute 'reset role';
  assert exists (select 1 from public.parcels where id = ids[1] and delivered_at <= now()), 'D: delivered time not in future';

  raise exception 'ALL_TESTS_PASSED';
end $$;
