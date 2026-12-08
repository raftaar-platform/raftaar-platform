-- T-112 rider delivery and proof tests. Always rolls back; success = ERROR: ALL_TESTS_PASSED.

do $$
declare
  a1 uuid := gen_random_uuid(); a2 uuid := gen_random_uuid();
  ok_u uuid := gen_random_uuid(); other_u uuid := gen_random_uuid();
  hub_u uuid := gen_random_uuid(); rwp_u uuid := gen_random_uuid(); rider_u uuid := gen_random_uuid();
  isb uuid; rwp uuid; rs uuid; s_ok uuid; s_other uuid;
  r jsonb; awb1 text; awb2 text; awb3 text; n int; failed boolean; msg text; isb_node uuid; rwp_node uuid; j jsonb;
  rider2 uuid := gen_random_uuid(); otp_code text; pid uuid; bad text;
begin
  select id into isb from public.cities where name = 'Islamabad';
  select id into rwp from public.cities where name = 'Rawalpindi';
  insert into auth.users (id, email)
  select u, 'rd' || i || '@example.test' from unnest(array[a1, a2, ok_u, other_u, hub_u, rwp_u, rider_u]) with ordinality t(u, i);
  insert into public.profiles (id, full_name)
  select u, 'Rider Test ' || i from unnest(array[a1, a2, ok_u, other_u, hub_u, rwp_u, rider_u]) with ordinality t(u, i)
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
  values ('Rider Shop', 'active', 'approved', 'C', isb, '+923000000001') returning id into s_ok;
  insert into public.sellers (business_name, status, kyc_status, risk_tier, pickup_city_id)
  values ('Other Shop', 'active', 'approved', 'C', isb) returning id into s_other;
  insert into public.role_assignments (profile_id, role, seller_id)
  values (ok_u, 'seller_owner', s_ok), (other_u, 'seller_owner', s_other);

  execute 'reset role';
  update public.pricing_rule_sets set status = 'RETIRED', retired_at = now() where country_code = 'PK' and status = 'ACTIVE';
  execute 'set local role authenticated';
  perform set_config('request.jwt.claims', json_build_object('sub', a1, 'role', 'authenticated', 'aal', 'aal2')::text, true);
  insert into public.pricing_rule_sets (country_code, version, name, created_by)
  values ('PK', 907, 'Rider test rates', a1) returning id into rs;
  insert into public.pricing_rates (rule_set_id, service, weight_from_g, weight_to_g, base_minor,
      per_extra_kg_minor, cod_fee_bps, cod_fee_min_minor, tier)
  values (rs, 'intra_city', 0, 1000, 15000, 3000, 100, 3000, 'account'),
         (rs, 'inter_city', 0, 1000, 22000, 5000, 100, 3000, 'account'),
         (rs, 'intra_city', 0, 1000, 25000, 4000, 150, 4000, 'walk_in'),
         (rs, 'inter_city', 0, 1000, 35000, 6000, 150, 4000, 'walk_in');
  perform set_config('request.jwt.claims', json_build_object('sub', a2, 'role', 'authenticated', 'aal', 'aal2')::text, true);
  perform public.activate_rule_set(rs);

  perform set_config('request.jwt.claims', json_build_object('sub', ok_u, 'role', 'authenticated', 'aal', 'aal1')::text, true);
  r := public.book_parcels_bulk('rider-test-batch', jsonb_build_array(
    jsonb_build_object('name', 'Ahmed', 'phone', '+923001234567', 'address', 'House 1, Street 7, F-7', 'city', isb, 'weight_g', 800, 'cod_minor', 300000, 'email', 'buyer1@example.test'),
    jsonb_build_object('name', 'Sana', 'phone', '+923111234567', 'address', 'Flat 3, Blue Area', 'city', isb, 'weight_g', 400),
    jsonb_build_object('name', 'Bilal', 'phone', '+923221234567', 'address', 'Shop 5, Jinnah Super', 'city', isb, 'weight_g', 300)));
  awb1 := r -> 'rows' -> 0 ->> 'awb';
  awb2 := r -> 'rows' -> 1 ->> 'awb';
  awb3 := r -> 'rows' -> 2 ->> 'awb';

  execute 'reset role';
  insert into auth.users (id, email) values (rider2, 'rd-other@example.test');
  insert into public.profiles (id, full_name) values (rider2, 'Other Rider') on conflict (id) do nothing;
  execute 'set local role authenticated';

  -- hub receives and dispatches all three to the rider
  perform set_config('request.jwt.claims', json_build_object('sub', hub_u, 'role', 'authenticated', 'aal', 'aal1')::text, true);
  perform public.hub_receive(isb_node, array[awb1, awb2, awb3]);
  j := public.dispatch_for_delivery(isb_node, rider_u, array[awb1, awb2, awb3]);
  assert (select count(*) from jsonb_array_elements(j) e where (e ->> 'ok')::boolean) = 3, 'dispatched: ' || j::text;

  -- 1. the rider sees the run
  perform set_config('request.jwt.claims', json_build_object('sub', rider_u, 'role', 'authenticated', 'aal', 'aal1')::text, true);
  j := public.rider_my_run();
  assert jsonb_array_length(j) = 3, 'three on the run';
  assert (select (e ->> 'has_email')::boolean from jsonb_array_elements(j) e where e ->> 'awb' = awb1), 'buyer 1 has email';

  -- 2. OTP: no email -> refused; with email -> code queued (hash only stored)
  failed := false;
  begin perform public.request_delivery_otp(awb2);
  exception when check_violation then failed := true; msg := sqlerrm; end;
  assert failed and msg = 'NO_BUYER_EMAIL', 'no email refused';
  j := public.request_delivery_otp(awb1);
  assert j ->> 'sent_to' = 'b***@example.test', 'masked email: ' || j::text;
  execute 'reset role';
  select id into pid from public.parcels where awb = awb1;
  select payload ->> 'code' into otp_code from public.notifications where template = 'delivery_otp' and payload ->> 'awb' = awb1
    order by id desc limit 1;
  assert otp_code ~ '^[0-9]{6}$', 'six digit code';
  -- ADR 0020: a code was also emailed at dispatch; asking at the door replaces it. Only hashes are stored.
  assert not exists (select 1 from public.delivery_otps where parcel_id = pid and code_hash = otp_code), 'only a hash is stored';
  insert into storage.objects (bucket_id, name) values ('pod-photos', pid::text || '/photo-1.jpg');
  execute 'set local role authenticated';

  -- 3. proof rules: photo, GPS accuracy, OTP
  failed := false;
  begin perform public.rider_deliver(awb1, pid::text || '/missing.jpg', 33.7, 73.05, 10, 'EMAIL_OTP', otp_code);
  exception when check_violation then failed := true; msg := sqlerrm; end;
  assert failed and msg = 'PHOTO_REQUIRED', 'photo must exist';
  failed := false;
  begin perform public.rider_deliver(awb1, pid::text || '/photo-1.jpg', 33.7, 73.05, 150, 'EMAIL_OTP', otp_code);
  exception when check_violation then failed := true; msg := sqlerrm; end;
  assert failed and msg = 'GPS_REQUIRED', 'GPS within 100 m';
  bad := case when otp_code = '000000' then '111111' else '000000' end;
  j := public.rider_deliver(awb1, pid::text || '/photo-1.jpg', 33.7, 73.05, 10, 'EMAIL_OTP', bad);
  assert j ->> 'error' = 'OTP_WRONG' and (j ->> 'tries_left')::int = 4, 'wrong code counted: ' || j::text;

  -- 4. another rider cannot deliver it
  perform set_config('request.jwt.claims', json_build_object('sub', rider2, 'role', 'authenticated', 'aal', 'aal1')::text, true);
  failed := false;
  begin perform public.rider_deliver(awb1, pid::text || '/photo-1.jpg', 33.7, 73.05, 10, 'EMAIL_OTP', otp_code);
  exception when insufficient_privilege then failed := true; end;
  assert failed, 'other rider refused';

  -- 5. right code: delivered, and the COD now sits with the rider (existing money trigger)
  perform set_config('request.jwt.claims', json_build_object('sub', rider_u, 'role', 'authenticated', 'aal', 'aal1')::text, true);
  j := public.rider_deliver(awb1, pid::text || '/photo-1.jpg', 33.7, 73.05, 10, 'EMAIL_OTP', otp_code);
  assert (j ->> 'ok')::boolean, 'delivered: ' || j::text;
  execute 'reset role';
  assert (select state from public.parcels where id = pid) = 'DELIVERED', 'state delivered';
  assert private.rider_cash_minor(rider_u) = 300000, 'rider holds the COD: ' || private.rider_cash_minor(rider_u);
  select id into pid from public.parcels where awb = awb2;
  insert into storage.objects (bucket_id, name) values ('pod-photos', pid::text || '/photo-1.jpg');
  execute 'set local role authenticated';

  -- 6. hub-call fallback: needs a confirmed call by hub staff first
  failed := false;
  begin perform public.rider_deliver(awb2, pid::text || '/photo-1.jpg', 33.7, 73.05, 12, 'HUB_CALL');
  exception when check_violation then failed := true; msg := sqlerrm; end;
  assert failed and msg = 'HUB_CALL_REQUIRED', 'hub call required';
  failed := false;
  begin perform public.record_hub_call(awb2, 'Sana', true);
  exception when insufficient_privilege then failed := true; end;
  assert failed, 'rider cannot record the hub call';
  perform set_config('request.jwt.claims', json_build_object('sub', hub_u, 'role', 'authenticated', 'aal', 'aal1')::text, true);
  perform public.record_hub_call(awb2, 'Sana Bibi', true, 'Confirmed by phone');
  perform set_config('request.jwt.claims', json_build_object('sub', rider_u, 'role', 'authenticated', 'aal', 'aal1')::text, true);
  j := public.rider_deliver(awb2, pid::text || '/photo-1.jpg', 33.7, 73.05, 12, 'HUB_CALL');
  assert (j ->> 'ok')::boolean, 'delivered by hub call';
  execute 'reset role';
  assert (select pod_method || '|' || pod_receiver_name from public.parcels where id = pid) = 'HUB_CALL|Sana Bibi', 'receiver name from the call';
  execute 'set local role authenticated';

  -- 7. failed attempt needs a listed reason, then goes back to the hub list
  failed := false;
  begin perform public.rider_attempt_failed(awb3, 'felt like it');
  exception when check_violation then failed := true; end;
  assert failed, 'reason required';
  perform public.rider_attempt_failed(awb3, 'buyer_unreachable', 33.7, 73.05, 20);
  execute 'reset role';
  assert (select state from public.parcels where awb = awb3) = 'ATTEMPT_FAILED', 'attempt failed';
  assert exists (select 1 from public.parcel_events e join public.parcels p on p.id = e.parcel_id
                 where p.awb = awb3 and e.reason_code = 'buyer_unreachable'), 'reason logged';

  raise exception 'ALL_TESTS_PASSED';
end $$;
