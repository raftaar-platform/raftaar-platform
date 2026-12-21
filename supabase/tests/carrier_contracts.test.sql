-- T-149 part 1: carrier contracts and the monthly cost report. Always rolls back;
-- success = ERROR: ALL_TESTS_PASSED.
do $$
declare
  f1 uuid := gen_random_uuid(); f2 uuid := gen_random_uuid(); st uuid := gen_random_uuid();
  isb uuid; lhe uuid; cor uuid; op_bus uuid; op_truck uuid; c_hold uuid; c_box uuid; c_trip uuid;
  m1 uuid; m2 uuid; cr uuid; r jsonb; failed boolean; mon date := date_trunc('month', private.pk_now())::date;
begin
  select id into isb from public.nodes where code = 'ISB-HUB-01';
  select id into lhe from public.nodes where code = 'RWP-HUB-01';
  insert into auth.users (id, email) values (f1, 'cc1@example.test'), (f2, 'cc2@example.test'), (st, 'cc3@example.test');
  insert into public.profiles (id, full_name) values (f1, 'CC Fin 1'), (f2, 'CC Fin 2'), (st, 'CC Staff') on conflict (id) do nothing;
  insert into public.role_assignments (profile_id, role) values (f1, 'finance'), (f2, 'admin');
  insert into public.role_assignments (profile_id, role, node_id) values (st, 'hub_staff', isb);
  insert into public.transport_operators (name, kind) values ('Test Movers', 'bus_company') returning id into op_bus;
  insert into public.transport_operators (name, kind) values ('Empty Truck Ali', 'truck_owner') returning id into op_truck;
  insert into public.corridors (origin_node_id, destination_node_id, operator_id, planned_transit_hours)
  values (isb, lhe, op_bus, 6) returning id into cor;

  execute 'set local role authenticated';
  -- A. contracts: staff cannot make them; terms must fit the type; two people
  perform set_config('request.jwt.claims', json_build_object('sub', st, 'role', 'authenticated', 'aal', 'aal2')::text, true);
  failed := false;
  begin perform public.save_carrier_contract(op_bus, cor, 'PER_BOX', null, 30000, null, mon, null);
  exception when insufficient_privilege then failed := true; end;
  assert failed, 'A: staff refused';
  perform set_config('request.jwt.claims', json_build_object('sub', f1, 'role', 'authenticated', 'aal', 'aal2')::text, true);
  failed := false;
  begin perform public.save_carrier_contract(op_bus, cor, 'PER_BOX', 1000, 30000, null, mon, null);
  exception when check_violation then failed := sqlerrm = 'CONTRACT_TERMS'; end;
  assert failed, 'A: terms by type';
  failed := false;
  begin perform public.save_carrier_contract(op_bus, null, 'MONTHLY_HOLD', 3100000, null, 'Rear hold', mon, null);
  exception when check_violation then failed := sqlerrm = 'CORRIDOR_REQUIRED'; end;
  assert failed, 'A: hold needs a corridor';
  c_hold := public.save_carrier_contract(op_bus, cor, 'MONTHLY_HOLD', 3100000, null, 'Rear hold, door 2', mon, null);
  c_box := public.save_carrier_contract(op_bus, cor, 'PER_BOX', null, 30000, null, mon, null);
  c_trip := public.save_carrier_contract(op_truck, null, 'PER_TRIP', null, null, 'Empty return trips', mon, null);
  assert public.approve_carrier_contract(c_box) = 'same_person', 'A: maker cannot approve';
  perform set_config('request.jwt.claims', json_build_object('sub', f2, 'role', 'authenticated', 'aal', 'aal2')::text, true);
  assert public.approve_carrier_contract(c_hold) = 'ok' and public.approve_carrier_contract(c_box) = 'ok'
     and public.approve_carrier_contract(c_trip) = 'ok', 'A: approved';

  -- B. staff tie manifests to contracts
  perform set_config('request.jwt.claims', json_build_object('sub', st, 'role', 'authenticated', 'aal', 'aal2')::text, true);
  m1 := (public.create_manifest(cor, 'LES-1234', 'Bilal', null)).id;
  m2 := (public.create_manifest(cor, 'TRK-5678', 'Ali', null)).id;
  assert public.set_manifest_carrier(m1, c_box, 5000) = 'trip_amount', 'B: box contract takes no trip amount';
  assert public.set_manifest_carrier(m1, c_box, null) = 'ok', 'B: box contract';
  assert public.set_manifest_carrier(m2, c_trip, null) = 'trip_amount', 'B: trip needs an amount';
  assert public.set_manifest_carrier(m2, c_trip, 2500000) = 'ok', 'B: trip contract';
  execute 'reset role';
  for i in 1..3 loop
    insert into public.crates (code, origin_node_id, destination_node_id, status, seal_number, sealed_at)
    values ('CR-T149-' || i, isb, lhe, 'SEALED', 'SEAL-' || i || '000', now()) returning id into cr;
    insert into public.manifest_crates (manifest_id, crate_id) values (m1, cr);
  end loop;
  update public.manifests set status = 'LOCKED', locked_at = now() where id in (m1, m2);

  -- C. the month's report: rent pro-rated, 3 crates x Rs 300, one trip Rs 25,000
  execute 'set local role authenticated';
  perform set_config('request.jwt.claims', json_build_object('sub', f1, 'role', 'authenticated', 'aal', 'aal2')::text, true);
  r := public.carrier_cost_report(mon);
  assert exists (select 1 from jsonb_array_elements(r) e where e ->> 'operator' = 'Test Movers'
                 and (e ->> 'box_minor')::bigint = 90000 and (e ->> 'crates')::int = 3
                 and (e ->> 'rent_minor')::bigint = round(3100000.0 * extract(day from (mon + interval '1 month' - interval '1 day')) / extract(day from (mon + interval '1 month' - interval '1 day')))),
    'C: bus company ' || r::text;
  assert exists (select 1 from jsonb_array_elements(r) e where e ->> 'operator' = 'Empty Truck Ali'
                 and (e ->> 'trip_minor')::bigint = 2500000 and (e ->> 'total_minor')::bigint = 2500000), 'C: truck owner';
  assert public.end_carrier_contract(c_hold, mon) = 'ok', 'C: ended';
  r := public.carrier_cost_report(mon);
  assert exists (select 1 from jsonb_array_elements(r) e where e ->> 'operator' = 'Test Movers'
                 and (e ->> 'rent_minor')::bigint = round(3100000.0 / extract(day from (mon + interval '1 month' - interval '1 day')))),
    'C: one day of rent after ending on the first';
  raise exception 'ALL_TESTS_PASSED';
end;
$$;
