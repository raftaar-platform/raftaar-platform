-- T-144: admin opens a city, hub, outlet, operator and corridor without code; rules hold; audited.
-- Always rolls back; success = ERROR: ALL_TESTS_PASSED.
do $$
declare
  adm uuid := gen_random_uuid(); staff uuid := gen_random_uuid();
  city uuid; hub uuid; outl uuid; isb_hub uuid; op uuid; cor uuid; failed boolean; e text;
begin
  select id into isb_hub from public.nodes where code = 'ISB-HUB-01';
  insert into auth.users (id, email) values (adm, 'na1@example.test'), (staff, 'na2@example.test');
  insert into public.profiles (id, full_name) values (adm, 'Net Admin'), (staff, 'Net Staff') on conflict (id) do nothing;
  insert into public.role_assignments (profile_id, role) values (adm, 'admin');
  insert into public.role_assignments (profile_id, role, node_id) values (staff, 'hub_manager', isb_hub);

  execute 'set local role authenticated';
  -- A. not for hub managers, and admins need 2FA
  perform set_config('request.jwt.claims', json_build_object('sub', staff, 'role', 'authenticated', 'aal', 'aal2')::text, true);
  failed := false;
  begin perform public.save_city(null, 'Sadiqabad Test', null, 'Punjab', true, true); exception when insufficient_privilege then failed := true; end;
  assert failed, 'A: hub manager refused';
  perform set_config('request.jwt.claims', json_build_object('sub', adm, 'role', 'authenticated', 'aal', 'aal1')::text, true);
  failed := false;
  begin perform public.save_city(null, 'Sadiqabad Test', null, 'Punjab', true, true); exception when insufficient_privilege then failed := true; end;
  assert failed, 'A: 2FA needed';

  -- B. city, hub, outlet
  perform set_config('request.jwt.claims', json_build_object('sub', adm, 'role', 'authenticated', 'aal', 'aal2')::text, true);
  city := public.save_city(null, 'Kot Test', 'Rahim Yar Khan', 'Punjab', true, true);
  hub := public.save_node(null, 'kot-hub-01', 'city_hub', 'Kot Test Hub', city, null, 'Main Bazar', 28.3, 70.1, '+923001112233', true);
  assert (select code from public.nodes where id = hub) = 'KOT-HUB-01', 'B: code upper-cased';
  failed := false;
  begin perform public.save_node(null, 'KOT-OUT-01', 'outlet', 'Kot Outlet', city, null, null, null, null, null, true);
  exception when check_violation then e := sqlerrm; failed := e = 'PARENT_REQUIRED'; end;
  assert failed, 'B: outlet needs a parent';
  failed := false;
  begin perform public.save_node(null, 'KOT-OUT-01', 'outlet', 'Kot Outlet', city, isb_hub, null, null, null, null, true);
  exception when check_violation then failed := sqlerrm = 'PARENT_CITY'; end;
  assert failed, 'B: parent in the same city';
  outl := public.save_node(null, 'KOT-OUT-01', 'outlet', 'Kot Outlet', city, hub, 'Shop 2', null, null, null, true);
  failed := false;
  begin perform public.save_node(null, 'KOT-OUT-01', 'outlet', 'Kot Outlet 2', city, hub, null, null, null, null, true);
  exception when unique_violation then failed := sqlerrm = 'NODE_CODE_TAKEN'; end;
  assert failed, 'B: code unique';
  failed := false;
  begin perform public.save_node(null, 'KOT-OUT-02', 'outlet', 'Kot Outlet 2', city, hub, null, 28.3, null, null, true);
  exception when check_violation then failed := sqlerrm = 'NODE_LOCATION'; end;
  assert failed, 'B: lat and lng together';

  -- C. hub with an active outlet cannot close; the city cannot close while nodes are open
  failed := false;
  begin perform public.save_node(hub, 'KOT-HUB-01', 'city_hub', 'Kot Test Hub', city, null, 'Main Bazar', 28.3, 70.1, '+923001112233', false);
  exception when check_violation then failed := sqlerrm = 'NODE_HAS_ACTIVE_OUTLETS'; end;
  assert failed, 'C: active outlet blocks closing';
  failed := false;
  begin perform public.save_city(city, 'Kot Test', 'Rahim Yar Khan', 'Punjab', true, false);
  exception when check_violation then failed := sqlerrm = 'CITY_HAS_ACTIVE_NODES'; end;
  assert failed, 'C: city with open nodes';

  -- D. operator and corridor
  op := public.save_transport_operator(null, 'Test Daewoo', '+923004445566', true);
  failed := false;
  begin perform public.save_corridor(null, outl, isb_hub, op, 8, true);
  exception when check_violation then failed := sqlerrm = 'CORRIDOR_ENDPOINT'; end;
  assert failed, 'D: outlets cannot be corridor ends';
  failed := false;
  begin perform public.save_corridor(null, hub, isb_hub, op, 0, true);
  exception when check_violation then failed := sqlerrm = 'CORRIDOR_HOURS'; end;
  assert failed, 'D: hours';
  cor := public.save_corridor(null, hub, isb_hub, op, 9.5, true);
  failed := false;
  begin perform public.save_corridor(null, hub, isb_hub, op, 10, true);
  exception when unique_violation then failed := sqlerrm = 'CORRIDOR_EXISTS'; end;
  assert failed, 'D: one corridor per pair and operator';

  execute 'reset role';
  assert (select count(*) from public.audit_log where actor_id = adm
          and action in ('city_created', 'node_created', 'operator_created', 'corridor_created')) = 5, 'E: audited';
  raise exception 'ALL_TESTS_PASSED';
end;
$$;
