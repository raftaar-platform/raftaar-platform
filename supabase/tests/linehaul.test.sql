-- T-023 linehaul tests. Always rolls back; success = ERROR: ALL_TESTS_PASSED.

do $$
declare
  u_isb uuid := gen_random_uuid(); u_mux uuid := gen_random_uuid(); u_out uuid := gen_random_uuid();
  isb uuid; mux uuid; isb_city uuid; s_id uuid; corr uuid;
  p1 uuid; p2 uuid; p3 uuid; p4 uuid; a1 text; a2 text; a3 text; a4 text;
  cr public.crates%rowtype; cr2 public.crates%rowtype; m public.manifests%rowtype;
  res jsonb; n int; failed boolean; st text;
begin
  select id, city_id into isb, isb_city from public.nodes where code = 'ISB-HUB-01';
  select id into mux from public.nodes where code = 'MUX-HUB-01';
  select id into corr from public.corridors where origin_node_id = isb and destination_node_id = mux;
  assert corr is not null, 'seeded ISB -> MUX corridor exists';

  insert into auth.users (id, email) values
    (u_isb, 'isb@example.test'), (u_mux, 'mux@example.test'), (u_out, 'out@example.test');
  insert into public.profiles (id, full_name) values
    (u_isb, 'ISB Staff'), (u_mux, 'MUX Staff'), (u_out, 'Outsider');
  insert into public.role_assignments (profile_id, role, node_id) values
    (u_isb, 'hub_staff', isb), (u_mux, 'hub_staff', mux);
  insert into public.sellers (business_name, status) values ('Shop L', 'active') returning id into s_id;

  -- three parcels in the ISB hub, one still at BOOKED
  for i in 1..4 loop
    insert into public.parcels (country_code, seller_id, booked_via, service, origin_node_id,
        destination_node_id, receiver_name, receiver_phone, receiver_address, receiver_city_id,
        weight_grams, delivery_fee_minor)
    values ('PK', s_id, 'seller_portal', 'inter_city', isb, mux, 'Buyer ' || i, '+92300123456' || i,
        'House ' || i || ', Multan', isb_city, 500, 23000);
  end loop;
  select id, awb into p1, a1 from public.parcels where seller_id = s_id order by awb offset 0 limit 1;
  select id, awb into p2, a2 from public.parcels where seller_id = s_id order by awb offset 1 limit 1;
  select id, awb into p3, a3 from public.parcels where seller_id = s_id order by awb offset 2 limit 1;
  select id, awb into p4, a4 from public.parcels where seller_id = s_id order by awb offset 3 limit 1;
  update public.parcels set state = 'CONFIRMED' where id in (p1, p2, p3);
  update public.parcels set state = 'PICKED' where id in (p1, p2, p3);
  update public.parcels set state = 'IN_HUB', current_node_id = isb where id in (p1, p2, p3);

  execute 'set local role authenticated';

  -- outsider cannot create crates
  perform set_config('request.jwt.claims', json_build_object('sub', u_out, 'role', 'authenticated', 'aal', 'aal2')::text, true);
  failed := false;
  begin perform public.create_crate(isb, mux); exception when insufficient_privilege then failed := true; end;
  assert failed, 'only origin staff can create a crate';

  -- ISB staff packs a crate
  perform set_config('request.jwt.claims', json_build_object('sub', u_isb, 'role', 'authenticated', 'aal', 'aal2')::text, true);
  select * into cr from public.create_crate(isb, mux);
  assert cr.code like 'CR-ISB-%' and cr.status = 'OPEN', 'crate created with code';

  failed := false;
  begin perform public.seal_crate(cr.id, 'SEAL-1001'); exception when check_violation then failed := true; end;
  assert failed, 'empty crate cannot be sealed';

  perform public.add_parcel_to_crate(cr.id, a1);
  perform public.add_parcel_to_crate(cr.id, lower(a2));          -- typed in lower case
  perform public.add_parcel_to_crate(cr.id, a3);

  failed := false;
  begin perform public.add_parcel_to_crate(cr.id, a4); exception when check_violation then failed := true; end;
  assert failed, 'parcel not in this hub is refused';

  select * into cr2 from public.create_crate(isb, mux);
  failed := false;
  begin perform public.add_parcel_to_crate(cr2.id, a1); exception when unique_violation then failed := true; end;
  assert failed, 'a parcel cannot be in two crates';

  select * into cr from public.seal_crate(cr.id, 'seal-1001');
  assert cr.status = 'SEALED' and cr.seal_number = 'SEAL-1001', 'crate sealed with normalised seal number';

  -- manifest
  select * into m from public.create_manifest(corr, 'lea-1234', 'Driver', '+923211234567');
  assert m.code like 'MF-ISB-%' and m.vehicle_number = 'LEA-1234', 'manifest created';

  failed := false;
  begin perform public.add_crate_to_manifest(m.id, cr2.id); exception when check_violation then failed := true; end;
  assert failed, 'unsealed crate cannot go on a manifest';

  perform public.add_crate_to_manifest(m.id, cr.id);
  select * into m from public.lock_manifest(m.id);
  assert m.status = 'LOCKED' and m.locked_at is not null, 'manifest locked at departure';
  execute 'reset role';

  select count(*) into n from public.parcels where id in (p1, p2, p3) and state = 'IN_TRANSIT';
  assert n = 3, 'all crated parcels now IN_TRANSIT';

  -- nothing changes after sealing or locking (BR-03)
  failed := false;
  begin insert into public.crate_parcels (crate_id, parcel_id) values (cr.id, p4); exception when check_violation then failed := true; end;
  assert failed, 'sealed crate contents are frozen';
  failed := false;
  begin delete from public.manifest_crates where manifest_id = m.id; exception when check_violation then failed := true; end;
  assert failed, 'locked manifest cannot lose crates';
  failed := false;
  begin update public.manifests set vehicle_number = 'XYZ-999' where id = m.id; exception when check_violation then failed := true; end;
  assert failed, 'locked manifest header is frozen';

  execute 'set local role authenticated';

  -- origin staff cannot receive at the destination
  perform set_config('request.jwt.claims', json_build_object('sub', u_isb, 'role', 'authenticated', 'aal', 'aal2')::text, true);
  failed := false;
  begin perform public.receive_crate(cr.id, 'SEAL-1001', array[a1]); exception when insufficient_privilege then failed := true; end;
  assert failed, 'only destination staff can receive';

  -- outsider sees nothing
  perform set_config('request.jwt.claims', json_build_object('sub', u_out, 'role', 'authenticated', 'aal', 'aal2')::text, true);
  select count(*) into n from public.crates; assert n = 0, 'outsider sees no crates';

  -- Multan receives: wrong seal, one parcel missing, one unknown AWB scanned
  perform set_config('request.jwt.claims', json_build_object('sub', u_mux, 'role', 'authenticated', 'aal', 'aal2')::text, true);
  select count(*) into n from public.crates where id = cr.id; assert n = 1, 'destination staff sees the incoming crate';
  res := public.receive_crate(cr.id, 'SEAL-9999', array[a1, a2, 'REPK9999999999']);
  execute 'reset role';

  assert (res ->> 'seal_intact')::boolean = false, 'seal mismatch detected';
  assert (res ->> 'expected')::int = 3 and (res ->> 'received')::int = 2, 'piece count 2 of 3';
  assert res -> 'missing' = to_jsonb(array[a3]), 'missing parcel listed';
  assert res -> 'extra' = to_jsonb(array['REPK9999999999']), 'extra scan listed';

  select count(*) into n from public.parcels where id in (p1, p2) and state = 'DEST_HUB' and current_node_id = mux;
  assert n = 2, 'received parcels are at the destination hub';
  select state::text into st from public.parcels where id = p3;
  assert st = 'IN_TRANSIT', 'missing parcel stays in transit for investigation';

  select count(*) into n from public.linehaul_exceptions where crate_id = cr.id;
  assert n = 3, 'seal, missing and extra exceptions recorded';
  select status::text into st from public.manifests where id = m.id;
  assert st = 'ARRIVED', 'manifest arrives when its last crate is received';

  failed := false;
  begin delete from public.linehaul_exceptions where crate_id = cr.id; exception when insufficient_privilege then failed := true; end;
  assert failed, 'exceptions cannot be deleted';

  raise exception 'ALL_TESTS_PASSED';
end $$;
