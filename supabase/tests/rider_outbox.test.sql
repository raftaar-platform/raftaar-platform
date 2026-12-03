-- T-062 rider offline outbox: queued events applied through the online rules. Always rolls back; success = ERROR: ALL_TESTS_PASSED.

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
  select u, 'ro' || i || '@example.test' from unnest(array[a1, a2, ok_u, other_u, hub_u, rwp_u, rider_u]) with ordinality t(u, i);
  insert into public.profiles (id, full_name)
  select u, 'Outbox Test ' || i from unnest(array[a1, a2, ok_u, other_u, hub_u, rwp_u, rider_u]) with ordinality t(u, i)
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
  values ('PK', 912, 'Outbox test rates', a1) returning id into rs;
  insert into public.pricing_rates (rule_set_id, service, weight_from_g, weight_to_g, base_minor,
      per_extra_kg_minor, cod_fee_bps, cod_fee_min_minor, tier)
  values (rs, 'intra_city', 0, 1000, 15000, 3000, 100, 3000, 'account'),
         (rs, 'inter_city', 0, 1000, 22000, 5000, 100, 3000, 'account'),
         (rs, 'intra_city', 0, 1000, 25000, 4000, 150, 4000, 'walk_in'),
         (rs, 'inter_city', 0, 1000, 35000, 6000, 150, 4000, 'walk_in');
  perform set_config('request.jwt.claims', json_build_object('sub', a2, 'role', 'authenticated', 'aal', 'aal2')::text, true);
  perform public.activate_rule_set(rs);

  perform set_config('request.jwt.claims', json_build_object('sub', ok_u, 'role', 'authenticated', 'aal', 'aal1')::text, true);
  r := public.book_parcels_bulk('outbox-test-batch', jsonb_build_array(
    jsonb_build_object('name', 'Ahmed', 'phone', '+923001234567', 'address', 'House 1, Street 7, F-7', 'city', isb, 'weight_g', 800, 'cod_minor', 300000, 'email', 'buyer1@example.test'),
    jsonb_build_object('name', 'Sana', 'phone', '+923111234567', 'address', 'Flat 3, Blue Area', 'city', isb, 'weight_g', 400),
    jsonb_build_object('name', 'Bilal', 'phone', '+923221234567', 'address', 'Shop 5, Jinnah Super', 'city', isb, 'weight_g', 300)));
  awb1 := r -> 'rows' -> 0 ->> 'awb';
  awb2 := r -> 'rows' -> 1 ->> 'awb';
  awb3 := r -> 'rows' -> 2 ->> 'awb';

  execute 'reset role';
  insert into auth.users (id, email) values (rider2, 'ro-other@example.test');
  insert into public.profiles (id, full_name) values (rider2, 'Other Rider') on conflict (id) do nothing;
  execute 'set local role authenticated';

  -- hub receives and dispatches all three to the rider
  perform set_config('request.jwt.claims', json_build_object('sub', hub_u, 'role', 'authenticated', 'aal', 'aal1')::text, true);
  perform public.hub_receive(isb_node, array[awb1, awb2, awb3]);
  j := public.dispatch_for_delivery(isb_node, rider_u, array[awb1, awb2, awb3]);
  assert (select count(*) from jsonb_array_elements(j) e where (e ->> 'ok')::boolean) = 3, 'dispatched: ' || j::text;

  -- 1. phone was offline: two failed attempts and one unknown event, sent once, then resent
  perform set_config('request.jwt.claims', json_build_object('sub', rider_u, 'role', 'authenticated', 'aal', 'aal1')::text, true);
  perform public.submit_offline_events('phone-outbox-1', jsonb_build_array(
    jsonb_build_object('client_event_id', '00000000-0000-4000-8000-000000000101', 'event_type', 'attempt_failed',
      'client_created_at', now() - interval '20 minutes', 'payload', jsonb_build_object('awb', awb1, 'reason', 'buyer_unreachable', 'lat', 33.7, 'lng', 73.05, 'accuracy_m', 12)),
    jsonb_build_object('client_event_id', '00000000-0000-4000-8000-000000000102', 'event_type', 'attempt_failed',
      'client_created_at', now() - interval '10 minutes', 'payload', jsonb_build_object('awb', awb2, 'reason', 'not_a_reason')),
    jsonb_build_object('client_event_id', '00000000-0000-4000-8000-000000000103', 'event_type', 'teleport',
      'client_created_at', now() - interval '5 minutes', 'payload', '{}'::jsonb)));
  perform public.submit_offline_events('phone-outbox-1', jsonb_build_array(
    jsonb_build_object('client_event_id', '00000000-0000-4000-8000-000000000101', 'event_type', 'attempt_failed',
      'client_created_at', now() - interval '20 minutes', 'payload', jsonb_build_object('awb', awb1, 'reason', 'buyer_unreachable'))));

  -- 2. another rider cannot apply them
  perform set_config('request.jwt.claims', json_build_object('sub', rider2, 'role', 'authenticated', 'aal', 'aal1')::text, true);
  assert jsonb_array_length(public.apply_my_sync_events()) = 0, 'other rider applies nothing';

  -- 3. owner applies: one applied, bad reason rejected, unknown type rejected; in phone order
  perform set_config('request.jwt.claims', json_build_object('sub', rider_u, 'role', 'authenticated', 'aal', 'aal1')::text, true);
  j := public.apply_my_sync_events();
  assert jsonb_array_length(j) = 3, 'three processed: ' || j::text;
  assert j -> 0 ->> 'client_event_id' = '00000000-0000-4000-8000-000000000101' and j -> 0 ->> 'status' = 'APPLIED', 'first applied';
  assert j -> 1 ->> 'status' = 'REJECTED' and j -> 1 -> 'result' ->> 'error' = 'REASON_REQUIRED', 'bad reason rejected';
  assert j -> 2 -> 'result' ->> 'error' = 'UNKNOWN_EVENT', 'unknown rejected';
  execute 'reset role';
  assert (select state from public.parcels where awb = awb1) = 'ATTEMPT_FAILED', 'state moved';
  assert (select count(*) from public.parcel_events pe join public.parcels p on p.id = pe.parcel_id
          where p.awb = awb1 and pe.event_type = 'attempt_failed') = 1, 'applied once';
  execute 'set local role authenticated';
  perform set_config('request.jwt.claims', json_build_object('sub', rider_u, 'role', 'authenticated', 'aal', 'aal1')::text, true);

  -- 4. nothing left; replaying the same event is a no-op
  assert jsonb_array_length(public.apply_my_sync_events()) = 0, 'nothing pending';

  -- 5. parcel moved on while offline -> CONFLICT, not an error
  perform public.submit_offline_events('phone-outbox-1', jsonb_build_array(
    jsonb_build_object('client_event_id', '00000000-0000-4000-8000-000000000104', 'event_type', 'attempt_failed',
      'client_created_at', now(), 'payload', jsonb_build_object('awb', awb1, 'reason', 'buyer_refused'))));
  j := public.apply_my_sync_events();
  assert j -> 0 ->> 'status' = 'CONFLICT', 'conflict: ' || j::text;

  raise exception 'ALL_TESTS_PASSED';
end $$;
