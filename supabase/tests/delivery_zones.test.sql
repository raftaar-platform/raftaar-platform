-- T-135 zones and rider room. Always rolls back; success = ERROR: ALL_TESTS_PASSED.
do $$
declare
  u_mgr uuid := gen_random_uuid(); u_staff uuid := gen_random_uuid(); u_rider uuid := gen_random_uuid();
  u_out uuid := gen_random_uuid();
  isb uuid; zid uuid; room jsonb; failed boolean; kw text[];
begin
  select id into isb from public.nodes where code = 'ISB-HUB-01';
  insert into auth.users (id, email) values (u_mgr, 'mgr-z@example.test'), (u_staff, 'st-z@example.test'),
    (u_rider, 'rd-z@example.test'), (u_out, 'out-z@example.test');
  insert into public.profiles (id, full_name) values (u_mgr, 'Manager'), (u_staff, 'Staff'), (u_rider, 'Rider Z'),
    (u_out, 'Outsider');
  insert into public.role_assignments (profile_id, role, node_id) values
    (u_mgr, 'hub_manager', isb), (u_staff, 'hub_staff', isb);
  insert into public.riders (profile_id, home_node_id, kind) values (u_rider, isb, 'employee');
  insert into public.rider_documents (rider_id, kind, file_path, expires_on, status, reviewed_by, reviewed_at)
  select rd.profile_id, k, rd.profile_id || '/' || k || '.jpg', current_date + 365, 'VERIFIED', u_mgr, now()
  from public.riders rd cross join lateral unnest(private.required_rider_docs(rd.vehicle)) k
  where rd.profile_id = u_rider;
  update public.riders set active = true where profile_id = u_rider;

  execute 'set local role authenticated';
  perform set_config('request.jwt.claims', json_build_object('sub', u_staff, 'role', 'authenticated')::text, true);
  failed := false;
  begin perform public.save_delivery_zone(isb, null, 'F-7', array['F-7'], null, true);
  exception when insufficient_privilege then failed := true; end;
  assert failed, 'hub staff cannot edit zones';

  perform set_config('request.jwt.claims', json_build_object('sub', u_mgr, 'role', 'authenticated')::text, true);
  zid := public.save_delivery_zone(isb, null, ' F-7 sector ', array['F-7', ' F-7 ', 'x', 'Jinnah Super'], u_rider, true);
  select keywords into kw from public.delivery_zones where id = zid;
  assert cardinality(kw) = 2, 'keywords trimmed, de-duplicated, too-short dropped';
  failed := false;
  begin perform public.save_delivery_zone(isb, null, 'G-9', array['G-9'], u_out, true);
  exception when check_violation then failed := true; end;
  assert failed, 'usual rider must belong to this hub';
  perform public.save_delivery_zone(isb, zid, 'F-7 sector', array['F-7'], null, false);
  assert (select not active and usual_rider_id is null from public.delivery_zones where id = zid), 'zone edited';

  -- staff can read zones and rider room
  perform set_config('request.jwt.claims', json_build_object('sub', u_staff, 'role', 'authenticated')::text, true);
  assert exists (select 1 from public.delivery_zones where id = zid), 'staff read zones';
  room := public.hub_rider_room(isb);
  assert jsonb_array_length(room) >= 1, 'rider room listed';
  assert exists (select 1 from jsonb_array_elements(room) e where e ->> 'id' = u_rider::text
                 and e ->> 'cash_status' = 'OK' and (e ->> 'parcels_out')::int = 0), 'new rider has room';

  -- outsider cannot
  perform set_config('request.jwt.claims', json_build_object('sub', u_out, 'role', 'authenticated')::text, true);
  failed := false;
  begin perform public.hub_rider_room(isb); exception when insufficient_privilege then failed := true; end;
  assert failed, 'outsider cannot see rider room';
  assert not exists (select 1 from public.delivery_zones where id = zid), 'outsider cannot read zones';

  raise exception 'ALL_TESTS_PASSED';
end;
$$;
