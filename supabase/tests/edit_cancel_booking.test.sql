-- T-057 edit / cancel booking with versions and restore. Always rolls back; success = ERROR: ALL_TESTS_PASSED.

do $$
declare
  a1 uuid := gen_random_uuid(); a2 uuid := gen_random_uuid();
  ok_u uuid := gen_random_uuid(); other_u uuid := gen_random_uuid(); hub_u uuid := gen_random_uuid();
  isb uuid; rwp uuid; rs uuid; s_ok uuid; s_other uuid; isb_node uuid;
  r jsonb; j jsonb; awb1 text; awb2 text; v int; t1 bigint; tok text;
  failed boolean; msg text;
begin
  select id into isb from public.cities where name = 'Islamabad';
  select id into rwp from public.cities where name = 'Rawalpindi';
  select id into isb_node from public.nodes where code = 'ISB-HUB-01';
  insert into auth.users (id, email)
  select u, 'ec' || i || '@example.test' from unnest(array[a1, a2, ok_u, other_u, hub_u]) with ordinality t(u, i);
  insert into public.profiles (id, full_name)
  select u, 'Edit Test ' || i from unnest(array[a1, a2, ok_u, other_u, hub_u]) with ordinality t(u, i)
  on conflict (id) do nothing;
  insert into public.role_assignments (profile_id, role) values (a1, 'admin'), (a2, 'admin');
  insert into public.role_assignments (profile_id, role, node_id) values (hub_u, 'hub_staff', isb_node);
  insert into public.sellers (business_name, status, kyc_status, risk_tier, pickup_city_id, phone)
  values ('Edit Shop', 'active', 'approved', 'C', isb, '+923000000001') returning id into s_ok;
  insert into public.sellers (business_name, status, kyc_status, risk_tier, pickup_city_id)
  values ('Other Shop', 'active', 'approved', 'C', isb) returning id into s_other;
  insert into public.role_assignments (profile_id, role, seller_id)
  values (ok_u, 'seller_owner', s_ok), (other_u, 'seller_owner', s_other);

  update public.pricing_rule_sets set status = 'RETIRED', retired_at = now() where country_code = 'PK' and status = 'ACTIVE';
  execute 'set local role authenticated';
  perform set_config('request.jwt.claims', json_build_object('sub', a1, 'role', 'authenticated', 'aal', 'aal2')::text, true);
  insert into public.pricing_rule_sets (country_code, version, name, created_by)
  values ('PK', 909, 'Edit test rates', a1) returning id into rs;
  insert into public.pricing_rates (rule_set_id, service, weight_from_g, weight_to_g, base_minor,
      per_extra_kg_minor, cod_fee_bps, cod_fee_min_minor, tier)
  values (rs, 'intra_city', 0, 1000, 15000, 3000, 100, 3000, 'account'),
         (rs, 'inter_city', 0, 1000, 22000, 5000, 100, 3000, 'account'),
         (rs, 'intra_city', 0, 1000, 25000, 4000, 150, 4000, 'walk_in'),
         (rs, 'inter_city', 0, 1000, 35000, 6000, 150, 4000, 'walk_in');
  perform set_config('request.jwt.claims', json_build_object('sub', a2, 'role', 'authenticated', 'aal', 'aal2')::text, true);
  perform public.activate_rule_set(rs);

  perform set_config('request.jwt.claims', json_build_object('sub', ok_u, 'role', 'authenticated', 'aal', 'aal1')::text, true);
  r := public.book_parcels_bulk('edit-test-batch', jsonb_build_array(
    jsonb_build_object('name', 'Ahmed', 'phone', '+923001234567', 'address', 'House 1, Street 7, F-7', 'city', isb, 'weight_g', 800, 'cod_minor', 100000, 'email', 'buyer1@example.test'),
    jsonb_build_object('name', 'Sana', 'phone', '+923111234567', 'address', 'Flat 3, Blue Area', 'city', isb, 'weight_g', 400)));
  awb1 := r -> 'rows' -> 0 ->> 'awb';
  awb2 := r -> 'rows' -> 1 ->> 'awb';

  -- 1. history: version 1 of the parcel, nothing saved yet
  j := public.seller_parcel_history(awb1);
  v := (j ->> 'version')::int;
  t1 := (j -> 'current' ->> 'total_minor')::bigint;
  assert (j ->> 'editable')::boolean and jsonb_array_length(j -> 'versions') = 0, 'fresh history';

  -- 2. edit to another city: saves old details, re-quotes as inter-city
  j := public.seller_edit_parcel(awb1, v, 'Ahmed Khan', '+923001234567', 'House 9, Satellite Town', rwp, 800, 100000, 0, 'buyer1@example.test');
  assert (j ->> 'saved_version')::int = 1, 'old details saved as version 1';
  assert (j ->> 'total_minor')::bigint > t1, 'inter-city costs more';
  execute 'reset role';
  assert (select service from public.parcels where awb = awb1) = 'inter_city', 'service re-derived';
  execute 'set local role authenticated';
  perform set_config('request.jwt.claims', json_build_object('sub', ok_u, 'role', 'authenticated', 'aal', 'aal1')::text, true);

  -- 3. stale version refused (two people editing)
  failed := false;
  begin perform public.seller_edit_parcel(awb1, v, 'Someone', '+923001234567', 'House 2, Street 1', isb, 800, 0, 0, null);
  exception when check_violation then failed := sqlerrm = 'CHANGED_BY_SOMEONE_ELSE'; end;
  assert failed, 'stale version refused';

  -- 4. same rules as booking: COD limit and bad phone
  j := public.seller_parcel_history(awb1);
  v := (j ->> 'version')::int;
  failed := false;
  begin perform public.seller_edit_parcel(awb1, v, 'Ahmed', '+923001234567', 'House 9, Satellite Town', rwp, 800, 999999999, 0, null);
  exception when check_violation then failed := sqlerrm like 'COD_OVER_LIMIT%'; end;
  assert failed, 'COD limit enforced';
  failed := false;
  begin perform public.seller_edit_parcel(awb1, v, 'Ahmed', '0300', 'House 9, Satellite Town', rwp, 800, 0, 0, null);
  exception when check_violation then failed := sqlerrm = 'PHONE_INVALID'; end;
  assert failed, 'phone checked';

  -- 5. email change: old link stops, new link email queued
  perform public.seller_edit_parcel(awb1, v, 'Ahmed Khan', '+923001234567', 'House 9, Satellite Town', rwp, 800, 100000, 0, 'buyer.new@example.test');
  execute 'reset role';
  assert exists (select 1 from public.notifications where template = 'buyer_confirm' and recipient_email = 'buyer.new@example.test'), 'new link sent';
  assert (select expires_at > now() from public.buyer_links bl join public.parcels p on p.id = bl.parcel_id where p.awb = awb1), 'new link active';
  execute 'set local role authenticated';
  perform set_config('request.jwt.claims', json_build_object('sub', ok_u, 'role', 'authenticated', 'aal', 'aal1')::text, true);

  -- 6. restore version 1: back to Islamabad and the first price; restoring is itself saved
  j := public.seller_parcel_history(awb1);
  assert jsonb_array_length(j -> 'versions') = 2, 'two saved versions';
  j := public.seller_restore_parcel_version(awb1, 1, (j ->> 'version')::int);
  assert (j ->> 'total_minor')::bigint = t1 and (j ->> 'saved_version')::int = 3, 'restored with first price';
  j := public.seller_parcel_history(awb1);
  assert j -> 'current' ->> 'name' = 'Ahmed' and (j -> 'current' ->> 'city')::uuid = isb, 'details restored';

  -- 7. another seller cannot see or edit
  perform set_config('request.jwt.claims', json_build_object('sub', other_u, 'role', 'authenticated', 'aal', 'aal1')::text, true);
  failed := false;
  begin perform public.seller_parcel_history(awb1);
  exception when check_violation then failed := sqlerrm = 'NOT_FOUND'; end;
  assert failed, 'other seller blocked';
  assert (select count(*) from public.parcel_versions) = 0, 'other seller sees no versions';

  -- 8. versions cannot be changed
  execute 'reset role';
  failed := false;
  begin update public.parcel_versions set details = '{}' where version_no = 1;
  exception when others then failed := true; end;
  assert failed, 'versions append-only';

  -- 9. after the hub receives it: no edits; cancel refused after pickup
  execute 'set local role authenticated';
  perform set_config('request.jwt.claims', json_build_object('sub', hub_u, 'role', 'authenticated', 'aal', 'aal1')::text, true);
  perform public.hub_receive(isb_node, array[awb1]);
  perform set_config('request.jwt.claims', json_build_object('sub', ok_u, 'role', 'authenticated', 'aal', 'aal1')::text, true);
  j := public.seller_parcel_history(awb1);
  assert not (j ->> 'editable')::boolean and not (j ->> 'cancellable')::boolean, 'locked after pickup';
  failed := false;
  begin perform public.seller_edit_parcel(awb1, (j ->> 'version')::int, 'Ahmed', '+923001234567', 'House 1, Street 7', isb, 800, 0, 0, null);
  exception when check_violation then failed := sqlerrm like 'NOT_EDITABLE%'; end;
  assert failed, 'no edit after pickup';
  failed := false;
  begin perform public.seller_cancel_parcel(awb1, 'Buyer asked');
  exception when check_violation then failed := sqlerrm like 'NOT_CANCELLABLE%'; end;
  assert failed, 'no cancel after pickup';

  -- 10. cancel before pickup needs a reason, then CANCELLED and logged
  failed := false;
  begin perform public.seller_cancel_parcel(awb2, '');
  exception when check_violation then failed := sqlerrm = 'REASON_REQUIRED'; end;
  assert failed, 'reason required';
  j := public.seller_cancel_parcel(awb2, 'Buyer asked to cancel');
  assert (j ->> 'ok')::boolean, 'cancelled';
  execute 'reset role';
  assert (select state from public.parcels where awb = awb2) = 'CANCELLED', 'state cancelled';
  assert exists (select 1 from public.audit_log where action = 'seller_cancel'
                 and entity_id = (select id::text from public.parcels where awb = awb2)), 'audited';

  raise exception 'ALL_TESTS_PASSED';
end $$;
