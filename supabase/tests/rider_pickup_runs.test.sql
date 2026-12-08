-- T-063: rider seller-pickup runs: assign, scan, seller signature, not handed over, failed pickup,
-- request again. Always rolls back; success = ERROR: ALL_TESTS_PASSED.
do $$
declare
  hub_u uuid := gen_random_uuid(); other_hub uuid := gen_random_uuid(); rider uuid := gen_random_uuid();
  rider2 uuid := gen_random_uuid(); owner uuid := gen_random_uuid();
  isb uuid; node uuid; node2 uuid; sel uuid; pk1 uuid; pk2 uuid; a text[]; b text[]; n int; x text; r jsonb; failed boolean;
begin
  select id into isb from public.cities where name = 'Islamabad';
  insert into auth.users (id, email) select u, 'prr' || i || '@example.test' from unnest(array[hub_u, other_hub, rider, rider2, owner]) with ordinality t(u, i);
  insert into public.profiles (id, full_name) select u, 'Run ' || i from unnest(array[hub_u, other_hub, rider, rider2, owner]) with ordinality t(u, i) on conflict (id) do nothing;
  insert into public.nodes (code, type, name, city_id, timezone, active) values ('TST-HUB-95', 'city_hub', 'Test hub E', isb, 'Asia/Karachi', true) returning id into node;
  insert into public.nodes (code, type, name, city_id, timezone, active) values ('TST-HUB-96', 'city_hub', 'Test hub F', isb, 'Asia/Karachi', true) returning id into node2;
  insert into public.role_assignments (profile_id, role, node_id) values (hub_u, 'hub_staff', node), (other_hub, 'hub_staff', node2);
  insert into public.riders (profile_id, home_node_id, kind) values (rider, node, 'employee'), (rider2, node, 'employee');
  insert into public.rider_documents (rider_id, kind, file_path, expires_on, status, reviewed_by, reviewed_at)
  select rd.profile_id, k, rd.profile_id || '/' || k || '.jpg', current_date + 365, 'VERIFIED', hub_u, now()
  from public.riders rd cross join lateral unnest(private.required_rider_docs(rd.vehicle)) k where rd.profile_id in (rider, rider2);
  update public.riders set active = true where profile_id in (rider, rider2);
  insert into public.sellers (business_name, status, kyc_status, risk_tier, pickup_city_id, phone, pickup_address)
  values ('Run Test Shop', 'active', 'approved', 'C', isb, '+923000000009', 'Shop 9, Sample Market, Blue Area') returning id into sel;
  insert into public.role_assignments (profile_id, role, seller_id) values (owner, 'seller_owner', sel);
  for n in 1..5 loop
    insert into public.parcels (country_code, seller_id, booked_via, service, receiver_name, receiver_phone,
      receiver_address, receiver_city_id, weight_grams, currency, cod_amount_minor, delivery_fee_minor)
    values ('PK', sel, 'seller_portal', 'intra_city', 'Ahmed', '+923001234567', 'House 1, Street 2, G-9',
      isb, 500, 'PKR', 0, 15000) returning awb into x;
    if n <= 3 then a := array_append(a, x); else b := array_append(b, x); end if;
  end loop;
  update public.parcels set state = 'CONFIRMED' where awb = a[2];
  insert into public.seller_pickups (seller_id, pickup_date, slot, address, phone, parcel_count, created_by)
  values (sel, private.pk_now()::date, 'morning', 'Shop 9, Sample Market, Blue Area', '+923000000009', 3, owner) returning id into pk1;
  insert into public.seller_pickup_parcels select pk1, id from public.parcels where awb = any (a);
  insert into public.seller_pickups (seller_id, pickup_date, slot, address, phone, parcel_count, created_by)
  values (sel, private.pk_now()::date, 'afternoon', 'Shop 9, Sample Market, Blue Area', '+923000000009', 2, owner) returning id into pk2;
  insert into public.seller_pickup_parcels select pk2, id from public.parcels where awb = any (b);
  execute 'set local role authenticated';

  -- A. only staff at the rider's hub (or admin) assign; repeat safe
  perform set_config('request.jwt.claims', json_build_object('sub', other_hub, 'role', 'authenticated', 'aal', 'aal1')::text, true);
  failed := false;
  begin perform public.assign_pickup_rider(pk1, rider);
  exception when insufficient_privilege then failed := true; end;
  assert failed, 'A: staff of another hub cannot assign';
  perform set_config('request.jwt.claims', json_build_object('sub', hub_u, 'role', 'authenticated', 'aal', 'aal1')::text, true);
  r := public.assign_pickup_rider(pk1, rider);
  assert not (r ->> 'repeat')::boolean and (public.assign_pickup_rider(pk1, rider) ->> 'repeat')::boolean, 'A: assign once';
  perform public.assign_pickup_rider(pk2, rider);

  -- B. the rider sees both pickups with their parcels; another rider cannot touch them
  perform set_config('request.jwt.claims', json_build_object('sub', rider, 'role', 'authenticated', 'aal', 'aal1')::text, true);
  r := public.rider_my_pickups();
  assert jsonb_array_length(r) = 2 and jsonb_array_length(r -> 0 -> 'parcels') = 3, 'B: run ' || r::text;
  perform set_config('request.jwt.claims', json_build_object('sub', rider2, 'role', 'authenticated', 'aal', 'aal1')::text, true);
  failed := false;
  begin perform public.rider_pickup_scan(pk1, a[1]);
  exception when no_data_found then failed := true; end;
  assert failed, 'B: not your pickup';

  -- C. scan 2 of 3 (BOOKED and CONFIRMED both become PICKED); double scan safe; wrong parcel refused
  perform set_config('request.jwt.claims', json_build_object('sub', rider, 'role', 'authenticated', 'aal', 'aal1')::text, true);
  r := public.rider_pickup_scan(pk1, lower(a[1]), 33.69, 73.05, 15);
  assert (r ->> 'left')::int = 2, 'C: 2 left ' || r::text;
  assert (public.rider_pickup_scan(pk1, a[1]) ->> 'repeat')::boolean, 'C: double scan';
  perform public.rider_pickup_scan(pk1, a[2]);
  failed := false;
  begin perform public.rider_pickup_scan(pk1, b[1]);
  exception when check_violation then failed := sqlerrm = 'NOT_IN_THIS_PICKUP'; end;
  assert failed, 'C: parcel of another pickup';

  -- D. cannot call it failed once something was scanned; cannot finish without a signature
  failed := false;
  begin perform public.rider_pickup_failed(pk1, 'seller_closed');
  exception when check_violation then failed := sqlerrm = 'ALREADY_SCANNED_COMPLETE_INSTEAD'; end;
  assert failed, 'D: complete instead';
  failed := false;
  begin perform public.rider_complete_pickup(pk1, 'Ahmed', pk1::text || '/signature.png');
  exception when check_violation then failed := sqlerrm = 'SIGNATURE_REQUIRED'; end;
  assert failed, 'D: signature required';

  -- E. signed: 2 picked, the 3rd not handed over -> PICKUP_FAILED; pickup COLLECTED; repeat safe
  execute 'reset role';
  insert into storage.objects (bucket_id, name, owner) values ('pickup-signatures', pk1::text || '/signature.png', rider);
  execute 'set local role authenticated';
  r := public.rider_complete_pickup(pk1, 'Ahmed', pk1::text || '/signature.png', 33.69, 73.05, 15);
  assert (r ->> 'picked')::int = 2 and (r ->> 'not_handed_over')::int = 1, 'E: ' || r::text;
  assert (public.rider_complete_pickup(pk1, 'Ahmed', pk1::text || '/signature.png') ->> 'repeat')::boolean, 'E: repeat';
  execute 'reset role';
  assert (select state from public.parcels where awb = a[1]) = 'PICKED' and (select state from public.parcels where awb = a[3]) = 'PICKUP_FAILED', 'E: states';
  assert (select status from public.seller_pickups where id = pk1) = 'COLLECTED', 'E: collected';
  execute 'set local role authenticated';

  -- F. second pickup: seller closed -> every parcel PICKUP_FAILED, pickup FAILED; reason needed
  failed := false;
  begin perform public.rider_pickup_failed(pk2, 'because');
  exception when check_violation then failed := sqlerrm = 'REASON_REQUIRED'; end;
  assert failed, 'F: reason from the list';
  perform public.rider_pickup_failed(pk2, 'seller_closed', 33.69, 73.05, 15);
  assert (public.rider_pickup_failed(pk2, 'seller_closed') ->> 'repeat')::boolean, 'F: repeat';
  assert jsonb_array_length(public.rider_my_pickups()) = 0, 'F: nothing left on the run';

  -- G. the seller asks again for the failed parcels (tomorrow), and it can be scanned to PICKED
  perform set_config('request.jwt.claims', json_build_object('sub', owner, 'role', 'authenticated', 'aal', 'aal1')::text, true);
  r := public.request_pickup(b || a[3], private.pk_now()::date + 1, 'morning');
  assert (r ->> 'parcels')::int = 3, 'G: request again ' || r::text;
  perform set_config('request.jwt.claims', json_build_object('sub', hub_u, 'role', 'authenticated', 'aal', 'aal1')::text, true);
  perform public.assign_pickup_rider((r ->> 'id')::uuid, rider);
  perform set_config('request.jwt.claims', json_build_object('sub', rider, 'role', 'authenticated', 'aal', 'aal1')::text, true);
  perform public.rider_pickup_scan((r ->> 'id')::uuid, a[3]);
  execute 'reset role';
  assert (select state from public.parcels where awb = a[3]) = 'PICKED', 'G: failed parcel picked on the second try';

  raise exception 'ALL_TESTS_PASSED';
end $$;
