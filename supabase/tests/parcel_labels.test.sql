-- T-058 label data tests. Always rolls back; success = ERROR: ALL_TESTS_PASSED.

do $$
declare
  a1 uuid := gen_random_uuid(); a2 uuid := gen_random_uuid();
  ok_u uuid := gen_random_uuid(); other_u uuid := gen_random_uuid();
  isb uuid; rwp uuid; rs uuid; s_ok uuid; s_other uuid;
  r jsonb; awb1 text; awb2 text; n int; failed boolean; msg text;
begin
  select id into isb from public.cities where name = 'Islamabad';
  select id into rwp from public.cities where name = 'Rawalpindi';
  insert into auth.users (id, email)
  select u, 'label' || i || '@example.test' from unnest(array[a1, a2, ok_u, other_u]) with ordinality t(u, i);
  insert into public.profiles (id, full_name)
  select u, 'Label Person ' || i from unnest(array[a1, a2, ok_u, other_u]) with ordinality t(u, i)
  on conflict (id) do nothing;
  insert into public.role_assignments (profile_id, role) values (a1, 'admin'), (a2, 'admin');
  insert into public.sellers (business_name, status, kyc_status, risk_tier, pickup_city_id, phone)
  values ('Label Shop', 'active', 'approved', 'C', isb, '+923000000001') returning id into s_ok;
  insert into public.sellers (business_name, status, kyc_status, risk_tier, pickup_city_id)
  values ('Other Shop', 'active', 'approved', 'C', isb) returning id into s_other;
  insert into public.role_assignments (profile_id, role, seller_id)
  values (ok_u, 'seller_owner', s_ok), (other_u, 'seller_owner', s_other);

  execute 'reset role';
  update public.pricing_rule_sets set status = 'RETIRED', retired_at = now() where country_code = 'PK' and status = 'ACTIVE';
  execute 'set local role authenticated';
  perform set_config('request.jwt.claims', json_build_object('sub', a1, 'role', 'authenticated', 'aal', 'aal2')::text, true);
  insert into public.pricing_rule_sets (country_code, version, name, created_by)
  values ('PK', 903, 'Label test rates', a1) returning id into rs;
  insert into public.pricing_rates (rule_set_id, service, weight_from_g, weight_to_g, base_minor,
      per_extra_kg_minor, cod_fee_bps, cod_fee_min_minor, tier)
  values (rs, 'intra_city', 0, 1000, 15000, 3000, 100, 3000, 'account'),
         (rs, 'inter_city', 0, 1000, 22000, 5000, 100, 3000, 'account'),
         (rs, 'intra_city', 0, 1000, 25000, 4000, 150, 4000, 'walk_in'),
         (rs, 'inter_city', 0, 1000, 35000, 6000, 150, 4000, 'walk_in');
  perform set_config('request.jwt.claims', json_build_object('sub', a2, 'role', 'authenticated', 'aal', 'aal2')::text, true);
  perform public.activate_rule_set(rs);

  perform set_config('request.jwt.claims', json_build_object('sub', ok_u, 'role', 'authenticated', 'aal', 'aal1')::text, true);
  r := public.book_parcels_bulk('label-test-batch', jsonb_build_array(
    jsonb_build_object('name', 'Ahmed', 'phone', '+923001234567', 'address', 'House 1, Street 2, Saddar', 'city', rwp, 'weight_g', 800, 'cod_minor', 300000),
    jsonb_build_object('name', 'Sana', 'phone', '+923111234567', 'address', 'Flat 3, Blue Area', 'city', isb, 'weight_g', 400)));
  awb1 := r -> 'rows' -> 0 ->> 'awb';
  awb2 := r -> 'rows' -> 1 ->> 'awb';

  -- 1. the seller gets both labels, in the order asked, with the right details
  select count(*) into n from public.parcel_labels(array[awb2, awb1]);
  assert n = 2, 'own seller sees both labels';
  assert (select l.awb from public.parcel_labels(array[awb2, awb1]) l limit 1) = awb2, 'order kept';
  assert (select l.destination_city || '|' || l.origin_city || '|' || l.cod_amount_minor || '|' || l.service
          from public.parcel_labels(array[awb1]) l) = 'Rawalpindi|Islamabad|300000|inter_city', 'label details';
  assert (select count(*) from public.parcel_labels(array['REPK0000000000'])) = 0, 'unknown AWB left out';

  -- 2. another seller and a plain user see nothing
  perform set_config('request.jwt.claims', json_build_object('sub', other_u, 'role', 'authenticated', 'aal', 'aal1')::text, true);
  assert (select count(*) from public.parcel_labels(array[awb1, awb2])) = 0, 'other seller sees nothing';

  -- 3. an admin with 2FA can print any label; without 2FA, only own sellers (none)
  perform set_config('request.jwt.claims', json_build_object('sub', a1, 'role', 'authenticated', 'aal', 'aal2')::text, true);
  assert (select count(*) from public.parcel_labels(array[awb1, awb2])) = 2, 'admin sees both';
  perform set_config('request.jwt.claims', json_build_object('sub', a1, 'role', 'authenticated', 'aal', 'aal1')::text, true);
  assert (select count(*) from public.parcel_labels(array[awb1, awb2])) = 0, 'admin without 2FA sees nothing';

  -- 4. limits and sign-in
  failed := false;
  begin perform public.parcel_labels((select array_agg('X' || g) from generate_series(1, 201) g));
  exception when check_violation then failed := true; msg := sqlerrm; end;
  assert failed and msg = 'TOO_MANY_LABELS', 'over 200 refused';
  perform set_config('request.jwt.claims', '{}', true);
  failed := false;
  begin perform public.parcel_labels(array[awb1]);
  exception when insufficient_privilege then failed := true; end;
  assert failed, 'signed-out refused';

  raise exception 'ALL_TESTS_PASSED';
end $$;
