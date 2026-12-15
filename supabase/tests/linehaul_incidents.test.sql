-- T-134 incidents and operator counts. Always rolls back; success = ERROR: ALL_TESTS_PASSED.
do $$
declare
  u_isb uuid := gen_random_uuid(); u_mux uuid := gen_random_uuid(); u_mgr uuid := gen_random_uuid();
  isb uuid; mux uuid; isb_city uuid; s_id uuid; corr uuid; op uuid;
  a1 text; a2 text; cr public.crates%rowtype; m public.manifests%rowtype;
  res jsonb; inc bigint; failed boolean; rec record;
begin
  select id, city_id into isb, isb_city from public.nodes where code = 'ISB-HUB-01';
  select id into mux from public.nodes where code = 'MUX-HUB-01';
  select id, operator_id into corr, op from public.corridors where origin_node_id = isb and destination_node_id = mux;

  insert into auth.users (id, email) values
    (u_isb, 'isb-i@example.test'), (u_mux, 'mux-i@example.test'), (u_mgr, 'mgr-i@example.test');
  insert into public.profiles (id, full_name) values (u_isb, 'ISB'), (u_mux, 'MUX'), (u_mgr, 'MUX Manager');
  insert into public.role_assignments (profile_id, role, node_id) values
    (u_isb, 'hub_staff', isb), (u_mux, 'hub_staff', mux), (u_mgr, 'hub_manager', mux);
  insert into public.sellers (business_name, status) values ('Shop I', 'active') returning id into s_id;
  for i in 1..2 loop
    insert into public.parcels (country_code, seller_id, booked_via, service, origin_node_id,
        destination_node_id, receiver_name, receiver_phone, receiver_address, receiver_city_id,
        weight_grams, delivery_fee_minor)
    values ('PK', s_id, 'seller_portal', 'inter_city', isb, mux, 'Buyer ' || i, '+92300765432' || i,
        'House ' || i || ', Multan', isb_city, 500, 23000);
  end loop;
  select awb into a1 from public.parcels where seller_id = s_id order by awb limit 1;
  select awb into a2 from public.parcels where seller_id = s_id order by awb offset 1 limit 1;
  update public.parcels set state = 'CONFIRMED' where seller_id = s_id;
  update public.parcels set state = 'PICKED' where seller_id = s_id;
  update public.parcels set state = 'IN_HUB', current_node_id = isb where seller_id = s_id;

  execute 'set local role authenticated';
  perform set_config('request.jwt.claims', json_build_object('sub', u_isb, 'role', 'authenticated')::text, true);
  select * into cr from public.create_crate(isb, mux);
  perform public.add_parcel_to_crate(cr.id, a1);
  perform public.add_parcel_to_crate(cr.id, a2);
  perform public.seal_crate(cr.id, 'SEAL-7001');
  select * into m from public.create_manifest(corr, 'LES 7001', null, null);
  perform public.add_crate_to_manifest(m.id, cr.id);
  perform public.lock_manifest(m.id);

  -- arrives with a different seal and one parcel missing
  perform set_config('request.jwt.claims', json_build_object('sub', u_mux, 'role', 'authenticated')::text, true);
  res := public.receive_crate(cr.id, 'SEAL-9999', array[a1]);
  assert (res ->> 'seal_intact')::boolean = false, 'seal mismatch seen';

  select id into inc from public.linehaul_exceptions where crate_id = cr.id and kind = 'MISSING_PARCEL';
  assert inc is not null, 'missing parcel incident exists';

  -- hub staff (not manager) cannot close it
  failed := false;
  begin perform public.resolve_linehaul_exception(inc, 'Found under the seat'); exception when insufficient_privilege then failed := true; end;
  assert failed, 'only the hub manager closes incidents';

  -- counts as hub staff
  select * into rec from public.linehaul_operator_counts(30, 2) where operator_id = op;
  assert rec.trips = 1 and rec.crates_received = 1, 'one trip and one crate';
  assert rec.seal_problems = 1 and rec.parcels_expected = 2 and rec.parcels_missing = 1, 'seal and missing counted';

  perform set_config('request.jwt.claims', json_build_object('sub', u_mgr, 'role', 'authenticated')::text, true);
  failed := false;
  begin perform public.resolve_linehaul_exception(inc, 'no'); exception when check_violation then failed := true; end;
  assert failed, 'a real note is required';
  perform public.resolve_linehaul_exception(inc, 'Parcel found on the bus, sent back with next trip');
  assert exists (select 1 from public.linehaul_exceptions where id = inc and resolved_at is not null and resolved_by = u_mgr),
    'incident closed by the manager';
  failed := false;
  begin perform public.resolve_linehaul_exception(inc, 'Second close attempt'); exception when check_violation then failed := true; end;
  assert failed, 'cannot close twice';

  -- anon cannot see counts
  execute 'set local role anon';
  failed := false;
  begin perform public.linehaul_operator_counts(30, 2); exception when insufficient_privilege then failed := true; end;
  assert failed, 'anon cannot read operator counts';

  raise exception 'ALL_TESTS_PASSED';
end;
$$;
